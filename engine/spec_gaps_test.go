package engine

import (
	"strings"
	"testing"
)

// Tests for rules that had no test of their own when the coverage table in
// testing 7.10 was drawn up (16 Dec). Each names the rules spec section it
// proves. None of them changes a rule or a number.

// Rules spec 2.5 phase 1 and 2.11: any input outside 0..9 is "no input".
func TestPhase1OutOfRangeInputIsNoInput(t *testing.T) {
	for _, bad := range []int{-1, 10, 15, 255, 1 << 20, -1 << 20} {
		a, b := New(77), New(77)
		for k := 0; k < 120; k++ {
			a.Step(bad)
			b.Step(0)
			if a.Hash() != b.Hash() {
				t.Fatalf("input %d differs from no input at tick %d", bad, k)
			}
		}
	}
	// The check is not vacuous: a real move does change the state.
	a, b := New(77), New(77)
	a.Step(sym(DirDown, false))
	b.Step(0)
	if a.Hash() == b.Hash() {
		t.Fatal("a move should change the hash")
	}
}

// Rules spec 2.5 phase 2: no second charge on a square that already holds one.
func TestPhase2NoSecondChargeOnOneSquare(t *testing.T) {
	g := blank()
	g.park()
	g.gnomes[0].charges = 3
	g.phasePlace(only(0, sym(DirNone, true)))
	g.phasePlace(only(0, sym(DirNone, true)))
	if n := g.liveCharges(0); n != 1 {
		t.Fatalf("placed %d charges on one square, want 1", n)
	}
	// A rival's charge on the square blocks it the same way.
	g = blank()
	g.park()
	g.addCharge(1, sq(1, 1), 40, 2)
	g.phasePlace(only(0, sym(DirNone, true)))
	if g.liveCharges(0) != 0 {
		t.Fatal("placed on a square holding a rival's charge")
	}
}

// Rules spec 2.5 phases 2 and 3: a gnome that is out never places or moves.
func TestPhase3OutGnomeNeverMovesOrPlaces(t *testing.T) {
	g := blank()
	g.park()
	g.gnomes[0].out = true
	for k := 0; k < 3*ticksPerSquare; k++ {
		g.phasePlace(only(0, sym(DirRight, true)))
		g.phaseMove(only(0, sym(DirRight, true)))
	}
	if g.gnomes[0].px != Sub || g.gnomes[0].py != Sub || g.liveCharges(0) != 0 {
		t.Fatalf("an out gnome moved or placed: %+v", g.gnomes[0])
	}
}

// Rules spec 2.5 phase 3: "a shoulder-past whose partner is blocked is
// blocked too". The state is built by hand (gnome 2 already stepping into
// gnome 0's square), because valid play blocks the partner earlier; the
// guard is what keeps gnome 0 from stepping into a gnome that stays put.
func TestPhase3ShoulderPastPartnerBlockedIsBlocked(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(3, 3))
	g.put(1, sq(4, 3))
	g.put(2, sq(3, 4))
	g.gnomes[2].py = 4*Sub - Sub/2 // mid-step up into (3,3), not at its end
	g.gnomes[2].dir = DirUp
	var in [Gnomes]int
	in[0], in[1] = sym(DirRight, false), sym(DirLeft, false)
	g.phaseMove(&in)
	if g.gnomes[1].px != 4*Sub || g.gnomes[1].dir != DirNone {
		t.Fatalf("gnome 1's target is claimed twice; it must not start: %+v", g.gnomes[1])
	}
	if g.gnomes[0].px != 3*Sub || g.gnomes[0].dir != DirNone {
		t.Fatalf("gnome 0's partner stayed, so gnome 0 must not step into it: %+v", g.gnomes[0])
	}
}

