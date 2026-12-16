package engine

import "testing"

// Rules spec 2.5 phase 2.
func TestPhase2PlaceOnCurrentSquare(t *testing.T) {
	g := blank()
	g.park()
	g.tick = 17
	g.phasePlace(only(0, sym(DirNone, true)))
	c := g.charges[0]
	if !c.live || c.square() != sq(1, 1) || c.fuse != FuseTicks || c.reach != StartReach || c.placed != 17 || c.owner != 0 {
		t.Fatalf("charge = %+v", c)
	}
	// One charge per square, and StartCharges is 1.
	g.phasePlace(only(0, sym(DirNone, true)))
	if g.liveCharges(0) != 1 {
		t.Fatalf("placed %d charges, want 1", g.liveCharges(0))
	}
}

func TestPhase2ChargeLimit(t *testing.T) {
	g := blank()
	g.park()
	g.gnomes[0].charges = 2
	g.phasePlace(only(0, sym(DirNone, true)))
	g.put(0, sq(3, 1))
	g.phasePlace(only(0, sym(DirNone, true)))
	g.put(0, sq(5, 1))
	g.phasePlace(only(0, sym(DirNone, true)))
	if n := g.liveCharges(0); n != 2 {
		t.Fatalf("live charges = %d, want 2", n)
	}
}

func TestPhase2DizzyCannotPlace(t *testing.T) {
	g := blank()
	g.park()
	g.gnomes[0].dizzy = 5
	g.phasePlace(only(0, sym(DirNone, true)))
	if g.liveCharges(0) != 0 {
		t.Fatal("a dizzy gnome placed a charge")
	}
}

// Rules spec 2.5 phase 3: a step takes Sub/Speed = 6 ticks.
func TestPhase3StepTakesSixTicks(t *testing.T) {
	g := blank()
	g.park()
	for k := 0; k < ticksPerSquare; k++ {
		if g.gnomes[0].square() == sq(2, 1) && atCentre(g.gnomes[0].px, g.gnomes[0].py) {
			t.Fatalf("arrived after %d ticks, want %d", k, ticksPerSquare)
		}
		g.phaseMove(only(0, sym(DirRight, false)))
	}
	gn := g.gnomes[0]
	if gn.px != 2*Sub || gn.py != Sub || gn.dir != DirNone {
		t.Fatalf("after 6 ticks: %+v", gn)
	}
}

func TestPhase3StepFinishesWithoutInput(t *testing.T) {
	g := blank()
	g.park()
	g.phaseMove(only(0, sym(DirRight, false)))
	for k := 1; k < ticksPerSquare; k++ {
		g.phaseMove(only(0, 0))
	}
	if g.gnomes[0].px != 2*Sub || g.gnomes[0].dir != DirNone {
		t.Fatalf("a started step must finish: %+v", g.gnomes[0])
	}
}

func TestPhase3BlockedSquares(t *testing.T) {
	cases := []struct {
		name string
		lay  func(g *Game)
		dir  uint8
	}{
		{"wall", func(g *Game) {}, DirUp},
		{"pillar", func(g *Game) { g.put(0, sq(1, 2)) }, DirRight},
		{"rock", func(g *Game) { g.cells[sq(2, 1)] = CellRock }, DirRight},
		{"barrel", func(g *Game) { g.cells[sq(2, 1)] = CellBarrel }, DirRight},
		{"cracking", func(g *Game) { g.cells[sq(2, 1)] = CellCracking }, DirRight},
		{"filled", func(g *Game) { g.cells[sq(2, 1)] = CellFilled }, DirRight},
		{"charge", func(g *Game) { g.addCharge(1, sq(2, 1), 30, 2) }, DirRight},
		{"gnome", func(g *Game) { g.put(1, sq(2, 1)) }, DirRight},
	}
	for _, tc := range cases {
		g := blank()
		g.park()
		tc.lay(g)
		before := g.gnomes[0]
		g.phaseMove(only(0, sym(tc.dir, false)))
		if g.gnomes[0] != before {
			t.Errorf("%s: gnome moved: %+v", tc.name, g.gnomes[0])
		}
	}
}

