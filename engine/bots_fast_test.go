package engine

import "testing"

// The bot code in bots.go is written to cost little gas in Gno: riskMap
// in place of a danger map, short lists in place of board-sized marks, a
// blocked map built once per search, and Game.burning so a quiet tick skips
// the flame scans. This file
// keeps the plain versions it replaced, and checks on thousands of game
// states, many charges and late cave-ins included, that the fast versions
// give exactly the same answers. Testing 7.2.

// blastRef marks the squares a burst from s with this reach would light,
// with dist the front's travel time to each.
func (g *Game) blastRef(s, reach int, mark *[Squares]bool, dist *[Squares]int) {
	mark[s] = true
	dist[s] = 0
	for d := uint8(DirUp); d <= DirLeft; d++ {
		t := s
		for k := 1; k <= reach; k++ {
			t = neighbour(t, d)
			if t < 0 {
				break
			}
			kind := g.cells[t]
			if kind == CellWall || kind == CellPillar || kind == CellFilled {
				break
			}
			mark[t] = true
			dist[t] = k
			if kind != CellFloor {
				break
			}
		}
	}
}

// dangerMapRef is dangerMap written plainly: ticks until each square
// burns or fills (safeDanger when never), fronts priced at arrival — a
// square k out from a burst burns k ticks after it, a pending front's
// next square in 1 tick — chains adding the front's travel, cave-in
// squares at their fill tick within caveHorizon. extraSq >= 0 adds a
// charge the bot is thinking of placing there with extraReach.
func (g *Game) dangerMapRef(danger *[Squares]int, extraSq, extraReach int) {
	for s := 0; s < Squares; s++ {
		danger[s] = safeDanger
		if g.flame[s] > 0 {
			danger[s] = 0
		}
	}
	price := func(s, ticks int) {
		if ticks < 0 {
			ticks = 0
		}
		if ticks < danger[s] {
			danger[s] = ticks
		}
	}
	// Cave-in squares filling within caveHorizon count already.
	for n := 0; n < CaveSquares; n++ {
		fillAt := CaveTrembleTick(n) + CaveInWarn
		if fillAt > g.tick+caveHorizon {
			break
		}
		if fillAt > g.tick {
			price(CaveSquare(n), fillAt-g.tick)
		}
	}
	// Fronts already in flight, priced at arrival.
	var frontAt [Squares]int
	for f := 0; f < MaxFronts; f++ {
		fr := &g.fronts[f]
		if !fr.live {
			continue
		}
		t := fr.s
		for k := 1; k <= fr.left; k++ {
			t = neighbour(t, fr.dir)
			if t < 0 {
				break
			}
			kind := g.cells[t]
			if kind == CellWall || kind == CellPillar || kind == CellFilled {
				break
			}
			price(t, k)
			if frontAt[t] == 0 || k < frontAt[t] {
				frontAt[t] = k
			}
			if kind != CellFloor {
				break
			}
		}
	}
	// Burst times, with chains: a charge a front reaches bursts then.
	const slots = MaxCharges4 + 1
	var sq, reach, when [slots]int
	var live, resting [slots]bool
	for c := 0; c < MaxCharges4; c++ {
		ch := &g.charges[c]
		if ch.live {
			live[c], sq[c], reach[c], when[c] = true, g.burstSquare(ch), ch.reach, ch.fuse
			resting[c] = ch.slide == DirNone
		}
	}
	if extraSq >= 0 {
		live[MaxCharges4], sq[MaxCharges4], reach[MaxCharges4], when[MaxCharges4] = true, extraSq, extraReach, FuseTicks
		resting[MaxCharges4] = true
	}
	for c := 0; c < slots; c++ {
		if live[c] && resting[c] {
			if g.flame[sq[c]] > 0 && when[c] > 1 {
				when[c] = 1
			}
			if fa := frontAt[sq[c]]; fa > 0 && fa < when[c] {
				when[c] = fa
			}
		}
	}
	var marks [slots][Squares]bool
	var dists [slots][Squares]int
	for c := 0; c < slots; c++ {
		if live[c] {
			g.blastRef(sq[c], reach[c], &marks[c], &dists[c])
		}
	}
	for round := 0; round < slots; round++ {
		changed := false
		for a := 0; a < slots; a++ {
			if !live[a] {
				continue
			}
			for b := 0; b < slots; b++ {
				if live[b] && b != a && marks[a][sq[b]] && when[a]+dists[a][sq[b]] < when[b] {
					when[b] = when[a] + dists[a][sq[b]]
					changed = true
				}
			}
		}
		if !changed {
			break
		}
	}
	for c := 0; c < slots; c++ {
		if !live[c] {
			continue
		}
		for s := 0; s < Squares; s++ {
			if marks[c][s] {
				price(s, when[c]+dists[c][s])
			}
		}
	}
}