// Rules spec 2.5 phase 4: a slide stops at a centre when the next square
// holds a gnome or a charge, not only at rock.
func TestPhase4SlideStopsBeforeGnomeOrCharge(t *testing.T) {
	for _, blocker := range []string{"gnome", "charge"} {
		g := blank()
		g.park()
		g.put(0, sq(3, 3))
		c := g.addCharge(0, sq(4, 3), FuseTicks, 2)
		g.charges[c].slide = DirRight
		if blocker == "gnome" {
			g.put(2, sq(7, 3))
		} else {
			g.addCharge(1, sq(7, 3), FuseTicks, 2)
		}
		for k := 0; k < 30; k++ {
			g.phaseSlide()
		}
		ch := g.charges[c]
		if ch.slide != DirNone || ch.square() != sq(6, 3) || !atCentre(ch.x, ch.y) {
			t.Errorf("%s ahead: slide ended at square %d, slide %d; want (6,3) at rest", blocker, ch.square(), ch.slide)
		}
	}
}

// Rules spec 2.5 phase 6: a charge that slides into a lit square goes off
// that tick, long before its fuse.
func TestPhase6ChargeSlidingIntoFlameGoesOff(t *testing.T) {
	g := blank()
	g.park()
	g.put(0, sq(1, 5))
	c := g.addCharge(0, sq(3, 5), FuseTicks, 1)
	g.charges[c].slide = DirRight
	g.light(sq(7, 5), 2)
	g.flame[sq(7, 5)] = 200 // stays lit while the charge slides there
	burst := -1
	for k := 0; k < 30 && burst < 0; k++ {
		g.phaseSlide()
		g.phaseBurst()
		if !g.charges[c].live {
			burst = k
		}
	}
	if burst < 0 {
		t.Fatal("the charge slid into flame and did not go off")
	}
	// It goes off once its nearest square is (7,5): (3,5) to (7,5) is four
	// squares at KickSpeed; its nearest square becomes (7,5) on the first
	// slide past halfway, 3.5 squares out: slide 18, loop index 17.
	if want := (3*Sub+Sub/2+KickSpeed-1)/KickSpeed - 1; burst != want {
		t.Errorf("went off on slide tick %d, want %d", burst, want)
	}
	if g.flame[sq(8, 5)] != 0 {
		// Its fronts light (8,5) next tick, not this one.
		t.Errorf("a front lit a square on the burst tick")
	}
}

// Rules spec 2.2 MaxFronts: with every front slot taken, an arm runs its
// whole reach at once rather than being dropped. It stops and credits the
// way a front does, and chains a charge it reaches.
func TestPhase6FrontOverflowRunsAtOnce(t *testing.T) {
	g := blank()
	g.park()
	for f := 0; f < MaxFronts; f++ {
		g.fronts[f].live = true
	}
	g.frontsHi = MaxFronts
	g.cells[sq(5, 3)] = CellOre
	g.countBreakNear()
	rival := g.addCharge(1, sq(3, 3), 40, 2)
	var queued []int
	enqueue := func(c int) { queued = append(queued, c) }
	score := g.score
	g.startFront(sq(1, 3), DirRight, 6, 0, 0, 99, enqueue)
	for _, s := range []int{sq(2, 3), sq(3, 3), sq(4, 3), sq(5, 3)} {
		if g.flame[s] != FlameTicks || g.flameOwner[s] != 0 {
			t.Errorf("square %d not lit by the overflow arm: flame %d owner %d", s, g.flame[s], g.flameOwner[s])
		}
	}
	if g.flame[sq(6, 3)] != 0 {
		t.Error("the arm ran past the ore it cracked")
	}
	if g.cells[sq(5, 3)] != CellCracking {
		t.Error("the ore was not cracked")
	}
	if got, want := g.score-score, PtsCrack+PtsOre+PtsChain; got != want {
		t.Errorf("player gained %d, want crack + ore + chain = %d", got, want)
	}
	if len(queued) != 1 || queued[0] != rival || g.charges[rival].fuse != 0 {
		t.Errorf("the rival charge on the arm's path was not chained: %v", queued)
	}
	// A wall stops it unlit, and no slot was taken.
	g.startFront(sq(1, 7), DirLeft, 3, 0, 0, 100, enqueue)
	if g.flame[sq(0, 7)] != 0 {
		t.Error("a wall was lit")
	}
	for f := 0; f < MaxFronts; f++ {
		if g.fronts[f].id >= 99 {
			t.Fatal("an overflow arm took a front slot")
		}
	}
}

