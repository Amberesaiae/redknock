package engine

import "testing"

// Rules spec 2.5 phase 7.
func TestPhase7KnockMakesDizzyAndCredits(t *testing.T) {
	g := blank()
	g.park()
	g.light(sq(11, 1), 0)
	g.phaseDamage()
	b := g.gnomes[1]
	if b.flames != StartFlames-1 || b.dizzy != DizzyTicks || b.out {
		t.Fatalf("bot after knock: %+v", b)
	}
	if g.score != PtsKnock {
		t.Fatalf("score = %d, want %d", g.score, PtsKnock)
	}
	// Dizzy: no second knock while the flame is still lit.
	g.phaseDamage()
	if g.gnomes[1].flames != StartFlames-1 || g.gnomes[1].dizzy != DizzyTicks-1 {
		t.Fatalf("a dizzy gnome was knocked again: %+v", g.gnomes[1])
	}
}

func TestPhase7SelfKnockScoresNothing(t *testing.T) {
	g := blank()
	g.park()
	g.light(sq(1, 1), 0)
	g.phaseDamage()
	if g.gnomes[0].flames != StartFlames-1 || g.score != 0 {
		t.Fatalf("self knock: %+v score %d", g.gnomes[0], g.score)
	}
}

func TestPhase7LastFlameIsOut(t *testing.T) {
	g := blank()
	g.park()
	g.gnomes[2].flames = 1
	g.light(sq(1, 9), 3)
	g.phaseDamage()
	if !g.gnomes[2].out {
		t.Fatal("a gnome at 0 flames must be out")
	}
}

// Rules spec 2.5 phase 9.
func TestPhase9PickupsAndCaps(t *testing.T) {
	g := blank()
	g.park()
	g.kit[sq(1, 1)] = KitSatchelKind
	g.phasePickup()
	if g.gnomes[0].charges != StartCharges+1 || g.kit[sq(1, 1)] != KitNone {
		t.Fatalf("satchel: %+v", g.gnomes[0])
	}
	// Kit a gnome cannot use is left on the floor, never eaten (v4).
	g.gnomes[0].reach = MaxReach
	g.kit[sq(1, 1)] = KitHornKind
	g.phasePickup()
	if g.gnomes[0].reach != MaxReach || g.kit[sq(1, 1)] != KitHornKind {
		t.Fatal("a full gnome ate the horn instead of leaving it")
	}
	g.gnomes[0].charges = MaxCharges
	g.kit[sq(1, 1)] = KitSatchelKind
	g.phasePickup()
	if g.kit[sq(1, 1)] != KitSatchelKind {
		t.Fatal("a full gnome ate the satchel instead of leaving it")
	}
	g.kit[sq(1, 1)] = KitBootsKind
	g.phasePickup()
	if !g.gnomes[0].boots || g.kit[sq(1, 1)] != KitNone {
		t.Fatal("boots not taken")
	}
	g.kit[sq(1, 1)] = KitBootsKind
	g.phasePickup()
	if g.kit[sq(1, 1)] != KitBootsKind {
		t.Fatal("a booted gnome ate the second pair instead of leaving it")
	}
}

func TestPhase9NoPickupMidStep(t *testing.T) {
	g := blank()
	g.park()
	g.kit[sq(2, 1)] = KitHornKind
	g.phaseMove(only(0, sym(DirRight, false)))
	g.phaseMove(only(0, sym(DirRight, false)))
	g.phaseMove(only(0, sym(DirRight, false)))
	g.phaseMove(only(0, sym(DirRight, false)))
	g.phasePickup()
	if g.kit[sq(2, 1)] == KitNone {
		t.Fatal("kit taken before reaching the centre")
	}
}

// Rules spec 2.5 phase 10 and 2.10.
func TestPhase10EndByTime(t *testing.T) {
	g := blank()
	g.park()
	g.tick = RunTicks - 1
	g.phaseEnd()
	if g.ended != EndTime || g.score != PtsSurvive+PtsFlame*StartFlames {
		t.Fatalf("end %d score %d", g.ended, g.score)
	}
}

func TestPhase10LastStand(t *testing.T) {
	g := blank()
	g.park()
	g.tick = 999
	for i := 1; i < Gnomes; i++ {
		g.putOut(i)
	}
	g.phaseEnd()
	// The time part is capped: 2*(RunTicks-1000) is far over the cap.
	want := PtsLastStand + PtsLastStandTimeCap + PtsFlame*StartFlames
	if g.ended != EndLastStand || g.score != want {
		t.Fatalf("end %d score %d, want %d", g.ended, g.score, want)
	}
}