// walkable reports whether gnome i may plan a path through square s: open
// floor with no charge and no other gnome claiming it.
func (g *Game) walkableRef(i, s int) bool {
	if g.cells[s] != CellFloor || g.chargeOn(s, -1) >= 0 {
		return false
	}
	for j := 0; j < Gnomes; j++ {
		o := &g.gnomes[j]
		if j == i || o.out {
			continue
		}
		from, to := claims(o)
		if from == s || to == s {
			return false
		}
		if o.dir != DirNone {
			if leaving, _, _ := ends(o.px, o.py, o.dir); leaving == s {
				return false
			}
		}
	}
	return true
}

// botSearch is a breadth-first search from start over walkable squares that
// stay safe long enough to cross. goal picks the squares it looks for: 0 a
// safe square, 1 a square worth going to. It returns the first step
// direction, or DirNone when nothing is found or start already fits.
func (g *Game) botSearchRef(i, start int, danger *[Squares]int, goal int, allowStart bool) (uint8, bool) {
	margin := botMargin(i) * ticksPerSquare
	// Trailing squares another gnome is leaving may be entered as the
	// second or a later step, as in botSearch.
	var trailing, destClaim [Squares]bool
	for j := 0; j < Gnomes; j++ {
		o := &g.gnomes[j]
		if j == i || o.out {
			continue
		}
		_, to := claims(o)
		destClaim[to] = true
	}
	for j := 0; j < Gnomes; j++ {
		o := &g.gnomes[j]
		if j == i || o.out || o.dir == DirNone {
			continue
		}
		from, to, _ := ends(o.px, o.py, o.dir)
		if from != to && !destClaim[from] && g.chargeOn(from, -1) < 0 &&
			!(goal != 0 && g.contested(i, from)) {
			trailing[from] = true
		}
	}
	var seen [Squares]bool
	var first [Squares]uint8
	var dist [Squares]int
	var queue [Squares]int
	head, tail := 0, 0
	queue[tail] = start
	tail++
	seen[start] = true
	lineFirst, lineDist := uint8(DirNone), -1
	pref := uint8(DirNone)
	if goal != 0 {
		pref = g.botIntent[i] % 5
		if pref == DirNone {
			pref = g.gnomes[i].dir
		}
	}
	candFirst, candDist := uint8(DirNone), -1
	for head < tail {
		s := queue[head]
		head++
		if candDist >= 0 && dist[s] > candDist+1 {
			return candFirst, true
		}
		if lineDist >= 0 && dist[s] > lineDist+2 {
			if candDist >= 0 {
				return candFirst, true
			}
			return lineFirst, true
		}
		if s != start || allowStart {
			switch g.botGoalTierRef(i, s, danger, goal) {
			case 1:
				if candDist < 0 {
					if pref == DirNone || first[s] == pref || s == start {
						return first[s], true
					}
					candFirst, candDist = first[s], dist[s]
				} else if first[s] == pref && dist[s] <= candDist+1 {
					return first[s], true
				}
			case 2:
				if lineDist < 0 {
					lineFirst, lineDist = first[s], dist[s]
				}
			}
		}
		for d := uint8(DirUp); d <= DirLeft; d++ {
			t := neighbour(s, d)
			if t < 0 || seen[t] {
				continue
			}
			if !g.walkableRef(i, t) && !(trailing[t] && dist[s] >= 1 && g.cells[t] == CellFloor) {
				continue
			}
			if goal != 0 && g.contested(i, t) {
				continue
			}
			arrive := (dist[s] + 1) * ticksPerSquare
			if danger[t] <= arrive+ticksPerSquare/2+margin {
				continue
			}
			if goal != 0 && danger[t] != safeDanger {
				continue
			}
			seen[t] = true
			dist[t] = dist[s] + 1
			if s == start {
				first[t] = d
			} else {
				first[t] = first[s]
			}
			if tail < Squares {
				queue[tail] = t
				tail++
			}
		}
	}
	if candDist >= 0 {
		return candFirst, true
	}
	if lineDist >= 0 {
		return lineFirst, true
	}
	return DirNone, false
}