// Rules spec 2.5 phase 8: a gnome is put out by a fill when no open floor
// is left anywhere to scramble to, even with flames to spare.
func TestPhase8NoOpenFloorLeftPutsOut(t *testing.T) {
	g := blank()
	g.park()
	g.put(2, sq(5, 5))
	for s := 0; s < Squares; s++ {
		if g.cells[s] == CellFloor && s != sq(5, 5) {
			g.cells[s] = CellFilled
		}
	}
	g.fill(sq(5, 5))
	if !g.gnomes[2].out {
		t.Fatalf("no open floor anywhere: the gnome must be put out: %+v", g.gnomes[2])
	}
	// With one open square left, it scrambles there instead.
	g = blank()
	g.park()
	g.put(2, sq(5, 5))
	for s := 0; s < Squares; s++ {
		if g.cells[s] == CellFloor && s != sq(5, 5) && s != sq(1, 9) {
			g.cells[s] = CellFilled
		}
	}
	g.fill(sq(5, 5))
	if g.gnomes[2].out || g.gnomes[2].square() != sq(1, 9) {
		t.Fatalf("one open square left: gnome should scramble to (1,9), got %+v", g.gnomes[2])
	}
}

// Rules spec 2.11 Snapshot: a buffer shorter than SnapshotLen is left
// untouched, never half-written or overrun.
func TestSnapshotShortBufferUntouched(t *testing.T) {
	g := New(5)
	dst := make([]int32, SnapshotLen-1)
	for k := range dst {
		dst[k] = 12345
	}
	g.Snapshot(dst)
	for k, v := range dst {
		if v != 12345 {
			t.Fatalf("short buffer written at %d", k)
		}
	}
	g.Snapshot(nil) // must not panic
}

// Client spec 5.2 snapshot layout: the out and boots bits, and the danger
// block showing a flame front already in flight (1 tick to its next square,
// 2 to the one after) up to and including the rock that stops it.
func TestSnapshotBitsAndFrontDanger(t *testing.T) {
	g := blank()
	g.park()
	g.gnomes[1].out = true
	g.gnomes[2].boots = true
	g.gnomes[3].out, g.gnomes[3].boots = true, true
	g.cells[sq(6, 5)] = CellRock
	g.countBreakNear()
	g.fronts[0] = Front{live: true, s: sq(3, 5), dir: DirRight, left: 5, owner: 0, id: 1}
	g.frontsHi = 1
	dst := make([]int32, SnapshotLen)
	g.Snapshot(dst)
	for i, want := range []int32{0, 1, 2, 3} {
		if got := dst[SnapGnomes+i*SnapGnomeLen+7]; got != want {
			t.Errorf("gnome %d bits = %d, want %d", i, got, want)
		}
	}
	for x, want := range map[int]int32{4: 1, 5: 2, 6: 3, 7: SnapSafe, 8: SnapSafe} {
		if got := dst[SnapDanger+sq(x, 5)]; got != want {
			t.Errorf("danger at (%d,5) = %d, want %d", x, got, want)
		}
	}
	// A front that is not live adds no danger.
	g.fronts[0].live = false
	g.Snapshot(dst)
	if got := dst[SnapDanger+sq(4, 5)]; got != SnapSafe {
		t.Errorf("a dead front still shows danger %d", got)
	}
}

