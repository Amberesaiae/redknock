package engine

import "testing"

// Rules spec 2.9: a bot standing in a blast runs for a safe square.
func TestBotEscapesDanger(t *testing.T) {
	g := blank()
	g.put(0, sq(1, 9))
	g.put(1, sq(5, 1))
	g.put(2, sq(11, 9))
	g.put(3, sq(11, 7))
	g.addCharge(1, sq(5, 1), 30, 2)
	var danger [Squares]int
	g.dangerMap(&danger, -1, 0)
	// The front runs one square a tick: (7,1), two out, burns at fuse+2.
	if danger[sq(5, 1)] != 30 || danger[sq(7, 1)] != 32 || danger[sq(8, 1)] != safeDanger {
		t.Fatalf("danger map wrong: %d %d %d", danger[sq(5, 1)], danger[sq(7, 1)], danger[sq(8, 1)])
	}
	var risk [Squares]int
	g.riskMap(&risk, -1, 0)
	d := g.botThink(1, &risk, &g.rngBots)
	if d == DirNone || d >= 5 {
		t.Fatalf("bot should step away, got input %d", d)
	}
}

func TestBotDangerFollowsChains(t *testing.T) {
	g := blank()
	g.park()
	g.addCharge(1, sq(3, 5), 5, 2)
	g.addCharge(2, sq(5, 5), 50, 2)
	var danger [Squares]int
	g.dangerMap(&danger, -1, 0)
	// The first front reaches the second charge in 5+2 ticks; it bursts
	// then, and its own front needs 2 more to reach (7,5).
	if danger[sq(7, 5)] != 9 {
		t.Fatalf("chained square burns in %d, want 9", danger[sq(7, 5)])
	}
}

func TestBotPlacesOnlyWithAnEscape(t *testing.T) {
	// A bot boxed in a dead end next to a rock must not place.
	g := blank()
	g.put(0, sq(1, 9))
	g.put(1, sq(11, 1))
	g.put(2, sq(5, 9))
	g.put(3, sq(9, 9))
	g.cells[sq(10, 1)] = CellRock
	g.cells[sq(11, 2)] = CellRock
	g.countBreakNear()
	var risk [Squares]int
	g.riskMap(&risk, -1, 0)
	for k := 0; k < 50; k++ {
		if in := g.botThink(1, &risk, &g.rngBots); in >= 5 {
			t.Fatal("bot placed with no way out")
		}
	}
}

// Over many seeds with an idle player, bots must crack rock and must rarely
// knock themselves out: a check on the whole behaviour, not one rule.
func TestBotsPlayTheGame(t *testing.T) {
	outs, cracks := 0, 0
	for seed := uint32(1); seed <= 100; seed++ {
		g := New(seed)
		before := 0
		for s := 0; s < Squares; s++ {
			if breakable(g.cells[s]) {
				before++
			}
		}
		for k := 0; k < 1200 && !g.Done(); k++ {
			g.Step(0)
		}
		after := 0
		for s := 0; s < Squares; s++ {
			if breakable(g.cells[s]) {
				after++
			}
		}
		cracks += before - after
		for i := 1; i < Gnomes; i++ {
			if g.gnomes[i].out {
				outs++
			}
		}
	}
	if cracks < 100*10 {
		t.Errorf("bots cracked %d squares in 100 runs; they should work the rock", cracks)
	}
	if outs > 100*Bots/2 {
		t.Errorf("%d of %d bots went out; they should mostly survive", outs, 100*Bots)
	}
}

func TestAutopilotChangesNothing(t *testing.T) {
	g := New(9)
	for k := 0; k < 300; k++ {
		h := g.Hash()
		in := g.Autopilot(77)
		if g.Hash() != h {
			t.Fatal("Autopilot changed the game")
		}
		if in < 0 || in > 9 {
			t.Fatalf("Autopilot gave %d", in)
		}
		g.Step(in)
	}
}

