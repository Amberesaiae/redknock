package engine

import "testing"

// burstNow runs the burst phase until every front has run its reach: a
// burst lights its own square first, then one square a tick outward.
func burstNow(g *Game) {
	for k := 0; k < MaxReach+2; k++ {
		g.phaseBurst()
	}
}

// Rules spec 2.5 phase 6: a burst lights its square and a cross out to its
// reach; walls and pillars stop it unlit; rock stops it lit.
func TestPhase6BurstShape(t *testing.T) {
	g := blank()
	g.park()
	g.cells[sq(5, 3)] = CellRock
	g.countBreakNear()
	g.addCharge(0, sq(3, 3), 1, 2)
	burstNow(g)
	lit := []int{sq(3, 3), sq(3, 1), sq(3, 2), sq(4, 3), sq(5, 3), sq(2, 3), sq(1, 3), sq(3, 4), sq(3, 5)}
	for _, s := range lit {
		if g.flame[s] != FlameTicks || g.flameOwner[s] != 0 {
			t.Errorf("square (%d,%d) not lit by gnome 0", s%W, s/W)
		}
	}
	if g.flame[sq(3, 0)] != 0 || g.flame[sq(0, 3)] != 0 {
		t.Error("the wall was lit")
	}
	if g.cells[sq(5, 3)] != CellCracking {
		t.Error("the rock did not start cracking")
	}
	if g.flame[sq(6, 3)] != 0 {
		t.Error("the burst went past the rock")
	}
	if g.score != PtsCrack {
		t.Errorf("score = %d, want %d", g.score, PtsCrack)
	}
}

func TestPhase6PillarStopsUnlit(t *testing.T) {
	// Down from (2,1) is a pillar at (2,2).
	g := blank()
	g.park()
	g.addCharge(0, sq(2, 1), 1, 3)
	burstNow(g)
	if g.flame[sq(2, 2)] != 0 || g.flame[sq(2, 3)] != 0 {
		t.Fatal("a pillar must stop the burst unlit")
	}
}

func TestPhase6OreScores(t *testing.T) {
	g := blank()
	g.park()
	g.cells[sq(4, 1)] = CellOre
	g.countBreakNear()
	g.addCharge(0, sq(3, 1), 1, 2)
	burstNow(g)
	if g.score != PtsCrack+PtsOre {
		t.Fatalf("score = %d, want %d", g.score, PtsCrack+PtsOre)
	}
}

func TestPhase6OnlyPlayerScores(t *testing.T) {
	g := blank()
	g.park()
	g.cells[sq(4, 1)] = CellOre
	g.countBreakNear()
	g.addCharge(2, sq(3, 1), 1, 2)
	burstNow(g)
	if g.score != 0 {
		t.Fatalf("a bot's crack scored %d for the player", g.score)
	}
}

func TestPhase6ChainSetsOffAndCredits(t *testing.T) {
	g := blank()
	g.park()
	a := g.addCharge(0, sq(3, 3), 1, 2)
	b := g.addCharge(1, sq(5, 3), 40, 2)
	burstNow(g)
	if g.charges[a].live || g.charges[b].live {
		t.Fatal("both charges should have burst")
	}
	if g.flame[sq(7, 3)] != FlameTicks || g.flameOwner[sq(7, 3)] != 1 {
		t.Fatal("the chained charge did not burst with its own owner")
	}
	if g.score != PtsChain {
		t.Fatalf("score = %d, want %d for the chain", g.score, PtsChain)
	}
}

func TestPhase6FirstBurstGetsCrackCredit(t *testing.T) {
	g := blank()
	g.park()
	g.cells[sq(4, 3)] = CellRock
	g.countBreakNear()
	// Bot 1's charge was placed first, so it bursts first and cracks the rock.
	g.tick = 5
	g.addCharge(1, sq(5, 3), 1, 2)
	g.tick = 6
	g.addCharge(0, sq(3, 3), 1, 2)
	burstNow(g)
	if g.score != 0 {
		t.Fatalf("score = %d; the rock belongs to the earlier burst", g.score)
	}
}

func TestPhase6ChargeInFlameGoesOff(t *testing.T) {
	g := blank()
	g.park()
	g.light(sq(5, 5), 0)
	c := g.addCharge(2, sq(5, 5), 50, 1)
	burstNow(g)
	if g.charges[c].live {
		t.Fatal("a charge on a lit square must go off")
	}
	if g.score != PtsChain {
		t.Fatalf("score = %d; the player's flame set it off", g.score)
	}
}

func TestPhase6FloorKitBurns(t *testing.T) {
	g := blank()
	g.park()
	g.kit[sq(4, 1)] = KitHornKind
	g.addCharge(0, sq(3, 1), 1, 2)
	burstNow(g)
	if g.kit[sq(4, 1)] != KitNone {
		t.Fatal("floor kit should burn")
	}
}

func TestPhase6BarrelKitSurvivesAndAppears(t *testing.T) {
	g := blank()
	g.park()
	g.cells[sq(4, 1)] = CellBarrel
	g.countBreakNear()
	g.kit[sq(4, 1)] = KitBootsKind
	g.addCharge(0, sq(3, 1), 1, 2)
	burstNow(g)
	for k := 0; k < FlameTicks; k++ {
		if g.cells[sq(4, 1)] != CellCracking {
			t.Fatalf("barrel opened after %d ticks, want %d", k, FlameTicks)
		}
		g.phaseFlames()
	}
	if g.cells[sq(4, 1)] != CellFloor || g.kit[sq(4, 1)] != KitBootsKind {
		t.Fatalf("barrel should be floor with boots: cell %d kit %d", g.cells[sq(4, 1)], g.kit[sq(4, 1)])
	}
}