// Rules spec 2.3 and 2.7: the zone is Split(seed, 3) mod 5, 0 to 4, every
// value occurs, and it is not a function of the board stream.
func TestZoneIsSplitThreeModFive(t *testing.T) {
	var seen [5]int
	for seed := uint32(0); seed < 500; seed++ {
		z := Zone(seed)
		if z < 0 || z > 4 || z != int(Split(seed, 3)%5) {
			t.Fatalf("Zone(%d) = %d", seed, z)
		}
		seen[z]++
	}
	for z, n := range seen {
		if n == 0 {
			t.Errorf("zone %d never occurs in 500 seeds", z)
		}
	}
}

// Rules spec 2.3 geometry: neighbour never leaves the board.
func TestNeighbourOffBoard(t *testing.T) {
	for _, tc := range []struct {
		s int
		d uint8
	}{
		{-1, DirNone}, {Squares, DirNone}, {0, DirUp}, {0, DirLeft},
		{Squares - 1, DirDown}, {Squares - 1, DirRight}, {W - 1, DirRight}, {W, DirLeft},
	} {
		if got := neighbour(tc.s, tc.d); got != -1 {
			t.Errorf("neighbour(%d, %d) = %d, want -1", tc.s, tc.d, got)
		}
	}
	if neighbour(sq(5, 5), DirNone) != sq(5, 5) {
		t.Error("no direction should stay on the square")
	}
}

// Rules spec 2.9: a bot recomputes its intent only on its thinking ticks,
// (tick + index) % BotThinkEvery == 0, holds the direction between, and its
// place wish lasts one tick.
func TestBotThinksOnlyOnItsTicksAndPlaceLastsOneTick(t *testing.T) {
	thinks, places := 0, 0
	for _, seed := range []uint32{3, 21, 400} {
		g := New(seed)
		for !g.Done() {
			before := g.botIntent
			tick := g.tick
			var in [Gnomes]int
			g.phaseInputs(g.Autopilot(1), &in)
			for i := 1; i <= Bots; i++ {
				if g.gnomes[i].out {
					if in[i] != 0 {
						t.Fatalf("seed %d tick %d: out bot %d sent %d", seed, tick, i, in[i])
					}
					continue
				}
				if g.botIntent[i] > 4 {
					t.Fatalf("seed %d tick %d: bot %d still holds a place wish", seed, tick, i)
				}
				if (tick+i)%BotThinkEvery != 0 {
					if in[i] != int(before[i]) {
						t.Fatalf("seed %d tick %d: bot %d changed intent off its tick: %d -> %d", seed, tick, i, before[i], in[i])
					}
				} else {
					thinks++
					if in[i] > 4 {
						places++
					}
				}
			}
			// Finish the tick with the same inputs, as Step does.
			g.phasePlace(&in)
			g.phaseMove(&in)
			g.phaseSlide()
			g.phaseFlames()
			g.phaseBurst()
			g.phaseDamage()
			g.phaseCaveIn()
			g.phasePickup()
			g.phaseEnd()
		}
	}
	if thinks == 0 || places == 0 {
		t.Fatalf("bots thought %d times and placed %d times: the check saw nothing", thinks, places)
	}
}

// Rules spec 2.9 rival crews: rivalIsBot is true while the hunted rival is
// another bot and false once only the player is left to hunt.
func TestRivalIsBotFollowsTheTarget(t *testing.T) {
	g := blank()
	g.put(0, sq(1, 1))
	g.put(1, sq(5, 5))
	g.put(2, sq(7, 5))
	g.put(3, sq(11, 9))
	if g.rivalTarget(1) != sq(7, 5) || !g.rivalIsBot(1) {
		t.Fatalf("bot 1 should hunt bot 2 at (7,5); target %d", g.rivalTarget(1))
	}
	g.gnomes[2].out, g.gnomes[3].out = true, true
	if g.rivalTarget(1) != sq(1, 1) || g.rivalIsBot(1) {
		t.Fatalf("with the other bots out, bot 1 hunts the player; target %d", g.rivalTarget(1))
	}
}