func TestAutopilotOutlastsIdle(t *testing.T) {
	idle, auto := 0, 0
	for seed := uint32(1); seed <= 40; seed++ {
		a, b := New(seed), New(seed)
		for !a.Done() {
			a.Step(0)
		}
		for !b.Done() {
			b.Step(b.Autopilot(seed))
		}
		idle += a.Tick()
		auto += b.Tick() + b.Score()
	}
	if auto <= idle {
		t.Fatalf("autopilot (%d) should beat standing still (%d)", auto, idle)
	}
}

// Rules spec 2.9: rival crews. A bot hunts the nearest rival gnome, other
// bots included, not only the player; the player counts as ten squares
// farther, so a cornered idle player is not focus-fired, but a player who
// comes close with no rival crew near is the target. A grown rival counts
// as nearer.
func TestBotTargetsNearestRivalCrew(t *testing.T) {
	g := blank()
	g.put(0, sq(1, 1))
	g.put(1, sq(11, 1))
	g.put(2, sq(1, 9))
	g.put(3, sq(11, 9))
	if got := g.rivalTarget(1); got != sq(11, 9) {
		t.Fatalf("bot 1 targets square %d, want bot 3 at %d", got, sq(11, 9))
	}
	if got := g.rivalTarget(2); got != sq(11, 9) {
		t.Fatalf("bot 2 targets square %d, want bot 3 at %d, not the player", got, sq(11, 9))
	}
	// The player comes close and the other crews are far: now the player
	// is the target, ten-square penalty and all.
	g.put(2, sq(1, 9))
	g.put(3, sq(1, 7))
	g.put(0, sq(11, 3))
	if got := g.rivalTarget(1); got != sq(11, 3) {
		t.Fatalf("bot 1 targets square %d, want the close player at %d", got, sq(11, 3))
	}
	// A rival with grown reach is the most threatening, even farther off.
	g.put(0, sq(1, 1))
	g.put(1, sq(5, 5))
	g.put(2, sq(5, 7))
	g.put(3, sq(5, 9))
	g.gnomes[3].reach = MaxReach
	if got := g.rivalTarget(1); got != sq(5, 9) {
		t.Fatalf("bot 1 targets square %d, want the grown bot 3 at %d", got, sq(5, 9))
	}
	// In line with the target rival counts; in line with the player alone,
	// while hunting a bot, does not.
	g.put(1, sq(11, 5))
	g.put(3, sq(11, 9))
	g.gnomes[3].reach = StartReach
	g.put(2, sq(1, 9))
	if !g.inLineWithRival(1, sq(11, 7), 2) {
		t.Fatal("a burst from (11,7) reaches bot 3 at (11,9)")
	}
}

// Rules spec 2.9: boxed in with no safe square reachable, a bot takes the
// least-bad step (the neighbour that knocks latest) instead of standing
// still in the blast. A neighbour whose flame goes out before the bot's
// square becomes it beats a neighbour that burns later.
func TestBotBoxedEscapeLeastBad(t *testing.T) {
	g := blank()
	g.park()
	g.put(1, sq(5, 5))
	// Enclose the cross around (5,5): only its four neighbours are open.
	for _, s := range []int{sq(4, 4), sq(6, 4), sq(4, 6), sq(6, 6),
		sq(5, 3), sq(7, 5), sq(5, 7), sq(3, 5)} {
		g.cells[s] = CellRock
	}
	g.countBreakNear()
	var risk [Squares]int
	risk[sq(5, 5)] = safeDanger - 5  // own square burns in 5
	risk[sq(5, 4)] = safeDanger - 4  // up burns sooner
	risk[sq(6, 5)] = safeDanger - 20 // right knocks latest
	risk[sq(5, 6)] = safeDanger - 8
	risk[sq(4, 5)] = safeDanger - 6
	if d := g.botThink(1, &risk, &g.rngBots); d != DirRight {
		t.Fatalf("boxed bot chose %d, want DirRight (latest knock)", d)
	}
	// The right neighbour is burning now but its flame dies in 2 ticks,
	// before the bot's square becomes it halfway through the step.
	g.flame[sq(6, 5)] = 2
	rebuildBurning(g)
	risk[sq(6, 5)] = safeDanger
	if d := g.leastBad(1, sq(5, 5), &risk); d != DirRight {
		t.Fatalf("least-bad chose %d, want DirRight (flame expires first)", d)
	}
	// Every neighbour knocks sooner than staying: stay.
	risk[sq(6, 5)] = safeDanger - 3
	risk[sq(5, 6)] = safeDanger - 4
	risk[sq(4, 5)] = safeDanger - 4
	g.flame[sq(6, 5)] = 0
	rebuildBurning(g)
	if d := g.leastBad(1, sq(5, 5), &risk); d != DirNone {
		t.Fatalf("least-bad chose %d, want DirNone (staying knocks latest)", d)
	}
}