func TestPhase3SameTargetBlocksBoth(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(3, 1))
	g.put(1, sq(5, 1))
	var in [Gnomes]int
	in[0], in[1] = sym(DirRight, false), sym(DirLeft, false)
	g.phaseMove(&in)
	if g.gnomes[0].px != 3*Sub || g.gnomes[1].px != 5*Sub {
		t.Fatalf("both should be blocked: %d %d", g.gnomes[0].px, g.gnomes[1].px)
	}
}

func TestPhase3NoWinnerByListOrder(t *testing.T) {
	// Gnome 1 is listed after gnome 0 but must not lose a free square to it:
	// each aims at a different free square, so both move.
	g := blank()
	g.park()
	g.put(0, sq(3, 1))
	g.put(1, sq(5, 3))
	var in [Gnomes]int
	in[0], in[1] = sym(DirRight, false), sym(DirLeft, false)
	g.phaseMove(&in)
	if g.gnomes[0].dir != DirRight || g.gnomes[1].dir != DirLeft {
		t.Fatalf("both should start: %+v %+v", g.gnomes[0], g.gnomes[1])
	}
}

func TestPhase3ReverseMidStep(t *testing.T) {
	g := blank()
	g.park()
	g.phaseMove(only(0, sym(DirRight, false)))
	g.phaseMove(only(0, sym(DirRight, false)))
	g.phaseMove(only(0, sym(DirLeft, false)))
	gn := g.gnomes[0]
	if gn.dir != DirLeft || gn.px != Sub+Speed {
		t.Fatalf("after reverse: %+v", gn)
	}
	g.phaseMove(only(0, 0))
	if g.gnomes[0].px != Sub || g.gnomes[0].dir != DirNone {
		t.Fatalf("should be back on (1,1): %+v", g.gnomes[0])
	}
}

// Rules spec 2.5 phase 3 (v3): a perpendicular tap mid-step is buffered and
// cuts the corner on the tick the step would reach the centre, instead of
// being ignored and costing a dead tick standing on the centre.
func TestPhase3CornerTurnBufferedTap(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(2, 3))
	g.phaseMove(only(0, sym(DirRight, false))) // step (2,3) -> (3,3) starts
	g.phaseMove(only(0, sym(DirDown, false)))  // tap down mid-step, then release
	for k := 0; k < ticksPerSquare-2; k++ {
		g.phaseMove(only(0, 0))
	}
	gn := g.gnomes[0]
	// ticksPerSquare ticks after starting right the gnome has cut the corner at (3,3)
	// and is one tick into the step down: no tick was spent standing.
	if gn.px != 3*Sub || gn.py != 3*Sub+Speed || gn.dir != DirDown || gn.turn != DirNone {
		t.Fatalf("corner cut: %+v", gn)
	}
}

func TestPhase3CornerTurnHeldAndCancelled(t *testing.T) {
	// Held perpendicular input cuts the corner the same way.
	g := blank()
	g.park()
	g.put(0, sq(2, 3))
	g.phaseMove(only(0, sym(DirRight, false)))
	for k := 0; k < ticksPerSquare-1; k++ {
		g.phaseMove(only(0, sym(DirDown, false)))
	}
	if gn := g.gnomes[0]; gn.px != 3*Sub || gn.py != 3*Sub+Speed || gn.dir != DirDown {
		t.Fatalf("held corner turn: %+v", gn)
	}
	// Straight input after the tap cancels the buffered turn.
	g = blank()
	g.park()
	g.put(0, sq(2, 3))
	g.phaseMove(only(0, sym(DirRight, false)))
	g.phaseMove(only(0, sym(DirDown, false)))
	for k := 0; k < ticksPerSquare-2; k++ {
		g.phaseMove(only(0, sym(DirRight, false)))
	}
	if gn := g.gnomes[0]; gn.px != 3*Sub || gn.py != 3*Sub || gn.dir != DirNone {
		t.Fatalf("cancelled turn should arrive standing at (3,3): %+v", gn)
	}
}

