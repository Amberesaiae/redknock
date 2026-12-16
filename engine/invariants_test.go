package engine

import (
	"fmt"
	"testing"
)

// The invariants below hold after every tick of every run. They are the
// properties the rules spec promises (2.4, 2.5) written as checks on the
// whole state, so a broken phase shows up on the tick it breaks, whatever
// the inputs. Testing 7.2, determinism and bounds properties.

// checkInvariants returns the first broken invariant, or "". prev is the
// state one tick earlier (nil at the start).
func checkInvariants(g, prev *Game, start *Game) string {
	if g.tick < 0 || g.tick > RunTicks {
		return fmt.Sprintf("tick %d out of range", g.tick)
	}
	if g.score < 0 {
		return fmt.Sprintf("score %d below zero", g.score)
	}
	if prev != nil {
		if g.score < prev.score {
			return fmt.Sprintf("score fell from %d to %d", prev.score, g.score)
		}
		if g.tick != prev.tick+1 && !prev.Done() {
			return fmt.Sprintf("tick went %d to %d", prev.tick, g.tick)
		}
		if g.caveIdx < prev.caveIdx || g.nextID < prev.nextID {
			return "a counter went backwards"
		}
	}
	// Game.burning, a speed-up the rules never read, counts burning squares.
	if n := countBurning(g); n != g.burning {
		return fmt.Sprintf("%d squares burn but burning is %d", n, g.burning)
	}
	// Game.breakNear, a speed-up for the bots, counts each square's
	// breakable neighbours.
	for s := 0; s < Squares; s++ {
		n := uint8(0)
		for d := uint8(DirUp); d <= DirLeft; d++ {
			if t := neighbour(s, d); t >= 0 && breakable(g.cells[t]) {
				n++
			}
		}
		if g.breakNear[s] != n {
			return fmt.Sprintf("square %d has %d breakable neighbours but breakNear is %d", s, n, g.breakNear[s])
		}
	}
	var listed [Squares]bool
	for k := 0; k < g.burning; k++ {
		s := int(g.burnAt[k])
		if listed[s] || g.flame[s] == 0 {
			return fmt.Sprintf("burnAt[%d] = %d is listed twice or not burning", k, s)
		}
		listed[s] = true
	}
	armed := 0
	for c := 0; c < MaxCharges4; c++ {
		if g.charges[c].live {
			armed++
		}
	}
	if armed != g.armed {
		return fmt.Sprintf("%d charges live but armed is %d", armed, g.armed)
	}
	// Pending flame fronts are bounded and well formed (2.5 phase 6).
	for f := 0; f < MaxFronts; f++ {
		fr := &g.fronts[f]
		if !fr.live {
			continue
		}
		if f >= g.frontsHi {
			return fmt.Sprintf("front %d is live but frontsHi is %d", f, g.frontsHi)
		}
		if fr.left < 1 || fr.left > MaxReach || fr.dir < DirUp || fr.dir > DirLeft ||
			fr.s < 0 || fr.s >= Squares || fr.owner < 0 || fr.owner >= Gnomes {
			return fmt.Sprintf("front %d malformed: %+v", f, *fr)
		}
	}
	// End reason agrees with the state (2.5 phase 10).
	switch g.ended {
	case EndNone:
		if g.tick >= RunTicks {
			return "run reached RunTicks without ending"
		}
		if g.gnomes[0].out {
			return "player out but run not ended"
		}
	case EndTime:
		if g.tick != RunTicks || g.gnomes[0].out {
			return fmt.Sprintf("ended by time at tick %d (player out %v)", g.tick, g.gnomes[0].out)
		}
	case EndOut:
		if !g.gnomes[0].out {
			return "ended as player out but player is in"
		}
	case EndLastStand:
		if g.gnomes[0].out {
			return "last stand with the player out"
		}
		for i := 1; i <= Bots; i++ {
			if !g.gnomes[i].out {
				return "last stand with a bot still in"
			}
		}
	default:
		return fmt.Sprintf("unknown end reason %d", g.ended)
	}

	// Cells: walls and pillars never change, and a square only moves
	// forward: breakable -> cracking -> floor -> filled.
	filled := 0
	for s := 0; s < Squares; s++ {
		k, k0 := g.cells[s], start.cells[s]
		if k0 == CellWall || k0 == CellPillar {
			if k != k0 {
				return fmt.Sprintf("square %d was %d, now %d", s, k0, k)
			}
		}
		if k > CellFilled {
			return fmt.Sprintf("square %d has kind %d", s, k)
		}
		if k == CellFilled {
			filled++
		}
		if prev != nil && !cellStepOK(prev.cells[s], k) {
			return fmt.Sprintf("square %d went from %d to %d", s, prev.cells[s], k)
		}
		// Flames: lit only where a burst can reach; owner set iff lit.
		if g.flame[s] > FlameTicks {
			return fmt.Sprintf("square %d flame %d", s, g.flame[s])
		}
		if g.flame[s] > 0 {
			if k == CellWall || k == CellPillar || k == CellFilled {
				return fmt.Sprintf("solid square %d (kind %d) is lit", s, k)
			}
			if g.flameOwner[s] < 0 || g.flameOwner[s] >= Gnomes {
				return fmt.Sprintf("lit square %d has owner %d", s, g.flameOwner[s])
			}
		} else if g.flameOwner[s] != -1 {
			return fmt.Sprintf("unlit square %d has owner %d", s, g.flameOwner[s])
		}
		// Kit lives only on floor, in a barrel, or in a cracking barrel.
		if g.kit[s] > KitBootsKind {
			return fmt.Sprintf("square %d kit %d", s, g.kit[s])
		}
		if g.kit[s] != KitNone && k != CellFloor && k != CellBarrel && k != CellCracking {
			return fmt.Sprintf("kit %d on square %d of kind %d", g.kit[s], s, k)
		}
	}
	if filled != g.caveIdx {
		return fmt.Sprintf("%d filled squares but caveIdx %d", filled, g.caveIdx)
	}
	if want := cavesFilledBy(g.tick); g.caveIdx != want && !g.Done() {
		return fmt.Sprintf("caveIdx %d at tick %d, want %d", g.caveIdx, g.tick, want)
	}

	// Gnomes.
	var span [Squares]int
	for s := range span {
		span[s] = -1
	}
	for i := 0; i < Gnomes; i++ {
		gn := &g.gnomes[i]
		if gn.charges < StartCharges || gn.charges > MaxCharges || gn.reach < StartReach || gn.reach > MaxReach {
			return fmt.Sprintf("gnome %d charges %d reach %d", i, gn.charges, gn.reach)
		}
		if gn.flames < 0 || gn.flames > StartFlames || gn.dizzy < 0 || gn.dizzy > DizzyTicks {
			return fmt.Sprintf("gnome %d flames %d dizzy %d", i, gn.flames, gn.dizzy)
		}
		if n := g.liveCharges(i); n > gn.charges {
			return fmt.Sprintf("gnome %d has %d live charges, limit %d", i, n, gn.charges)
		}
		if prev != nil {
			p := &prev.gnomes[i]
			if p.out && !gn.out {
				return fmt.Sprintf("gnome %d came back", i)
			}
			if gn.charges < p.charges || gn.reach < p.reach || (p.boots && !gn.boots) || gn.flames > p.flames {
				return fmt.Sprintf("gnome %d lost kit or gained a flame", i)
			}
			if !gn.out && !p.out {
				dx, dy := gn.px-p.px, gn.py-p.py
				// One tick moves at most Speed a step, except the cave-in
				// put-back to a centre and the v3 corner cut: reaching the
				// centre and starting the buffered perpendicular step in
				// one tick moves Speed along each axis.
				cornerCut := p.dir != DirNone && gn.dir != DirNone &&
					gn.dir != p.dir && gn.dir != opposite(p.dir) &&
					dx*dx <= Speed*Speed && dy*dy <= Speed*Speed
				if dx*dx+dy*dy > Speed*Speed && !cornerCut &&
					!(atCentre(gn.px, gn.py) && gn.dir == DirNone) {
					return fmt.Sprintf("gnome %d jumped by (%d,%d)", i, dx, dy)
				}
			}
		}
		if gn.out {
			if gn.flames != 0 || gn.dir != DirNone || gn.turn != DirNone {
				return fmt.Sprintf("out gnome %d has flames %d dir %d turn %d", i, gn.flames, gn.dir, gn.turn)
			}
			continue
		}
		if gn.turn != DirNone && (gn.dir == DirNone || gn.turn == gn.dir || gn.turn == opposite(gn.dir)) {
			return fmt.Sprintf("gnome %d turn %d while stepping %d", i, gn.turn, gn.dir)
		}
		if gn.flames == 0 {
			return fmt.Sprintf("gnome %d has no flames but is in", i)
		}
		if msg := spanOK(gn.px, gn.py, gn.dir); msg != "" {
			return fmt.Sprintf("gnome %d: %s", i, msg)
		}
		from, to, _ := ends(gn.px, gn.py, gn.dir)
		for _, s := range [2]int{from, to} {
			if g.cells[s] != CellFloor {
				return fmt.Sprintf("gnome %d spans square %d of kind %d", i, s, g.cells[s])
			}
			// Since v3 spans may overlap mid-step: a follower in a vacated
			// trailing square, a conga line, or a shoulder-past crossing.
			// What must never happen is two gnomes standing on one square
			// or sharing a centre (checked below).
			if span[s] >= 0 && span[s] != i &&
				gn.dir == DirNone && g.gnomes[span[s]].dir == DirNone {
				return fmt.Sprintf("gnomes %d and %d both stand on square %d", span[s], i, s)
			}
			if span[s] < 0 {
				span[s] = i
			}
		}
		for j := 0; j < i; j++ {
			o := &g.gnomes[j]
			// The one allowed coincidence is the shoulder-past midpoint:
			// two gnomes crossing in opposite directions meet for a tick.
			crossing := gn.dir != DirNone && o.dir == opposite(gn.dir)
			if !o.out && o.px == gn.px && o.py == gn.py && !crossing {
				return fmt.Sprintf("gnomes %d and %d share a centre", j, i)
			}
		}
	}

	// Charges.
	var cspan [Squares]int
	for s := range cspan {
		cspan[s] = -1
	}
	for c := 0; c < MaxCharges4; c++ {
		ch := &g.charges[c]
		if !ch.live {
			continue
		}
		if ch.owner < 0 || ch.owner >= Gnomes || ch.reach < StartReach || ch.reach > MaxReach {
			return fmt.Sprintf("charge %d owner %d reach %d", c, ch.owner, ch.reach)
		}
		if ch.fuse < 1 || ch.fuse > FuseTicks {
			return fmt.Sprintf("live charge %d has fuse %d after the burst phase", c, ch.fuse)
		}
		if ch.id < 0 || ch.id >= g.nextID || ch.placed < 0 || ch.placed > g.tick {
			return fmt.Sprintf("charge %d id %d placed %d", c, ch.id, ch.placed)
		}
		if msg := spanOK(ch.x, ch.y, ch.slide); msg != "" {
			return fmt.Sprintf("charge %d: %s", c, msg)
		}
		from, to, _ := ends(ch.x, ch.y, ch.slide)
		for _, s := range [2]int{from, to} {
			if g.cells[s] != CellFloor {
				return fmt.Sprintf("charge %d spans square %d of kind %d", c, s, g.cells[s])
			}
			if cspan[s] >= 0 && cspan[s] != c {
				return fmt.Sprintf("charges %d and %d share square %d", cspan[s], c, s)
			}
			cspan[s] = c
		}
		for o := c + 1; o < MaxCharges4; o++ {
			if g.charges[o].live && g.charges[o].id == ch.id {
				return fmt.Sprintf("charges %d and %d share id %d", c, o, ch.id)
			}
		}
	}
	return ""
}