// Rules spec 2.9: the danger map prices a sliding charge where it will
// burst, not where it was kicked from.
func TestDangerMapSlidingChargeFutureSquare(t *testing.T) {
	g := blank()
	g.park()
	g.cells[sq(8, 5)] = CellRock
	g.countBreakNear()
	c := g.addCharge(0, sq(3, 5), 60, 2)
	g.charges[c].slide = DirRight
	var danger [Squares]int
	g.dangerMap(&danger, -1, 0)
	if danger[sq(7, 5)] != 60 {
		t.Fatalf("resting square (7,5) danger %d, want 60", danger[sq(7, 5)])
	}
	if danger[sq(3, 5)] != safeDanger {
		t.Fatalf("kick square (3,5) danger %d, want safe", danger[sq(3, 5)])
	}
}

// Rules spec 2.9: two gnomes aiming at one square are both blocked, so a
// goal search yields a square another bot intends to step into instead of
// deadlocking on it. Escape searches do not yield.
func TestBotGoalSearchYieldsContestedSquare(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(5, 2))
	g.put(1, sq(4, 3))
	g.botIntent[1] = DirRight // bot 1 means to step into (5,3)
	g.cells[sq(5, 4)] = CellRock
	g.countBreakNear()
	var risk [Squares]int
	// (5,3) is next to the rock, so it is the nearest goal square, but it
	// is contested: the search must go another way, not down into it.
	if d, ok := g.botSearch(0, sq(5, 2), &risk, 1, false); !ok || d == DirDown {
		t.Fatalf("goal search chose %d ok=%v, want a way round", d, ok)
	}
}

// Rules spec 2.9: mid-step a bot plans from the square it is entering and
// buffers the corner turn instead of finishing the step and planning late.
func TestBotPlansCornerTurnMidStep(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(1, 1))
	g.put(1, sq(4, 5))
	g.gnomes[1].px += 4 // mid-step right, entering (5,5)
	g.gnomes[1].dir = DirRight
	g.cells[sq(5, 3)] = CellRock // (5,4) is next to a breakable: the goal, straight up
	g.cells[sq(6, 5)] = CellWall // straight on is shut
	g.countBreakNear()
	var risk [Squares]int
	g.riskMap(&risk, -1, 0)
	if d := g.botThink(1, &risk, &g.rngBots); d != DirUp {
		t.Fatalf("mid-step bot chose %d, want DirUp (buffered corner turn)", d)
	}
}

// Rules spec 2.9: a bot entering a placing square places on the move when
// the eagerness roll succeeds, instead of stopping to roll again.
func TestBotPlacesOnTheMove(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(1, 1))
	g.put(1, sq(5, 5))
	g.gnomes[1].px += 12 // past halfway into (6,5): placement square is (6,5)
	g.gnomes[1].dir = DirRight
	g.cells[sq(6, 4)] = CellRock
	g.countBreakNear()
	var risk [Squares]int
	g.riskMap(&risk, -1, 0)
	placed := false
	for k := 0; k < 50 && !placed; k++ {
		if in := g.botThink(1, &risk, &g.rngBots); in >= 5 {
			placed = true
		}
	}
	if !placed {
		t.Fatal("bot never placed on the move entering a placing square")
	}
}