func TestPhase3CornerTurnBlockedDropsAtCentre(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(2, 3))
	g.cells[sq(3, 4)] = CellRock // the turn square is solid
	g.countBreakNear()
	g.phaseMove(only(0, sym(DirRight, false)))
	g.phaseMove(only(0, sym(DirDown, false)))
	for k := 0; k < ticksPerSquare-2; k++ {
		g.phaseMove(only(0, 0))
	}
	if gn := g.gnomes[0]; gn.px != 3*Sub || gn.py != 3*Sub || gn.dir != DirNone || gn.turn != DirNone {
		t.Fatalf("blocked turn should arrive standing, buffer dropped: %+v", gn)
	}
	// The dropped buffer must not fire later when the square opens.
	g.cells[sq(3, 4)] = CellFloor
	g.countBreakNear()
	g.phaseMove(only(0, 0))
	if g.gnomes[0].py != 3*Sub {
		t.Fatalf("stale buffered turn fired: %+v", g.gnomes[0])
	}
}

// Rules spec 2.5 phase 3 (v3): past halfway a gnome vacates the square it is
// leaving, so a follower starts into it just past the leader's halfway
// tick, not after a full square of dead gap.
func TestPhase3FollowIntoVacatingSquare(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(2, 1))
	g.put(1, sq(3, 1))
	var in [Gnomes]int
	in[0], in[1] = sym(DirRight, false), sym(DirRight, false)
	// Leader starts at once; the follower is held while the leader is in the
	// first half of its step, then starts into the vacated square.
	startTick := ticksPerSquare/2 + 2 // leader past halfway at this tick's snapshot
	for k := 1; k < startTick; k++ {
		g.phaseMove(&in)
		if g.gnomes[0].px != 2*Sub {
			t.Fatalf("tick %d: follower started into a claimed square: %+v", k, g.gnomes[0])
		}
	}
	g.phaseMove(&in) // leader past halfway, (3,1) vacated
	if gn := g.gnomes[0]; gn.px != 2*Sub+Speed || gn.dir != DirRight {
		t.Fatalf("follower should be following by tick %d: %+v", startTick, gn)
	}
	// Both keep moving at the same speed, never sharing a centre.
	for k := 0; k < 2*ticksPerSquare; k++ {
		g.phaseMove(&in)
		if g.gnomes[0].px >= g.gnomes[1].px {
			t.Fatalf("follower caught the leader: %d >= %d", g.gnomes[0].px, g.gnomes[1].px)
		}
	}
}

// Rules spec 2.5 phase 3 (v3): head-on in a corridor, two gnomes stepping
// into each other's squares shoulder past instead of deadlocking.
func TestPhase3HeadOnShoulderPast(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(3, 1))
	g.put(1, sq(4, 1))
	var in [Gnomes]int
	in[0], in[1] = sym(DirRight, false), sym(DirLeft, false)
	for k := 0; k < ticksPerSquare; k++ {
		g.phaseMove(&in)
	}
	if g.gnomes[0].px != 4*Sub || g.gnomes[1].px != 3*Sub {
		t.Fatalf("they should have swapped squares: %d %d", g.gnomes[0].px, g.gnomes[1].px)
	}
	if g.gnomes[0].dir != DirNone || g.gnomes[1].dir != DirNone {
		t.Fatalf("both should arrive standing: %+v %+v", g.gnomes[0], g.gnomes[1])
	}
}

