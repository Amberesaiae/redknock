package engine

import "testing"

// The helpers rewritten for gas in the third pass (botSearchT, ...) are
// checked here against the forms they replaced, on every think of real
// games. Testing 7.2 and 7.7.

// botSearchTOld is botSearchT as it stood before the third gas rewrite,
// kept as the plain form the new one must match.
func (g *Game) botSearchTOld(i, start int, risk *[Squares]int, goal int, allowStart, yield bool, extraMargin, tgt int) (uint8, bool) {
	// extraMargin is the ticks until the gnome reaches start when planning
	// mid-step from the square being entered: every arrival is that much
	// later, so every square must stay unburnt that much longer.
	margin := botMargin(i)*ticksPerSquare + extraMargin
	var line [Squares]bool
	if goal != 0 {
		g.lineOfT(tgt, g.gnomes[i].reach, &line)
	}
	// seen holds the squares a charge or another gnome blocks, so they are
	// never entered; squares that are not floor are checked as met. A
	// trailing square another gnome is leaving may still be entered as the
	// second or a later step of the path: by the time this gnome starts
	// into it, the leader has arrived and any reversal aims at the
	// leader's destination, not the trailing square. That is planning a
	// follow. A square some gnome heads into or stands on is never
	// trailing.
	var seen, trailing, destClaim [Squares]bool
	g.blockedBy(i, yield, &seen)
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
			!(yield && g.contested(i, from)) {
			trailing[from] = true
		}
	}
	var queued [Squares]bool
	var first [Squares]uint8
	var dist [Squares]int
	var queue [Squares]int
	head, tail := 0, 0
	queue[tail] = start
	tail++
	queued[start] = true
	seen[start] = true
	// A square in line with the rival target is a second-class goal: the
	// target moves, so chasing its line squares flips direction as it
	// crosses rows. Kit and breakable-adjacent squares win if one is
	// within two steps farther than the nearest line square.
	lineFirst, lineDist := uint8(DirNone), -1
	// Hysteresis: a goal one step farther that keeps the held direction
	// beats a nearer goal that reverses it. Without this, equidistant
	// goals flip the intent back and forth between thinks and the gnome
	// stands holding a direction it never takes. Escape searches do not
	// dither: the nearest safe square wins outright.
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
			// botGoalTier written out: it runs on every square visited.
			tier := 0
			if risk[s] == 0 {
				if goal == 0 || g.cells[s] == CellFloor && g.kit[s] != KitNone || g.nextToBreakable(s) {
					tier = 1
				} else if line[s] {
					tier = 2
				}
			}
			switch tier {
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
		// The four neighbours, up, right, down, left, written out: a loop
		// with a switch per step costs several times the gas in Gno. A
		// neighbour is entered when it is unqueued open floor, not blocked
		// (a trailing square may be the second or a later step), and stays
		// unburnt from halfway through the step into it until halfway
		// through the step out (arrive + half a step + margin). A goal
		// search never steps into a blast that has not gone off yet: it
		// waits outside it; only escaping crosses squares that will burn.
		x := s % W
		lim := (dist[s]+1)*ticksPerSquare + ticksPerSquare/2 + margin
		trailOK := dist[s] >= 1
		nd := dist[s] + 1
		fs := first[s]
		if s >= W {
			if t := s - W; !queued[t] && g.cells[t] == CellFloor && (!seen[t] || trailing[t] && trailOK) &&
				safeDanger-risk[t] > lim && (goal == 0 || risk[t] == 0) {
				queued[t] = true
				dist[t] = nd
				if s == start {
					first[t] = DirUp
				} else {
					first[t] = fs
				}
				queue[tail] = t
				tail++
			}
		}
		if x < W-1 {
			if t := s + 1; !queued[t] && g.cells[t] == CellFloor && (!seen[t] || trailing[t] && trailOK) &&
				safeDanger-risk[t] > lim && (goal == 0 || risk[t] == 0) {
				queued[t] = true
				dist[t] = nd
				if s == start {
					first[t] = DirRight
				} else {
					first[t] = fs
				}
				queue[tail] = t
				tail++
			}
		}
		if s < Squares-W {
			if t := s + W; !queued[t] && g.cells[t] == CellFloor && (!seen[t] || trailing[t] && trailOK) &&
				safeDanger-risk[t] > lim && (goal == 0 || risk[t] == 0) {
				queued[t] = true
				dist[t] = nd
				if s == start {
					first[t] = DirDown
				} else {
					first[t] = fs
				}
				queue[tail] = t
				tail++
			}
		}
		if x > 0 {
			if t := s - 1; !queued[t] && g.cells[t] == CellFloor && (!seen[t] || trailing[t] && trailOK) &&
				safeDanger-risk[t] > lim && (goal == 0 || risk[t] == 0) {
				queued[t] = true
				dist[t] = nd
				if s == start {
					first[t] = DirLeft
				} else {
					first[t] = fs
				}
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

// playFast3 plays real games, as fast2_test.go does, and calls check on
// every tick before stepping: autopilot runs, and every third seed random
// inputs, so the player wanders into blasts too.
func playFast3(t *testing.T, seeds uint32, check func(g *Game, seed uint32)) {
	t.Helper()
	for seed := uint32(0); seed < seeds; seed++ {
		g := New(seed)
		rng := seedState(seed + 77)
		for !g.Done() {
			check(g, seed)
			in := g.Autopilot(uint32(intn(&rng, 1<<30) + 1))
			if seed%3 == 0 {
				in = intn(&rng, 10)
			}
			g.Step(in)
		}
	}
}

func TestBotSearchMatchesOld(t *testing.T) {
	n := 0
	playFast3(t, 12, func(g *Game, seed uint32) {
		var risk [Squares]int
		g.riskMap(&risk, -1, 0)
		for i := 0; i < Gnomes; i++ {
			b := &g.gnomes[i]
			if b.out {
				continue
			}
			starts := []int{b.square()}
			if b.dir != DirNone {
				_, to, _ := ends(b.px, b.py, b.dir)
				starts = append(starts, to)
			}
			var after [Squares]int
			g.riskMap(&after, b.square(), b.reach)
			for _, rk := range []*[Squares]int{&risk, &after} {
				for _, start := range starts {
					for _, tgt := range []int{g.rivalTarget(i), -1} {
						for goal := 0; goal <= 1; goal++ {
							for _, allow := range []bool{false, true} {
								for _, yield := range []bool{false, true} {
									for _, extra := range []int{0, 7} {
										d1, ok1 := g.botSearchT(i, start, rk, goal, allow, yield, extra, tgt)
										d2, ok2 := g.botSearchTOld(i, start, rk, goal, allow, yield, extra, tgt)
										n++
										if d1 != d2 || ok1 != ok2 {
											t.Fatalf("seed %d tick %d: botSearchT(%d, start %d, goal %d, allow %v, yield %v, extra %d, tgt %d) = %d %v, old %d %v",
												seed, g.tick, i, start, goal, allow, yield, extra, tgt, d1, ok1, d2, ok2)
										}
									}
								}
							}
						}
					}
				}
			}
		}
	})
	t.Logf("%d searches matched", n)
}

// riskMapExOld is riskMapEx as it stood before the third gas rewrite.
func (g *Game) riskMapExOld(risk *[Squares]int, extraSq, extraReach, kickSlot, kickSq int) {
	// Pricing a square at ticks means risk[s] = max(risk[s], safeDanger -
	// max(ticks, 0)). It is written out at each use: in Gno a call costs
	// as much as a dozen statements, and this runs every bot tick.
	for k := 0; k < g.burning; k++ {
		risk[g.burnAt[k]] = safeDanger
	}
	// Cave-in squares fill at a known tick: square n trembles from
	// CaveTrembleTick(n) and fills CaveInWarn ticks later. Squares filling
	// within caveHorizon count already, trembling or not.
	if g.tick+caveHorizon >= CaveInStart+CaveInWarn {
		lo := 0
		if g.tick >= CaveInStart+CaveInWarn {
			lo = (g.tick-CaveInStart-CaveInWarn)/CaveInEvery + 1
		}
		hi := (g.tick + caveHorizon - CaveInStart - CaveInWarn) / CaveInEvery
		if hi > CaveSquares-1 {
			hi = CaveSquares - 1
		}
		for n := lo; n <= hi; n++ {
			ticks := CaveTrembleTick(n) + CaveInWarn - g.tick
			if ticks < 0 {
				ticks = 0
			}
			if s := g.cave[n]; safeDanger-ticks > risk[s] {
				risk[s] = safeDanger - ticks
			}
		}
	}
	// Fronts already in flight, priced at arrival. frontAt[s] is the tick
	// a pending front lights s, 0 when none does; it also chains any
	// resting charge standing there. A front steps by a fixed offset up to
	// the board's edge, as a burst's arm does (blast).
	var frontAt [Squares]int
	for f := 0; f < g.frontsHi; f++ {
		fr := &g.fronts[f]
		if !fr.live {
			continue
		}
		t := fr.s
		off, room := 0, 0
		switch fr.dir {
		case DirUp:
			off, room = -W, t/W
		case DirRight:
			off, room = 1, W-1-t%W
		case DirDown:
			off, room = W, H-1-t/W
		case DirLeft:
			off, room = -1, t%W
		}
		if fr.left < room {
			room = fr.left
		}
		for k := 1; k <= room; k++ {
			t += off
			kind := g.cells[t]
			if kind == CellWall || kind == CellPillar || kind == CellFilled {
				break
			}
			if safeDanger-k > risk[t] {
				risk[t] = safeDanger - k
			}
			if frontAt[t] == 0 || k < frontAt[t] {
				frontAt[t] = k
			}
			if kind != CellFloor {
				break
			}
		}
	}
	// Burst times, with chains: a charge another burst's front reaches
	// goes on the tick the front reaches it, no later than its fuse.
	const slots = MaxCharges4 + 1
	var sq, when, size [slots]int
	var lit, dist [slots][blastMax]int
	m := 0
	for c := 0; c < MaxCharges4 && m < g.armed; c++ {
		ch := &g.charges[c]
		if ch.live {
			if c == kickSlot {
				sq[m] = kickSq
			} else if ch.slide == DirNone {
				// A resting charge sits on its square (burstSquare without
				// the call). Resting on a lit square, or in a pending
				// front's path, it bursts when the flame reaches it. A
				// sliding or kicked charge is priced where it will burst;
				// what reaches it on the way is not predicted (burstSquare).
				sq[m] = (ch.y/Sub)*W + ch.x/Sub
			} else {
				sq[m] = g.burstSquare(ch)
			}
			when[m] = ch.fuse
			if c != kickSlot && ch.slide == DirNone {
				if g.flame[sq[m]] > 0 && when[m] > 1 {
					when[m] = 1
				}
				if fa := frontAt[sq[m]]; fa > 0 && fa < when[m] {
					when[m] = fa
				}
			}
			size[m] = g.blast(sq[m], ch.reach, &lit[m], &dist[m])
			m++
		}
	}
	if extraSq >= 0 {
		sq[m], when[m] = extraSq, FuseTicks
		if g.flame[extraSq] > 0 {
			when[m] = 1
		}
		if fa := frontAt[extraSq]; fa > 0 && fa < when[m] {
			when[m] = fa
		}
		size[m] = g.blast(extraSq, extraReach, &lit[m], &dist[m])
		m++
	}
	if m > 1 {
		// at[s] is 1 + the first charge on square s, and same[c] the next
		// charge on the same square, so a square looks up its charges at once.
		var at [Squares]int
		var same [slots]int
		for c := m - 1; c >= 0; c-- {
			same[c] = at[sq[c]]
			at[sq[c]] = c + 1
		}
		// Each hit is an edge: charge a's front reaches charge b
		// hitD ticks after a bursts. A pair hit more than once keeps the
		// last distance found, as a table indexed by (a, b) would.
		const maxHits = slots * slots
		var hitA, hitB, hitD [maxHits]int
		var hitAt [slots][slots]int // 1 + the edge index for (a, b), 0 when none
		e := 0
		for a := 0; a < m; a++ {
			for k := 0; k < size[a]; k++ {
				for b := at[lit[a][k]]; b > 0; b = same[b-1] {
					if b-1 != a {
						if x := hitAt[a][b-1]; x > 0 {
							hitD[x-1] = dist[a][k]
						} else {
							hitA[e], hitB[e], hitD[e] = a, b-1, dist[a][k]
							e++
							hitAt[a][b-1] = e
						}
					}
				}
			}
		}
		// The earliest time reaching each charge along any chain. Each round
		// carries times one link further, so m rounds always settle. The
		// settled times are the shortest chains, whatever order the edges
		// are relaxed in.
		for round := 0; round < m && e > 0; round++ {
			changed := false
			for x := 0; x < e; x++ {
				if t := when[hitA[x]] + hitD[x]; t < when[hitB[x]] {
					when[hitB[x]] = t
					changed = true
				}
			}
			if !changed {
				break
			}
		}
	}
	for c := 0; c < m; c++ {
		w := when[c]
		for k := 0; k < size[c]; k++ {
			ticks := w + dist[c][k]
			if ticks < 0 {
				ticks = 0
			}
			if s := lit[c][k]; safeDanger-ticks > risk[s] {
				risk[s] = safeDanger - ticks
			}
		}
	}
}

func TestRiskMapMatchesOld(t *testing.T) {
	n := 0
	playFast3(t, 12, func(g *Game, seed uint32) {
		check := func(extraSq, extraReach, kickSlot, kickSq int) {
			var a, b [Squares]int
			g.riskMapEx(&a, extraSq, extraReach, kickSlot, kickSq)
			g.riskMapExOld(&b, extraSq, extraReach, kickSlot, kickSq)
			n++
			if a != b {
				t.Fatalf("seed %d tick %d: riskMapEx(%d, %d, %d, %d) differs", seed, g.tick, extraSq, extraReach, kickSlot, kickSq)
			}
		}
		check(-1, 0, -1, -1)
		for i := 0; i < Gnomes; i++ {
			if b := &g.gnomes[i]; !b.out {
				check(b.square(), b.reach, -1, -1)
				check(b.square(), MaxReach, -1, -1)
			}
		}
		for c := 0; c < MaxCharges4; c++ {
			if ch := &g.charges[c]; ch.live && ch.slide == DirNone {
				s := ch.square()
				for d := uint8(DirUp); d <= DirLeft; d++ {
					if u := g.kickBurstSquare(s, d, c); u >= 0 {
						check(-1, 0, c, u)
					}
				}
			}
		}
	})
	t.Logf("%d risk maps matched", n)
}

// The phases below are as they stood before the third gas rewrite, which
// wrote their hot helpers out in place.

func (g *Game) phaseDamageOld() {
	for i := 0; i < Gnomes; i++ {
		gn := &g.gnomes[i]
		if gn.out {
			continue
		}
		if gn.dizzy > 0 {
			gn.dizzy--
			continue
		}
		s := gn.square()
		if g.flame[s] == 0 {
			continue
		}
		gn.flames--
		gn.dizzy = DizzyTicks
		if i != 0 {
			g.credit(int(g.flameOwner[s]), PtsKnock)
		}
		if gn.flames <= 0 {
			g.putOut(i)
		}
	}
}

func (g *Game) phasePickupOld() {
	for i := 0; i < Gnomes; i++ {
		gn := &g.gnomes[i]
		if gn.out || !atCentre(gn.px, gn.py) {
			continue
		}
		s := gn.square()
		if g.cells[s] != CellFloor || g.kit[s] == KitNone {
			continue
		}
		// Kit a gnome cannot use is left on the floor for a rival, never
		// eaten: a satchel at MaxCharges, a horn at MaxReach and a second
		// pair of boots all stay where they lie (a flame can still burn
		// them). Rules spec 2.5 phase 9.
		switch g.kit[s] {
		case KitSatchelKind:
			if gn.charges < MaxCharges {
				gn.charges++
				g.kit[s] = KitNone
			}
		case KitHornKind:
			if gn.reach < MaxReach {
				gn.reach++
				g.kit[s] = KitNone
			}
		case KitBootsKind:
			if !gn.boots {
				gn.boots = true
				g.kit[s] = KitNone
			}
		}
	}
}

func (g *Game) phaseMoveOld(inputs *[Gnomes]int) {
	// Who claims each square in the snapshot, as a bitmask of gnome indexes.
	var claimMask [Squares]int
	for i := 0; i < Gnomes; i++ {
		gn := &g.gnomes[i]
		if gn.out {
			continue
		}
		from, to := claims(gn)
		claimMask[from] |= 1 << i
		claimMask[to] |= 1 << i
	}
	// Pass 1: raw step intents. A standing gnome steps from its square; a
	// gnome one tick from its centre with a buffered turn steps from that
	// centre. Reversals and kicks resolve here, as before.
	var rawFrom, rawTo, swapWith, revTo [Gnomes]int
	var rawDir [Gnomes]uint8
	var cut [Gnomes]bool
	var want [Gnomes]int
	anyRaw, anyRev := false, false // nothing to resolve on most ticks
	for i := 0; i < Gnomes; i++ {
		rawFrom[i], rawTo[i], swapWith[i], revTo[i], want[i] = -1, -1, -1, -1, -1
		gn := &g.gnomes[i]
		if gn.out {
			gn.turn = DirNone
			continue
		}
		d := uint8(inputs[i] % 5)
		if gn.dir != DirNone {
			switch {
			case d != DirNone && d == opposite(gn.dir):
				// Reversing mid-step is allowed and immediate, but the
				// decision waits until every intent is known (below): a
				// follower starting into the vacated square this same
				// tick claims nothing in the snapshot yet, and reversing
				// into it would stack both gnomes on that centre.
				from, _, _ := ends(gn.px, gn.py, gn.dir)
				revTo[i] = from
				anyRev = true
				gn.turn = DirNone
				continue
			case d == gn.dir:
				gn.turn = DirNone // straight ahead cancels a buffered turn
			case d != DirNone:
				gn.turn = d // perpendicular: buffer the corner turn
			}
			if gn.turn == DirNone {
				continue
			}
			_, to, off := ends(gn.px, gn.py, gn.dir)
			if Sub-off > gn.speed() {
				continue // the corner is not reached this tick
			}
			rawFrom[i] = to
			rawDir[i] = gn.turn
			rawTo[i] = neighbour(to, gn.turn)
			cut[i] = true
			anyRaw = true
			continue
		}
		gn.turn = DirNone // a buffered turn never survives standing
		if d == DirNone {
			continue
		}
		s := gn.square()
		t := neighbour(s, d)
		if t >= 0 && !solid(g.cells[t]) && claimMask[t]&(^(1<<i)) == 0 {
			if c := g.chargeOn(t, -1); c >= 0 {
				ch := &g.charges[c]
				if gn.boots && ch.slide == DirNone {
					ch.slide = d // kick; the gnome stays
				}
				continue
			}
		}
		rawFrom[i] = s
		rawDir[i] = d
		rawTo[i] = t
		anyRaw = true
	}
	// Pass 2: a raw intent starts only if its target is open floor with no
	// charge and no other gnome claiming it — unless the one claimant is
	// itself stepping into this gnome's from-square (shouldering past).
	// Ticks with no raw intent (most) skip passes 2 to 4, and ticks with
	// no reversal skip that pass: each would find nothing to do.
	var blocked [Gnomes]bool
	if anyRaw {
		for i := 0; i < Gnomes; i++ {
			want[i] = -1
			t := rawTo[i]
			if rawDir[i] == DirNone || t < 0 || solid(g.cells[t]) || g.chargeOn(t, -1) >= 0 {
				continue
			}
			others := claimMask[t] &^ (1 << i)
			if others == 0 {
				want[i] = t
				continue
			}
			for j := 0; j < Gnomes; j++ {
				if others == 1<<j && rawTo[j] == rawFrom[i] && g.chargeOn(rawFrom[i], -1) < 0 {
					want[i] = t
					swapWith[i] = j
				}
			}
		}
		// Two gnomes aiming at one square are both blocked. A shoulder-past
		// whose partner is blocked (or never started) is blocked too: nobody
		// steps into a gnome that is staying put.
		for i := 0; i < Gnomes; i++ {
			if want[i] < 0 {
				continue
			}
			for j := i + 1; j < Gnomes; j++ {
				if want[j] >= 0 && want[i] == want[j] {
					blocked[i] = true
					blocked[j] = true
				}
			}
		}
		for changed := true; changed; {
			changed = false
			for i := 0; i < Gnomes; i++ {
				if want[i] >= 0 && !blocked[i] && swapWith[i] >= 0 {
					if j := swapWith[i]; want[j] < 0 || blocked[j] {
						blocked[i] = true
						changed = true
					}
				}
			}
		}
	}
	if anyRev {
		// Reversals resolve against the same snapshot and the starts that
		// survived it: denied by another gnome's claim on the square behind, by
		// a step actually starting into it this tick, or by another reversal
		// into it (both denied, like two starts at one square). A denied
		// reversal finishes the step instead; no list order wins.
		for i := 0; i < Gnomes; i++ {
			if revTo[i] < 0 || claimMask[revTo[i]]&^(1<<i) != 0 {
				continue
			}
			denied := false
			for j := 0; j < Gnomes; j++ {
				if j != i && (revTo[j] == revTo[i] || want[j] == revTo[i] && !blocked[j]) {
					denied = true
				}
			}
			if !denied {
				gn := &g.gnomes[i]
				gn.dir = opposite(gn.dir)
			}
		}
	}
	if anyRaw {
		for i := 0; i < Gnomes; i++ {
			if want[i] < 0 || blocked[i] {
				continue
			}
			gn := &g.gnomes[i]
			if cut[i] {
				// Reach the corner centre, then start the turn this same tick.
				gn.px, gn.py = (rawFrom[i]%W)*Sub, (rawFrom[i]/W)*Sub
				gn.turn = DirNone
			}
			gn.dir = rawDir[i]
		}
	}
	for i := 0; i < Gnomes; i++ {
		gn := &g.gnomes[i]
		if gn.out || gn.dir == DirNone {
			continue
		}
		// Advance at the gnome's speed, capped at the next centre, so a
		// speed change mid-step (dizzy starting or wearing off) can never
		// step over the centre and strand the gnome between squares.
		_, _, off := ends(gn.px, gn.py, gn.dir)
		step := gn.speed()
		if off == 0 {
			// On a centre starting a step (or cutting a corner): a whole
			// square is ahead.
			if step > Sub {
				step = Sub
			}
		} else if step > Sub-off {
			step = Sub - off
		}
		dx, dy := delta(gn.dir)
		gn.px += dx * step
		gn.py += dy * step
		if atCentre(gn.px, gn.py) {
			gn.dir = DirNone
			gn.turn = DirNone // a turn not taken at the centre is dropped
		}
	}
}

func (g *Game) phaseBurstOld() {
	var queue [MaxCharges4]int
	var queued [MaxCharges4]bool
	n := 0
	enqueue := func(c int) {
		if !queued[c] && n < MaxCharges4 {
			queued[c] = true
			queue[n] = c
			n++
		}
	}
	left := g.armed
	for c := 0; c < MaxCharges4 && left > 0; c++ {
		ch := &g.charges[c]
		if !ch.live {
			continue
		}
		left--
		ch.fuse--
		s := ch.square()
		if ch.fuse > 0 && g.flame[s] > 0 {
			// A charge resting in, or sliding into, a lit square goes off.
			ch.fuse = 0
			g.creditChain(int(g.flameOwner[s]), ch.owner)
		}
		if ch.fuse <= 0 {
			enqueue(c)
		}
	}
	// Fronts advance before bursts, in (placed, id, direction) order, so
	// two fronts reaching one square on a tick light it for the earlier
	// charge. A front that lights a charge's square sets that charge off
	// this tick; it joins the burst queue below.
	var order [MaxFronts]int
	m := 0
	for g.frontsHi > 0 && !g.fronts[g.frontsHi-1].live {
		g.frontsHi--
	}
	for f := 0; f < g.frontsHi; f++ {
		if g.fronts[f].live {
			order[m] = f
			m++
		}
	}
	for i := 1; i < m; i++ {
		for j := i; j > 0 && frontBefore(&g.fronts[order[j]], &g.fronts[order[j-1]]); j-- {
			order[j], order[j-1] = order[j-1], order[j]
		}
	}
	for k := 0; k < m; k++ {
		g.advanceFront(order[k], enqueue)
	}
	// Burst in (placed, id) order. A burst can set off a charge on its own
	// square, which joins the queue and is picked by the same order.
	for done := 0; done < n; done++ {
		best := done
		for k := done + 1; k < n; k++ {
			if burstBefore(&g.charges[queue[k]], &g.charges[queue[best]]) {
				best = k
			}
		}
		queue[done], queue[best] = queue[best], queue[done]
		ch := &g.charges[queue[done]]
		if !ch.live {
			continue
		}
		ch.live = false
		g.armed--
		ch.slide = DirNone
		owner, reach, placed, id := ch.owner, ch.reach, ch.placed, ch.id
		s := ch.square()
		g.light(s, owner)
		g.burnFloorKit(s)
		g.chainOnOld(s, owner, enqueue)
		for d := uint8(DirUp); d <= DirLeft; d++ {
			g.startFront(s, d, reach, owner, placed, id, enqueue)
		}
	}
}

func (g *Game) chainOnOld(s, owner int, enqueue func(int)) {
	left := g.armed
	for c := 0; c < MaxCharges4 && left > 0; c++ {
		o := &g.charges[c]
		if !o.live {
			continue
		}
		left--
		if o.fuse > 0 && o.square() == s {
			o.fuse = 0
			enqueue(c)
			g.creditChain(owner, o.owner)
		}
	}
}

// TestPhasesMatchOld plays real games and, on every tick, runs each
// rewritten phase and its old form on copies of the same state, in Step's
// order, and requires the two states to be equal after each phase.
func TestPhasesMatchOld(t *testing.T) {
	ticks := 0
	for seed := uint32(0); seed < 16; seed++ {
		g := New(seed)
		rng := seedState(seed + 91)
		for !g.Done() {
			in := g.Autopilot(uint32(intn(&rng, 1<<30) + 1))
			if seed%3 == 0 {
				in = intn(&rng, 10)
			}
			var inputs [Gnomes]int
			g.phaseInputs(in, &inputs)
			g.phasePlace(&inputs)
			same := func(name string, fresh, old func(h *Game)) {
				h := *g
				old(&h)
				fresh(g)
				if *g != h {
					t.Fatalf("seed %d tick %d: %s differs from the old form", seed, g.tick, name)
				}
			}
			inputsOld := inputs
			same("phaseMove", func(h *Game) { h.phaseMove(&inputs) }, func(h *Game) { h.phaseMoveOld(&inputsOld) })
			g.phaseSlide()
			g.phaseFlames()
			same("phaseBurst", (*Game).phaseBurst, (*Game).phaseBurstOld)
			same("phaseDamage", (*Game).phaseDamage, (*Game).phaseDamageOld)
			g.phaseCaveIn()
			same("phasePickup", (*Game).phasePickup, (*Game).phasePickupOld)
			g.phaseEnd()
			ticks++
		}
	}
	t.Logf("%d ticks matched", ticks)
}

// inLineTOld, rivalTargetOld and walkableOld are the forms before the third gas rewrite.

func (g *Game) inLineTOld(t, s, reach int) bool {
	if t < 0 || t == s {
		return false
	}
	var lit, dist [blastMax]int
	m := g.blast(s, reach, &lit, &dist)
	for k := 1; k < m; k++ { // lit[0] is s
		if lit[k] == t {
			return true
		}
	}
	return false
}

func (g *Game) rivalTargetOld(i int) int {
	s := g.gnomes[i].square()
	sx, sy := s%W, s/W
	best, bestKey := -1, 0
	for j := 0; j < Gnomes; j++ {
		o := &g.gnomes[j]
		if j == i || o.out {
			continue
		}
		t := o.square()
		dx, dy := t%W-sx, t/W-sy
		if dx < 0 {
			dx = -dx
		}
		if dy < 0 {
			dy = -dy
		}
		key := (dx+dy)*4 - (o.reach-StartReach)*6 - (o.charges-StartCharges)*3 + o.flames
		if j == 0 {
			// The crews settle their own grudges first: the player counts
			// as ten squares farther than they are (40 at 4 a square), so
			// a bot turns on the player only when the player is close and
			// no rival crew is near, or outlasts the other crews — not on
			// a player standing in the corner. Measured: at four squares
			// the crews focus the idle player down early and barely fight
			// each other; at ten they fight, and the cave still forces
			// the idle player out.
			key += 40
		}
		if best < 0 || key < bestKey {
			best, bestKey = t, key
		}
	}
	return best
}

func (g *Game) walkableOld(i, s int) bool {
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

func TestBotHelpersMatchOld(t *testing.T) {
	playFast3(t, 12, func(g *Game, seed uint32) {
		for i := 0; i < Gnomes; i++ {
			if got, want := g.rivalTarget(i), g.rivalTargetOld(i); got != want {
				t.Fatalf("seed %d tick %d: rivalTarget(%d) = %d, old %d", seed, g.tick, i, got, want)
			}
			for s := 0; s < Squares; s++ {
				if got, want := g.walkable(i, s), g.walkableOld(i, s); got != want {
					t.Fatalf("seed %d tick %d: walkable(%d, %d) = %v, old %v", seed, g.tick, i, s, got, want)
				}
			}
		}
		for _, tg := range []int{-1, g.gnomes[0].square(), g.gnomes[1].square(), sq(6, 5), sq(1, 1), sq(0, 3)} {
			for s := 0; s < Squares; s++ {
				for reach := 1; reach <= MaxReach; reach++ {
					if got, want := g.inLineT(tg, s, reach), g.inLineTOld(tg, s, reach); got != want {
						t.Fatalf("seed %d tick %d: inLineT(%d, %d, %d) = %v, old %v", seed, g.tick, tg, s, reach, got, want)
					}
				}
			}
		}
	})
}