// Rules spec 2.9: occupancy follows claims, with one caution: a bot never
// starts a step into a square a gnome is leaving, even past halfway when
// it is vacated, because the leader may reverse into it on the same tick.
// The square it heads into is claimed. A trailing square may be planned
// through as a later step of a path: following.
func TestBotFollowVacatedAndTrailingSquares(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(1, 1))
	g.put(1, sq(4, 5))
	g.put(2, sq(5, 5))
	g.gnomes[2].px += 12 // past halfway from (5,5) to (6,5)
	g.gnomes[2].dir = DirRight
	if g.walkable(1, sq(5, 5)) {
		t.Fatal("vacated trailing square (5,5) should not be stepped into at once")
	}
	if g.walkable(1, sq(6, 5)) {
		t.Fatal("destination square (6,5) should be claimed")
	}
	// First half: (5,5) is claimed now, but a path entering it as its
	// second step arrives after the leader has vacated it.
	g.put(1, sq(3, 5))
	g.put(2, sq(5, 5))
	g.gnomes[2].px += 4
	g.gnomes[2].dir = DirRight
	for _, x := range []int{3, 4, 6, 7} {
		g.cells[sq(x, 4)] = CellWall
		g.cells[sq(x, 6)] = CellWall
	}
	g.cells[sq(5, 4)] = CellRock // (5,5) is the goal square
	g.cells[sq(5, 6)] = CellWall
	g.countBreakNear()
	var risk [Squares]int
	if d, ok := g.botSearch(1, sq(3, 5), &risk, 1, false); !ok || d != DirRight {
		t.Fatalf("goal search chose %d ok=%v, want DirRight through the trailing square", d, ok)
	}
}

// Rules spec 2.9: a booted bot kicks a charge toward a rival when the
// kicked blast lights the rival and not itself, instead of only escaping.
func TestBotKicksChargeAtRival(t *testing.T) {
	g := blank()
	g.put(0, sq(1, 1))
	g.put(1, sq(5, 5))
	g.put(2, sq(9, 5))
	g.put(3, sq(11, 9))
	g.gnomes[1].boots = true
	g.addCharge(2, sq(6, 5), 30, 2) // kicked right, rests (11,5), blast lights (9,5)
	var risk [Squares]int
	g.riskMap(&risk, -1, 0)
	if d := g.botThink(1, &risk, &g.rngBots); d != DirRight {
		t.Fatalf("booted bot chose %d, want DirRight (kick at the rival)", d)
	}
}

// Rules spec 2.9: a kick whose blast still lights the kicker is not taken;
// the bot escapes instead.
func TestBotDoesNotKickSuicidally(t *testing.T) {
	g := blank()
	g.put(0, sq(1, 1))
	g.put(1, sq(5, 5))
	g.put(2, sq(7, 6))
	g.put(3, sq(11, 9))
	g.gnomes[1].boots = true
	g.cells[sq(8, 5)] = CellWall // kicked charge rests (7,5), blast lights (7,6) and (5,5)
	g.countBreakNear()
	g.addCharge(2, sq(6, 5), 30, 2)
	var risk [Squares]int
	g.riskMap(&risk, -1, 0)
	if d := g.botThink(1, &risk, &g.rngBots); d == DirRight {
		t.Fatal("bot kicked a charge whose blast still lights its own square")
	}
}