// botGoalTier ranks square s for this search, as botGoalTier in bots.go.
func (g *Game) botGoalTierRef(i, s int, danger *[Squares]int, goal int) int {
	if danger[s] != safeDanger {
		return 0
	}
	if goal == 0 {
		return 1
	}
	if g.cells[s] == CellFloor && g.kit[s] != KitNone {
		return 1
	}
	if g.nextToBreakable(s) {
		return 1
	}
	if g.inLineWithRivalRef(i, s, g.gnomes[i].reach) {
		return 2
	}
	if t := g.rivalTarget(i); t >= 0 {
		dx, dy := s%W-t%W, s/W-t/W
		if dx < 0 {
			dx = -dx
		}
		if dy < 0 {
			dy = -dy
		}
		if dx+dy <= 3 {
			return 2
		}
	}
	return 0
}

// inLineWithRival reports whether a burst from s with this reach would reach
// gnome i's rival target (the nearest rival, bots included).
func (g *Game) inLineWithRivalRef(i, s, reach int) bool {
	var mark [Squares]bool
	var dist [Squares]int
	g.blastRef(s, reach, &mark, &dist)
	t := g.rivalTarget(i)
	return t >= 0 && t != s && mark[t]
}

// countBurning counts the squares with a flame.
// rebuildBurning sets Game.burning and Game.burnAt from the flame map,
// for tests that light squares by hand.
func rebuildBurning(g *Game) {
	g.burning = 0
	for s := 0; s < Squares; s++ {
		if g.flame[s] > 0 {
			g.burnAt[g.burning] = uint8(s)
			g.burning++
		}
	}
}

func countBurning(g *Game) int {
	n := 0
	for s := 0; s < Squares; s++ {
		if g.flame[s] > 0 {
			n++
		}
	}
	return n
}

// checkBotsAgree compares every fast bot helper with its plain version on
// one game state.
func checkBotsAgree(t *testing.T, g *Game, label string) {
	t.Helper()
	if n := countBurning(g); n != g.burning {
		t.Fatalf("%s: %d squares burn, burning says %d", label, n, g.burning)
	}
	var fast, slow, risk [Squares]int
	g.dangerMap(&fast, -1, 0)
	g.dangerMapRef(&slow, -1, 0)
	if fast != slow {
		t.Fatalf("%s: dangerMap differs", label)
	}
	g.riskMap(&risk, -1, 0)
	for s := 0; s < Squares; s++ {
		if risk[s] != safeDanger-slow[s] {
			t.Fatalf("%s: riskMap at %d is %d, danger %d", label, s, risk[s], slow[s])
		}
	}
	for s := 0; s < Squares; s += 7 {
		for _, r := range []int{1, 2, 4, MaxReach, 20} {
			var f2, s2 [Squares]int
			g.dangerMap(&f2, s, r)
			g.dangerMapRef(&s2, s, r)
			if f2 != s2 {
				t.Fatalf("%s: dangerMap with extra %d reach %d differs", label, s, r)
			}
		}
	}
	for i := 0; i < Gnomes; i++ {
		for s := 0; s < Squares; s++ {
			if g.walkable(i, s) != g.walkableRef(i, s) {
				t.Fatalf("%s: walkable(%d, %d) differs", label, i, s)
			}
			for _, r := range []int{1, 3, MaxReach} {
				if g.inLineWithRival(i, s, r) != g.inLineWithRivalRef(i, s, r) {
					t.Fatalf("%s: inLineWithRival(%d, %d, %d) differs", label, i, s, r)
				}
			}
		}
		if g.gnomes[i].out {
			continue
		}
		start := g.gnomes[i].square()
		for goal := 0; goal <= 1; goal++ {
			for _, allow := range []bool{false, true} {
				d1, ok1 := g.botSearch(i, start, &risk, goal, allow)
				d2, ok2 := g.botSearchRef(i, start, &slow, goal, allow)
				if d1 != d2 || ok1 != ok2 {
					t.Fatalf("%s: botSearch(%d, goal %d, %v) = %d %v, plain %d %v", label, i, goal, allow, d1, ok1, d2, ok2)
				}
			}
		}
	}
}