func TestPhase6FuseCountsDown(t *testing.T) {
	g := blank()
	g.park()
	c := g.addCharge(0, sq(5, 5), FuseTicks, 2)
	for k := 1; k < FuseTicks; k++ {
		g.phaseBurst()
		if !g.charges[c].live {
			t.Fatalf("burst after %d ticks, want %d", k, FuseTicks)
		}
	}
	g.phaseBurst()
	if g.charges[c].live {
		t.Fatal("charge did not burst at the end of its fuse")
	}
}

// Rules spec 2.10: chaining your own charge pays nothing, by either path,
// so it cannot be farmed. A rival's charge still pays (tests above).
func TestPhase6OwnChainPaysNothing(t *testing.T) {
	g := blank()
	g.park()
	g.addCharge(0, sq(3, 3), 1, 2)
	g.addCharge(0, sq(5, 3), 40, 2)
	burstNow(g)
	if g.score != 0 {
		t.Fatalf("score = %d, want 0 for chaining your own charge", g.score)
	}
	g = blank()
	g.park()
	g.light(sq(5, 5), 0)
	g.addCharge(0, sq(5, 5), 50, 1)
	burstNow(g)
	if g.score != 0 {
		t.Fatalf("score = %d, want 0 for your flame setting off your charge", g.score)
	}
}

// Rules spec 2.5 phase 6 (v4): the knock runs one square per tick outward.
// A square at distance k is dark until tick k after the burst.
func TestPhase6FrontRunsOneSquarePerTick(t *testing.T) {
	g := blank()
	g.park()
	g.addCharge(0, sq(3, 3), 1, 3)
	g.phaseBurst() // burst tick: centre only
	if g.flame[sq(3, 3)] == 0 {
		t.Fatal("burst square not lit on the burst tick")
	}
	for _, s := range []int{sq(4, 3), sq(5, 3), sq(6, 3)} {
		if g.flame[s] != 0 {
			t.Fatalf("square (%d,%d) lit instantly, want one square a tick", s%W, s/W)
		}
	}
	g.phaseBurst() // +1 tick: distance 1
	if g.flame[sq(4, 3)] == 0 || g.flame[sq(5, 3)] != 0 {
		t.Fatal("front should be exactly one square out after one tick")
	}
	g.phaseBurst() // +2 ticks: distance 2
	if g.flame[sq(5, 3)] == 0 || g.flame[sq(6, 3)] != 0 {
		t.Fatal("front should be exactly two squares out after two ticks")
	}
	g.phaseBurst() // +3 ticks: distance 3, reach spent
	if g.flame[sq(6, 3)] == 0 {
		t.Fatal("front never reached its reach")
	}
	g.phaseBurst()
	if g.flame[sq(7, 3)] != 0 {
		t.Fatal("front ran past its reach")
	}
}

// Rules spec 2.5 phase 6 (v4): a later burst refreshes a burning square but
// never steals its owner, so knock credit stays with the first knock.
func TestPhase6FirstOwnerKeepsKnockCredit(t *testing.T) {
	g := blank()
	g.park()
	g.light(sq(3, 3), 1) // bot 1 lit it first
	g.addCharge(0, sq(3, 3), 1, 2)
	g.phaseBurst() // player's burst on the same square
	if g.flameOwner[sq(3, 3)] != 1 {
		t.Fatalf("flame owner = %d, want first owner 1", g.flameOwner[sq(3, 3)])
	}
	g.put(2, sq(3, 3))
	g.phaseDamage()
	if g.score != 0 {
		t.Fatalf("score = %d; the knock belongs to bot 1, not the player", g.score)
	}
	if g.gnomes[2].flames != StartFlames-1 {
		t.Fatal("gnome in the flame was not knocked")
	}
}

// Rules spec 2.5 phase 6 (v4): charges bursting on one tick go in
// (placed, id) order — id breaks a placed tie, not owner. Bot 1's charge
// has the smaller id, so it cracks the contested rock even though the
// player's charge is due the same tick.
func TestPhase6BurstOrderPlacedThenID(t *testing.T) {
	g := blank()
	g.park()
	g.cells[sq(4, 3)] = CellRock
	g.countBreakNear()
	g.tick = 5
	g.addCharge(1, sq(5, 3), 1, 2) // id 0, placed 5
	g.addCharge(0, sq(3, 3), 1, 2) // id 1, placed 5
	burstNow(g)
	if g.score != 0 {
		t.Fatalf("score = %d; the smaller id bursts first and cracks the rock", g.score)
	}
}

// Rules spec 2.5 phases 5-7 (v4): a lit square damages for exactly
// FlameTicks ticks. Flames age before bursts, so the burst tick counts.
func TestFlameDamagesExactlyFlameTicks(t *testing.T) {
	g := blank()
	g.park()
	g.addCharge(0, sq(3, 3), 1, 1)
	lit := 0
	for tick := 0; tick < FlameTicks+3; tick++ {
		g.phaseFlames() // phase 5
		g.phaseBurst()  // phase 6
		if g.flame[sq(3, 3)] > 0 {
			lit++
		}
	}
	if lit != FlameTicks {
		t.Fatalf("burst square lit for %d damage phases, want %d", lit, FlameTicks)
	}
}