// cellStepOK reports whether one tick may turn kind a into kind b.
func cellStepOK(a, b uint8) bool {
	if a == b {
		return true
	}
	switch a {
	case CellRock, CellOre, CellBarrel:
		return b == CellCracking || b == CellFilled
	case CellCracking:
		return b == CellFloor || b == CellFilled
	case CellFloor:
		return b == CellFilled
	}
	return false
}

// cavesFilledBy is how many cave-in squares have filled once tick ticks
// have run (phase 8 runs before the tick counter moves on).
func cavesFilledBy(tick int) int {
	last := tick - 1 - CaveInStart - CaveInWarn
	if last < 0 {
		return 0
	}
	n := last/CaveInEvery + 1
	if n > CaveSquares {
		n = CaveSquares
	}
	return n
}

// spanOK checks a position: on the board, on a centre when standing, and
// off-centre only along its direction's axis.
func spanOK(px, py int, d uint8) string {
	if px < Sub || py < Sub || px > (W-2)*Sub || py > (H-2)*Sub {
		return fmt.Sprintf("position (%d,%d) off the interior", px, py)
	}
	rx, ry := px%Sub, py%Sub
	if d == DirNone && (rx != 0 || ry != 0) {
		return fmt.Sprintf("standing off-centre at (%d,%d)", px, py)
	}
	if rx != 0 && ry != 0 {
		return fmt.Sprintf("off-centre on both axes at (%d,%d)", px, py)
	}
	if (d == DirUp || d == DirDown) && rx != 0 || (d == DirLeft || d == DirRight) && ry != 0 {
		return fmt.Sprintf("off-centre across its direction %d at (%d,%d)", d, px, py)
	}
	return ""
}