// Replay format 3.1 to 3.3: the exact limits are accepted and one past
// them refused; length is checked before symbols; a destination shorter
// than the tape is refused rather than overrun.
func TestTapeDecodeBoundaries(t *testing.T) {
	var dst [RunTicks]int
	if n, err := DecodeTape("a2400", dst[:]); err != nil || n != RunTicks {
		t.Errorf("a2400: %d %v", n, err)
	}
	alt := strings.Repeat("bc", MaxTapeBytes/2)
	if n, err := DecodeTape(alt, dst[:]); err != nil || n != MaxTapeBytes || dst[0] != 1 || dst[RunTicks-1] != 2 {
		t.Errorf("a %d-byte tape: %d %v", MaxTapeBytes, n, err)
	}
	if _, err := DecodeTape(strings.Repeat("z", MaxTapeBytes+1), dst[:]); err != ErrTapeLength {
		t.Errorf("an overlong tape of bad bytes: %v, want the length refusal first", err)
	}
	if n, err := DecodeTape("j", dst[:]); err != nil || n != 1 || dst[0] != 9 {
		t.Errorf("j: %d %v %d", n, err, dst[0])
	}
	if n, err := DecodeTape("a2j", dst[:]); err != nil || n != 3 || dst[2] != 9 {
		t.Errorf("a2j: %d %v", n, err)
	}
	if _, err := DecodeTape("bz", dst[:]); err != ErrTapeSymbol {
		t.Errorf("bad byte after a good run: %v", err)
	}
	if _, err := DecodeTape("b2b", dst[:]); err != ErrTapeCount {
		t.Errorf("repeated symbol after a count: %v", err)
	}
	short := make([]int, 4)
	if n, err := DecodeTape("a4", short); err != nil || n != 4 {
		t.Errorf("a4 into 4: %d %v", n, err)
	}
	if _, err := DecodeTape("a5", short); err != ErrTapeCount {
		t.Errorf("a5 into 4: %v", err)
	}
	if _, err := DecodeTape("a4b", short); err != ErrTapeCount {
		t.Errorf("a4b into 4: %v", err)
	}
	if Error(9).Error() != "redknock: unknown tape error" || Error(9).Code() != 9 {
		t.Errorf("unknown code: %q", Error(9).Error())
	}
}

// Replay format 3.3: Replay reports the same refusal as DecodeTape, before
// any replay, and a tape of exactly RunTicks for a run that lasts that long
// is accepted.
func TestReplayRefusesBeforeReplaying(t *testing.T) {
	for tape, want := range map[string]Error{"": ErrTapeLength, "x": ErrTapeSymbol, "a1": ErrTapeCount} {
		if _, err := Replay(1, tape); err != want {
			t.Errorf("Replay(%q) = %v, want %v", tape, err, want)
		}
	}
	// A seed whose idle run lasts the whole 2,400 ticks would be needed for
	// "a2400" to replay; whatever the seed, the answer is a result or a
	// too-long/too-short refusal, never a decode error.
	if _, err := Replay(9, "a2400"); err != nil && err != ErrTapeTooLong && err != ErrTapeTooShort {
		t.Errorf("Replay(9, a2400) = %v", err)
	}
}