// Rules spec 2.10: a simultaneous final knock is a shared last stand paid
// the flat bonus, not a plain loss; the player out with bots still in is a
// plain loss.
func TestPhase10SimultaneousFinalKnock(t *testing.T) {
	g := blank()
	g.park()
	for i := 0; i < Gnomes; i++ {
		g.putOut(i)
	}
	g.phaseEnd()
	if g.ended != EndLastStand || g.score != PtsLastStand {
		t.Fatalf("end %d score %d, want last stand %d", g.ended, g.score, PtsLastStand)
	}
	g = blank()
	g.park()
	g.putOut(0)
	g.phaseEnd()
	if g.ended != EndOut || g.score != 0 {
		t.Fatalf("end %d score %d, want plain out", g.ended, g.score)
	}
}

// Rules spec 2.10: hiding to the end cannot approach an active run: the
// whole survive-plus-flames bonus is under two knocks.
func TestHidingBonusIsCappedLow(t *testing.T) {
	if got := PtsSurvive + PtsFlame*StartFlames; got >= 2*PtsKnock {
		t.Fatalf("hiding bonus %d, want under %d", got, 2*PtsKnock)
	}
	if got := PtsLastStand + PtsLastStandTimeCap + PtsFlame*StartFlames; got >= 3*PtsKnock {
		t.Fatalf("last-stand bonus %d, want under %d", got, 3*PtsKnock)
	}
}

func TestStepAfterEndDoesNothing(t *testing.T) {
	g := blank()
	g.park()
	g.putOut(0)
	g.Step(0)
	h := g.Hash()
	g.Step(sym(DirRight, true))
	if g.Hash() != h {
		t.Fatal("Step changed a finished game")
	}
}

// Rules spec 2.5 phase 7 (v4): damage uses the same nearest square as
// placement. One sub-step short of halfway the gnome counts as standing on
// the square it is leaving; at halfway it counts as standing on the square
// it is entering — for both rules, at the same offset.
func TestPhase7DamageSquareMatchesPlacementSquare(t *testing.T) {
	for _, off := range []int{Speed, Sub/2 - 1, Sub / 2, Sub/2 + 1, Sub - Speed} {
		g := blank()
		g.park()
		g.gnomes[0].px = Sub + off // stepping right from (1,1) to (2,1)
		g.gnomes[0].dir = DirRight
		want := sq(1, 1)
		if off >= Sub/2 {
			want = sq(2, 1)
		}
		if got := g.gnomes[0].placeSquare(); got != want {
			t.Errorf("off %d: placement square %d, want %d", off, got, want)
		}
		g.light(want, 1)
		g.phaseDamage()
		if g.gnomes[0].flames != StartFlames-1 {
			t.Errorf("off %d: flame on the placement square %d did not knock", off, want)
		}
		// And the other square's flame does not knock at this offset.
		g = blank()
		g.park()
		g.gnomes[0].px = Sub + off
		g.gnomes[0].dir = DirRight
		other := sq(2, 1)
		if want == sq(2, 1) {
			other = sq(1, 1)
		}
		g.light(other, 1)
		g.phaseDamage()
		if g.gnomes[0].flames != StartFlames {
			t.Errorf("off %d: flame on square %d knocked a gnome standing on %d", off, other, want)
		}
	}
}

// Rules spec 2.5 phase 3 (v4): knocked silly is DizzySpeed pace and no
// placing, not full-speed invulnerability.
func TestDizzyIsHalfPaceAndCannotPlace(t *testing.T) {
	g := blank()
	g.park()
	g.gnomes[0].dizzy = DizzyTicks
	g.phasePlace(only(0, sym(DirNone, true)))
	if g.liveCharges(0) != 0 {
		t.Fatal("a dizzy gnome placed a charge")
	}
	for k := 0; k < ticksPerSquare; k++ {
		g.phaseMove(only(0, sym(DirRight, false)))
	}
	gn := g.gnomes[0]
	if gn.px != Sub+DizzySpeed*ticksPerSquare || gn.dir != DirRight {
		t.Fatalf("dizzy gnome after %d ticks: %+v, want %d sub-steps into the step", ticksPerSquare, gn, DizzySpeed*ticksPerSquare)
	}
	for k := ticksPerSquare; k < Sub/DizzySpeed; k++ {
		g.phaseMove(only(0, sym(DirRight, false)))
	}
	if gn := g.gnomes[0]; gn.px != 2*Sub || gn.dir != DirNone {
		t.Fatalf("dizzy gnome should arrive after %d ticks: %+v", Sub/DizzySpeed, gn)
	}
}