// runChecked plays n inputs from next and checks every invariant after every
// tick. It returns the game for further checks.
func runChecked(t *testing.T, seed uint32, label string, next func(g *Game, k int) int) *Game {
	t.Helper()
	g := New(seed)
	start := *g
	if msg := checkInvariants(g, nil, &start); msg != "" {
		t.Fatalf("%s seed %d at start: %s", label, seed, msg)
	}
	prev := *g
	for k := 0; k < RunTicks+5; k++ {
		g.Step(next(g, k))
		if msg := checkInvariants(g, &prev, &start); msg != "" {
			t.Fatalf("%s seed %d tick %d: %s", label, seed, g.tick, msg)
		}
		prev = *g
	}
	if !g.Done() {
		t.Fatalf("%s seed %d: not done after RunTicks", label, seed)
	}
	return g
}

func invariantTrials(t *testing.T, full int) int {
	if testing.Short() {
		return full / 10
	}
	return full
}

// Random held-direction tapes, the way a person plays.
func TestInvariantsRandomTapes(t *testing.T) {
	s := seedState(101)
	for trial := 0; trial < invariantTrials(t, 150); trial++ {
		seed := xorshift(&s)
		in := randomTape(&s, RunTicks+5)
		runChecked(t, seed, "random", func(_ *Game, k int) int { return in[k] })
	}
}