func TestFastBotsMatchPlainBots(t *testing.T) {
	games := 60
	if testing.Short() {
		games = 8
	}
	rng := seedState(77)
	for k := 0; k < games; k++ {
		seed := xorshift(&rng)
		g := New(seed)
		for !g.Done() {
			var in int
			switch k % 3 {
			case 0:
				in = g.Autopilot(seed + uint32(g.tick))
			case 1:
				in = intn(&rng, 10) // places a lot, so many charges at once
			default:
				in = 0 // stands still into the cave-in
			}
			if g.tick%5 == 0 || g.tick >= CaveInStart {
				checkBotsAgree(t, g, "game")
			}
			g.Step(in)
		}
	}
}

// A crowded board: up to twenty charges with overlapping blasts and every fuse.
func TestFastBotsMatchPlainBotsCrowded(t *testing.T) {
	rng := seedState(99)
	for k := 0; k < 300; k++ {
		g := New(xorshift(&rng))
		g.tick = intn(&rng, RunTicks)
		for c := 0; c < MaxCharges4; c++ {
			if intn(&rng, 3) == 0 {
				continue
			}
			s := intn(&rng, Squares)
			if g.cells[s] != CellFloor {
				continue
			}
			g.charges[c] = Charge{live: true, x: (s % W) * Sub, y: (s / W) * Sub,
				fuse: intn(&rng, FuseTicks+5) - 4, owner: intn(&rng, Gnomes),
				reach: 1 + intn(&rng, MaxReach), id: c}
		}
		for s := 0; s < Squares; s++ {
			if intn(&rng, 9) == 0 {
				g.flame[s] = uint8(intn(&rng, FlameTicks+1))
			}
		}
		for f := 0; f < 8; f++ {
			if intn(&rng, 2) == 0 {
				g.fronts[f] = Front{live: true, s: intn(&rng, Squares),
					dir: uint8(1 + intn(&rng, 4)), left: intn(&rng, MaxReach),
					owner: intn(&rng, Gnomes)}
			}
		}
		rebuildBurning(g)
		g.frontsHi = 8
		g.armed = 0
		for c := 0; c < MaxCharges4; c++ {
			if g.charges[c].live {
				g.armed++
			}
		}
		checkBotsAgree(t, g, "crowded")
	}
}

// neighbourRef is the plain step neighbour replaced.
func neighbourRef(s int, d uint8) int {
	dx, dy := delta(d)
	x, y := s%W+dx, s/W+dy
	if x < 0 || y < 0 || x >= W || y >= H {
		return -1
	}
	return y*W + x
}

func TestNeighbourMatchesPlainStep(t *testing.T) {
	for s := 0; s < Squares; s++ {
		for d := uint8(0); d <= 7; d++ {
			if a, b := neighbour(s, d), neighbourRef(s, d); a != b {
				t.Fatalf("neighbour(%d, %d) = %d, plain step gives %d", s, d, a, b)
			}
		}
	}
}