// Rules spec 2.9: boxed in a corridor with no safe square reachable, a
// booted bot kicks the charge away instead of taking the least-bad step.
func TestBotKicksChargeAwayWhenBoxed(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(1, 1))
	g.put(1, sq(5, 5))
	g.gnomes[1].boots = true
	for x := 3; x <= 8; x++ {
		g.cells[sq(x, 4)] = CellWall
		g.cells[sq(x, 6)] = CellWall
	}
	g.cells[sq(2, 5)] = CellWall
	g.cells[sq(9, 5)] = CellWall
	g.countBreakNear()
	g.addCharge(2, sq(6, 5), 8, 2) // kicked right, rests (8,5), blast misses (5,5)
	var risk [Squares]int
	g.riskMap(&risk, -1, 0)
	if d := g.botThink(1, &risk, &g.rngBots); d != DirRight {
		t.Fatalf("boxed booted bot chose %d, want DirRight (kick away)", d)
	}
}

// Rules spec 2.9: cave-in squares filling within the horizon are priced
// at their actual fill tick from the cave schedule, before they tremble,
// so a bot does not camp on one. The schedule holds the spawns back to
// the end of the outer ring, so a spawn square is priced at its held
// fill tick, not at the tick its spiral place would suggest.
func TestDangerMapPricesCaveSquareBeforeTremble(t *testing.T) {
	g := blank()
	g.park()
	g.tick = CaveInStart - 4
	var danger [Squares]int
	g.dangerMap(&danger, -1, 0)
	first := CaveSquare(0)
	want := CaveInStart + CaveInWarn - g.tick // the first square fills then
	if danger[first] != want {
		t.Fatalf("danger at first cave square %d is %d, want %d (fills before it trembles)", first, danger[first], want)
	}
	// The spawn (1,1) is held back: just before its held fill enters the
	// horizon it is still unpriced, and once inside it is priced at the
	// held tick, far later than the first fill.
	spawn := sq(1, 1)
	n := -1
	for k := 0; k < CaveSquares; k++ {
		if CaveSquare(k) == spawn {
			n = k
		}
	}
	if n < 0 {
		t.Fatal("spawn square never fills")
	}
	fill := CaveTrembleTick(n) + CaveInWarn
	g.tick = fill - caveHorizon
	g.dangerMap(&danger, -1, 0)
	if danger[spawn] != caveHorizon {
		t.Fatalf("danger at held spawn (1,1) is %d, want %d (its held fill tick)", danger[spawn], caveHorizon)
	}
	if fill <= CaveInStart+CaveInWarn {
		t.Fatalf("spawn fill tick %d is not held back past the first fill", fill)
	}
}

// Rules spec 2.9: a front already in flight is priced at arrival — its
// next square in 1 tick, the one after in 2 — and it chains a resting
// charge it reaches, whose arms then run from that tick.
func TestDangerMapPricesPendingFront(t *testing.T) {
	g := blank()
	g.park()
	g.fronts[0] = Front{live: true, s: sq(3, 5), dir: DirRight, left: 4, owner: 2}
	g.frontsHi = 1
	g.addCharge(2, sq(5, 5), 50, 2) // front reaches it in 2; it bursts then
	var danger [Squares]int
	g.dangerMap(&danger, -1, 0)
	if danger[sq(4, 5)] != 1 {
		t.Fatalf("pending front priced %d, want 1", danger[sq(4, 5)])
	}
	if danger[sq(5, 5)] != 2 {
		t.Fatalf("chained charge square burns in %d, want 2", danger[sq(5, 5)])
	}
	// Its arm down reaches (5,7) two ticks after it bursts; the front
	// itself runs on through floor, so (7,5) is priced by both and the
	// earliest arrival wins.
	if danger[sq(5, 7)] != 4 {
		t.Fatalf("chained arm square burns in %d, want 4", danger[sq(5, 7)])
	}
	if danger[sq(7, 5)] != 4 {
		t.Fatalf("front square (7,5) burns in %d, want 4", danger[sq(7, 5)])
	}
}