func TestPhase3ShoulderPastNeedsBothMoving(t *testing.T) {
	// One gnome standing still is still a wall: no stepping into it.
	g := blank()
	g.park()
	g.put(0, sq(3, 1))
	g.put(1, sq(4, 1))
	g.phaseMove(only(0, sym(DirRight, false)))
	if g.gnomes[0].px != 3*Sub {
		t.Fatalf("stepped into a standing gnome: %+v", g.gnomes[0])
	}
	// A charge on either square stops the swap: nobody shoulders onto one.
	g = blank()
	g.park()
	g.put(0, sq(3, 1))
	g.put(1, sq(4, 1))
	g.addCharge(1, sq(4, 1), 30, 2)
	var in [Gnomes]int
	in[0], in[1] = sym(DirRight, false), sym(DirLeft, false)
	g.phaseMove(&in)
	if g.gnomes[0].px != 3*Sub || g.gnomes[1].px != 4*Sub {
		t.Fatalf("swap onto a charge: %d %d", g.gnomes[0].px, g.gnomes[1].px)
	}
	// A third gnome aiming at a swap square from outside is simply held by
	// the claim; the swap itself still goes through.
	g = blank()
	g.park()
	g.put(0, sq(3, 3))
	g.put(1, sq(4, 3))
	g.put(2, sq(5, 3))
	in = [Gnomes]int{}
	in[0], in[1], in[2] = sym(DirRight, false), sym(DirLeft, false), sym(DirLeft, false)
	g.phaseMove(&in)
	if g.gnomes[0].dir != DirRight || g.gnomes[1].dir != DirLeft || g.gnomes[2].px != 5*Sub {
		t.Fatalf("swap should proceed, third held: %+v %+v %+v", g.gnomes[0], g.gnomes[1], g.gnomes[2])
	}
	// But if one partner cannot start, the other must not step into it:
	// gnome 2 is cutting the corner into gnome 0's square, so gnome 1's
	// half of the swap is claimed by two gnomes and neither half moves.
	g = blank()
	g.park()
	g.put(0, sq(3, 3))
	g.put(1, sq(4, 3))
	g.put(2, sq(3, 4))
	g.gnomes[2].py = 4*Sub - (Sub - Speed) // one tick from (3,3), heading up
	g.gnomes[2].dir = DirUp
	in = [Gnomes]int{}
	in[0], in[1], in[2] = sym(DirRight, false), sym(DirLeft, false), sym(DirRight, false)
	g.phaseMove(&in)
	if g.gnomes[0].px != 3*Sub || g.gnomes[1].px != 4*Sub ||
		g.gnomes[2].px != 3*Sub || g.gnomes[2].py != 3*Sub || g.gnomes[2].dir != DirNone {
		t.Fatalf("half-blocked swap must block both halves: %+v %+v %+v",
			g.gnomes[0], g.gnomes[1], g.gnomes[2])
	}
}

// Rules spec 2.5 phase 2 (v3): placement square is the nearest square, with
// halfway counting as the square being entered.
func TestPhase2PlacementSquareMidStep(t *testing.T) {
	cases := []struct {
		off  int
		want int
	}{
		{Speed, sq(1, 1)},
		{Sub/2 - Speed, sq(1, 1)},
		{Sub / 2, sq(2, 1)}, // halfway: ahead, not behind
		{Sub/2 + Speed, sq(2, 1)},
		{Sub - Speed, sq(2, 1)},
	}
	for _, tc := range cases {
		g := blank()
		g.park()
		g.gnomes[0].px = Sub + tc.off
		g.gnomes[0].dir = DirRight
		g.phasePlace(only(0, sym(DirNone, true)))
		if n := g.liveCharges(0); n != 1 || g.charges[0].square() != tc.want {
			t.Errorf("off %d: charge on %d, want %d", tc.off, g.charges[0].square(), tc.want)
		}
	}
}

// Rules spec 2.5 phases 3 and 4: boots kick a charge, which slides until the
// next square is not open.
func TestPhase4KickSlidesToWall(t *testing.T) {
	g := blank()
	g.park()
	g.gnomes[0].boots = true
	c := g.addCharge(0, sq(2, 1), 50, 2)
	g.phaseMove(only(0, sym(DirRight, false)))
	if g.charges[c].slide != DirRight || g.gnomes[0].px != Sub {
		t.Fatalf("kick: charge %+v gnome %+v", g.charges[c], g.gnomes[0])
	}
	for k := 0; k < 100; k++ {
		g.phaseSlide()
	}
	ch := g.charges[c]
	// Bot 1 is parked on (11,1), so the charge stops on (10,1).
	if ch.slide != DirNone || ch.square() != sq(10, 1) || !atCentre(ch.x, ch.y) {
		t.Fatalf("slide ended at %+v (square %d)", ch, ch.square())
	}
}