// Rules spec 2.9: botGoalTier, the plain form of the goal test the search
// writes out inline, ranks a square 1 (worth going to), 2 (only in line
// with the rival) or 0, and never ranks a square that will burn.
func TestBotGoalTierRanks(t *testing.T) {
	g := blank()
	var risk [Squares]int
	var line [Squares]bool
	g.cells[sq(5, 3)] = CellRock
	g.countBreakNear()
	g.kit[sq(9, 5)] = KitBootsKind
	line[sq(9, 7)] = true
	cases := []struct {
		name string
		s    int
		goal int
		risk int
		want int
	}{
		{"escape: any safe square", sq(9, 7), 0, 0, 1},
		{"escape: a square that burns", sq(9, 7), 0, 7, 0},
		{"goal: floor kit", sq(9, 5), 1, 0, 1},
		{"goal: beside rock", sq(5, 4), 1, 0, 1},
		{"goal: two squares from rock", sq(7, 3), 1, 0, 0},
		{"goal: in line only", sq(9, 7), 1, 0, 2},
		{"goal: in line but burns", sq(9, 7), 1, 3, 0},
		{"goal: nothing there", sq(9, 9), 1, 0, 0},
	}
	for _, c := range cases {
		risk[c.s] = c.risk
		if got := g.botGoalTier(c.s, &risk, c.goal, &line); got != c.want {
			t.Errorf("%s: tier %d, want %d", c.name, got, c.want)
		}
		risk[c.s] = 0
	}
	// lineOfT marks nothing for no target or a target in rock.
	var out [Squares]bool
	g.lineOfT(-1, 3, &out)
	g.lineOfT(sq(0, 0), 3, &out)
	for s, v := range out {
		if v {
			t.Fatalf("square %d marked for an impossible target", s)
		}
	}
}

// Rules spec 2.2, 2.10, 3.2 and 4.3: every number in the tables, written
// out once more, so a number cannot change without this test (and the spec
// beside it) changing in the same commit. The safe ranges and the facts the
// spec derives from them (first and last fill, the first spawn's tremble,
// 10 ticks a square) are checked too.
func TestConstantsMatchTheSpecTables(t *testing.T) {
	got := []struct {
		name       string
		have, want int
	}{
		{"RulesVersion", RulesVersion, 4},
		{"W", W, 13}, {"H", H, 11}, {"TPS", TPS, 20}, {"RunTicks", RunTicks, 2400},
		{"Sub", Sub, 20}, {"Speed", Speed, 2}, {"KickSpeed", KickSpeed, 4},
		{"FuseTicks", FuseTicks, 60}, {"FlameTicks", FlameTicks, 10},
		{"DizzyTicks", DizzyTicks, 50}, {"DizzySpeed", DizzySpeed, 1},
		{"StartFlames", StartFlames, 3}, {"StartCharges", StartCharges, 1}, {"MaxCharges", MaxCharges, 5},
		{"StartReach", StartReach, 2}, {"MaxReach", MaxReach, 6},
		{"BreakableMin", BreakableMin, 32}, {"BreakableMax", BreakableMax, 40},
		{"MaxFronts", MaxFronts, 128},
		{"KitSatchelMin", KitSatchelMin, 3}, {"KitSatchelMax", KitSatchelMax, 4},
		{"KitHornMin", KitHornMin, 3}, {"KitHornMax", KitHornMax, 4},
		{"KitBootsMin", KitBootsMin, 2}, {"KitBootsMax", KitBootsMax, 3},
		{"OreOneIn", OreOneIn, 5},
		{"CaveInStart", CaveInStart, 1930}, {"CaveInEvery", CaveInEvery, 6}, {"CaveInWarn", CaveInWarn, 40},
		{"Bots", Bots, 3}, {"BotThinkEvery", BotThinkEvery, 4}, {"MaxCharges4", MaxCharges4, 20},
		{"PtsCrack", PtsCrack, 10}, {"PtsOre", PtsOre, 25}, {"PtsKnock", PtsKnock, 500},
		{"PtsChain", PtsChain, 50}, {"PtsSurvive", PtsSurvive, 400}, {"PtsLastStand", PtsLastStand, 300},
		{"PtsLastStandTimeCap", PtsLastStandTimeCap, 600}, {"PtsFlame", PtsFlame, 100},
		{"MaxTapeBytes", MaxTapeBytes, 2400}, {"SnapshotLen", SnapshotLen, 728}, {"SnapSafe", SnapSafe, -1},
		{"CaveSquares", CaveSquares, 72},
		// Derived facts the spec states in words.
		{"ticks a square", Sub / Speed, 10},
		{"ticks a square dizzy", Sub / DizzySpeed, 20},
		{"ticks a square sliding", Sub / KickSpeed, 5},
		{"first fill", CaveTrembleTick(0) + CaveInWarn, 1970},
		{"last fill", CaveTrembleTick(CaveSquares-1) + CaveInWarn, 2396},
		{"first spawn trembles", CaveTrembleTick(32), 2122},
		{"first spawn fills", CaveTrembleTick(32) + CaveInWarn, 2162},
		{"hiding bonus (survive + 3 flames)", PtsSurvive + StartFlames*PtsFlame, 700},
	}
	for _, c := range got {
		if c.have != c.want {
			t.Errorf("%s = %d, spec says %d", c.name, c.have, c.want)
		}
	}
	if DaySalt != "redknock/v1" {
		t.Errorf("DaySalt = %q", DaySalt)
	}
	// Safe ranges (2.2): the ones a later change could break silently.
	if Sub%Speed != 0 || Sub%KickSpeed != 0 || Sub%DizzySpeed != 0 {
		t.Error("Sub must divide by Speed, KickSpeed and DizzySpeed")
	}
	if KickSpeed <= Speed || DizzySpeed >= Speed {
		t.Error("KickSpeed > Speed > DizzySpeed")
	}
	if MaxFronts < 4*MaxCharges4 {
		t.Error("MaxFronts must hold four arms for every charge slot")
	}
	if KitSatchelMax != MaxCharges-StartCharges || KitHornMax != MaxReach-StartReach {
		t.Error("kit drops must stay inside what one gnome can hold")
	}
	if CaveInStart < RunTicks-600 || CaveInStart > RunTicks-200 || CaveTrembleTick(CaveSquares-1)+CaveInWarn >= RunTicks {
		t.Error("the cave-in must start 200 to 600 ticks before the end and finish before it")
	}
	if (W-2)*(H-2)-((W-3)/2)*((H-3)/2) != 79 {
		t.Error("the interior less pillars should be 79 squares")
	}
}