// Any byte at all, including out-of-range symbols.
func TestInvariantsAnyBytes(t *testing.T) {
	s := seedState(102)
	for trial := 0; trial < invariantTrials(t, 60); trial++ {
		seed := xorshift(&s)
		runChecked(t, seed, "bytes", func(_ *Game, _ int) int { return int(xorshift(&s)%300) - 20 })
	}
}

// The autopilot plays well, so these runs reach kicks, kit, chains, knocks
// and the cave-in far more often than random input does.
func TestInvariantsAutopilot(t *testing.T) {
	s := seedState(103)
	var endings [4]int
	kicked := 0
	for trial := 0; trial < invariantTrials(t, 120); trial++ {
		seed := xorshift(&s)
		r := xorshift(&s)
		sawKick := false
		g := runChecked(t, seed, "autopilot", func(g *Game, _ int) int {
			for c := 0; c < MaxCharges4; c++ {
				if g.charges[c].live && g.charges[c].slide != DirNone {
					sawKick = true
				}
			}
			return g.Autopilot(r)
		})
		endings[g.ended]++
		if sawKick {
			kicked++
		}
	}
	if !testing.Short() {
		for e := EndTime; e <= EndLastStand; e++ {
			if endings[e] == 0 {
				t.Errorf("no autopilot run ended with reason %d (%v)", e, endings)
			}
		}
		if kicked == 0 {
			t.Error("no autopilot run kicked a charge; the slide phase went untested")
		}
	}
}

// Standing still is the plainest run: the cave-in must reach the player.
func TestInvariantsIdle(t *testing.T) {
	for seed := uint32(0); seed < uint32(invariantTrials(t, 40)); seed++ {
		runChecked(t, seed, "idle", func(_ *Game, _ int) int { return 0 })
	}
}

// Seeds at the edges of uint32 build a legal mine.
func TestInvariantsEdgeSeeds(t *testing.T) {
	for _, seed := range []uint32{0, 1, 0x7fffffff, 0x80000000, 0xfffffffe, 0xffffffff, rngZero} {
		g := runChecked(t, seed, "edge", func(g *Game, _ int) int { return g.Autopilot(seed) })
		if g.Tick() < 1 {
			t.Fatalf("seed %d: no ticks", seed)
		}
	}
}

// Regression (Slice J): seed 2798726606 stacked two gnomes on one square
// when a leader reversed on the same tick a follower started into its
// vacated square (found at tick 172 on one tape; the tape below, from
// seedState(815), stacked gnomes 0 and 2 on square 79 at tick 238 before
// the fix). The full run must now hold every invariant past both ticks,
// under that tape and under idle, autopilot and further random tapes.
func TestInvariantsReversalStackingSeed(t *testing.T) {
	const seed = 2798726606
	s := seedState(815)
	in := randomTape(&s, RunTicks+5)
	runChecked(t, seed, "reversal-stacking tape815", func(_ *Game, k int) int { return in[k] })
	runChecked(t, seed, "reversal-stacking idle", func(_ *Game, _ int) int { return 0 })
	runChecked(t, seed, "reversal-stacking autopilot", func(g *Game, _ int) int {
		return g.Autopilot(seed)
	})
	for trial := 0; trial < 8; trial++ {
		s := seedState(seed ^ uint32(trial*2654435761))
		tape := randomTape(&s, RunTicks+5)
		runChecked(t, seed, "reversal-stacking random", func(_ *Game, k int) int { return tape[k] })
	}
}