func TestPhase4NoKickWithoutBoots(t *testing.T) {
	g := blank()
	g.park()
	c := g.addCharge(0, sq(2, 1), 50, 2)
	g.phaseMove(only(0, sym(DirRight, false)))
	if g.charges[c].slide != DirNone {
		t.Fatal("kicked without boots")
	}
}

func TestPhase4SlideTicksPerSquare(t *testing.T) {
	g := blank()
	g.park()
	c := g.addCharge(0, sq(3, 1), 50, 2)
	g.charges[c].slide = DirRight
	for k := 0; k < Sub/KickSpeed; k++ {
		g.phaseSlide()
	}
	if g.charges[c].x != 4*Sub {
		t.Fatalf("after %d ticks x = %d, want %d", Sub/KickSpeed, g.charges[c].x, 4*Sub)
	}
}

// Rules spec 2.5 phase 3 (v3): reversing back into a follower that started
// into the vacated square is denied; the leader finishes its step instead of
// stacking both gnomes on one centre.
func TestPhase3ReverseIntoFollowerDenied(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(2, 1)) // follower
	g.put(1, sq(3, 1)) // leader
	var in [Gnomes]int
	in[0], in[1] = sym(DirRight, false), sym(DirRight, false)
	for k := 0; k < ticksPerSquare/2+2; k++ {
		g.phaseMove(&in) // follower starts into the vacated (3,1) past halfway
	}
	in[1] = sym(DirLeft, false) // leader tries to reverse back into it
	for k := 0; k < ticksPerSquare-1; k++ {
		g.phaseMove(&in)
		if g.gnomes[0].px == g.gnomes[1].px && g.gnomes[0].py == g.gnomes[1].py {
			t.Fatalf("gnomes stacked on one centre at tick %d", k)
		}
	}
	if g.gnomes[1].px != 4*Sub || g.gnomes[0].px != 3*Sub {
		t.Fatalf("leader should finish at (4,1), follower arrive (3,1): %+v %+v",
			g.gnomes[1], g.gnomes[0])
	}
}

// Rules spec 2.5 phase 3 (v4): the same-tick form of the reversal above.
// On the first tick the leader's leaving square is vacated, the follower
// starts into it and the leader reverses into it on that same tick. The
// snapshot claim alone cannot arbitrate this (the follower claims nothing
// yet), so the reversal must also yield to a step starting into its target
// this tick; otherwise the leader arrives, stands, and the follower arrives
// on top of it. Both list orders must resolve the same way.
func TestPhase3ReverseSameTickFollowerStarts(t *testing.T) {
	for _, tc := range []struct{ follower, leader int }{{0, 1}, {1, 0}} {
		g := blank()
		g.park()
		g.put(tc.follower, sq(2, 1))
		g.put(tc.leader, sq(3, 1))
		var in [Gnomes]int
		in[tc.follower], in[tc.leader] = sym(DirRight, false), sym(DirRight, false)
		for k := 0; k < 6; k++ {
			g.phaseMove(&in) // leader now past halfway; (3,1) vacated
		}
		in[tc.leader] = sym(DirLeft, false) // reverse on the follower's start tick
		g.phaseMove(&in)
		if gn := g.gnomes[tc.leader]; gn.dir != DirRight {
			t.Fatalf("follower %d leader %d: reversal into a same-tick start was allowed: %+v",
				tc.follower, tc.leader, gn)
		}
		in[tc.leader] = 0
		for k := 0; k < 9; k++ {
			g.phaseMove(&in)
			f, l := g.gnomes[tc.follower], g.gnomes[tc.leader]
			if f.px == l.px && f.py == l.py {
				t.Fatalf("follower %d leader %d: gnomes stacked on one centre", tc.follower, tc.leader)
			}
		}
		if g.gnomes[tc.leader].px != 4*Sub || g.gnomes[tc.follower].px != 3*Sub {
			t.Fatalf("follower %d leader %d: leader should finish at (4,1), follower arrive (3,1): %+v %+v",
				tc.follower, tc.leader, g.gnomes[tc.leader], g.gnomes[tc.follower])
		}
	}
}