// Rules spec 2.5 phase 8: a sliding charge whose step only touches the
// filled square is put back on its current square's centre and stops; one
// whose current square fills is removed without bursting.
func TestPhase8FillTouchingSlideSnapsChargeBack(t *testing.T) {
	cases := []struct {
		name   string
		moved  int // sub-steps slid from (3,5) toward (4,5)
		fill   int
		want   int // square it should rest on, or -1 if removed
		wantOK bool
	}{
		{"heading into the fill", Sub / 4, sq(4, 5), sq(3, 5), true},
		{"leaving the fill", 3 * Sub / 4, sq(3, 5), sq(4, 5), true},
		{"its own square fills", 3 * Sub / 4, sq(4, 5), -1, false},
	}
	for _, c := range cases {
		g := blank()
		g.park()
		k := g.addCharge(0, sq(3, 5), FuseTicks, 2)
		g.charges[k].slide = DirRight
		g.charges[k].x += c.moved
		g.fill(c.fill)
		ch := g.charges[k]
		if ch.live != c.wantOK {
			t.Errorf("%s: live %v, want %v", c.name, ch.live, c.wantOK)
			continue
		}
		if c.wantOK && (ch.square() != c.want || !atCentre(ch.x, ch.y) || ch.slide != DirNone) {
			t.Errorf("%s: rests on %d at (%d,%d) sliding %d; want square %d, centred, stopped", c.name, ch.square(), ch.x, ch.y, ch.slide, c.want)
		}
		if g.flame[c.fill] != 0 || g.flame[sq(3, 5)] != 0 || g.flame[sq(4, 5)] != 0 {
			t.Errorf("%s: something burst", c.name)
		}
	}
}