// The same arbitration when the step starting into the reversal target is a
// corner cut, not a start from standing: the cut is a raw intent like any
// other, so the reversal yields to it too.
func TestPhase3ReverseSameTickCornerCutStarts(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(4, 2)) // cutting into the vacated (5,3) via (5,2)
	g.gnomes[0].px = 4*Sub + (Sub - Speed)
	g.gnomes[0].dir = DirRight
	g.put(1, sq(5, 3)) // leader, past halfway to (6,3)
	g.gnomes[1].px = 5*Sub + 12
	g.gnomes[1].dir = DirRight
	var in [Gnomes]int
	in[0], in[1] = sym(DirDown, false), sym(DirLeft, false)
	g.phaseMove(&in)
	if gn := g.gnomes[1]; gn.dir != DirRight {
		t.Fatalf("reversal into a same-tick corner cut was allowed: %+v", gn)
	}
	if gn := g.gnomes[0]; gn.dir != DirDown || gn.px != 5*Sub || gn.py != 2*Sub+Speed {
		t.Fatalf("corner cut should start: %+v", gn)
	}
	in[0], in[1] = 0, 0
	for k := 0; k < 9; k++ {
		g.phaseMove(&in)
		if g.gnomes[0].px == g.gnomes[1].px && g.gnomes[0].py == g.gnomes[1].py {
			t.Fatal("gnomes stacked on one centre")
		}
	}
	if g.gnomes[1].px != 6*Sub || g.gnomes[1].py != 3*Sub ||
		g.gnomes[0].px != 5*Sub || g.gnomes[0].py != 3*Sub {
		t.Fatalf("leader should finish at (6,3), cutter arrive (5,3): %+v %+v",
			g.gnomes[1], g.gnomes[0])
	}
}

// Two reversals into one vacated square are both denied, like two steps
// aiming at one square: neither wins by list order.
func TestPhase3TwoReversalsSameSquareBothDenied(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(3, 3)) // stepping right, past halfway
	g.gnomes[0].px = 3*Sub + 12
	g.gnomes[0].dir = DirRight
	g.put(1, sq(3, 3)) // stepping left, past halfway
	g.gnomes[1].px = 3*Sub - 12
	g.gnomes[1].dir = DirLeft
	var in [Gnomes]int
	in[0], in[1] = sym(DirLeft, false), sym(DirRight, false)
	for k := 0; k < 4; k++ {
		g.phaseMove(&in)
		in[0], in[1] = 0, 0
		if g.gnomes[0].px == g.gnomes[1].px && g.gnomes[0].py == g.gnomes[1].py {
			t.Fatal("gnomes stacked on one centre")
		}
	}
	if g.gnomes[0].px != 4*Sub || g.gnomes[1].px != 2*Sub {
		t.Fatalf("both reversals should be denied: %+v %+v", g.gnomes[0], g.gnomes[1])
	}
}

// A reversal is denied only by a step that actually starts: two followers
// aiming at the vacated square block each other, so the leader may still
// reverse into it.
func TestPhase3ReverseAllowedWhenStartersBlockEachOther(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(2, 1))
	g.put(1, sq(3, 1)) // leader
	g.put(2, sq(3, 2))
	var in [Gnomes]int
	in[0], in[1] = sym(DirRight, false), sym(DirRight, false)
	for k := 0; k < 6; k++ {
		g.phaseMove(&in) // leader past halfway; (3,1) vacated
	}
	in[1], in[2] = sym(DirLeft, false), sym(DirUp, false)
	g.phaseMove(&in)
	if gn := g.gnomes[1]; gn.dir != DirLeft || gn.px != 3*Sub+10 {
		t.Fatalf("reversal should proceed when both starters are blocked: %+v", gn)
	}
	if g.gnomes[0].px != 2*Sub || g.gnomes[2].py != 2*Sub {
		t.Fatalf("both starters should stay put: %+v %+v", g.gnomes[0], g.gnomes[2])
	}
}
