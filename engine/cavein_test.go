package engine

import "testing"

// Rules spec 2.5 phase 8.
func TestPhase8OrderIsSpiralOfInteriorWithoutPillars(t *testing.T) {
	o := caveOrder()
	if CaveSquares != 72 {
		t.Fatalf("CaveSquares = %d, want 72 (79 interior squares less the 7 centre squares)", CaveSquares)
	}
	var seen [Squares]bool
	for n, s := range o {
		x, y := s%W, s/W
		if isBorder(x, y) || isPillar(x, y) || isCentre(x, y) {
			t.Fatalf("order[%d] = (%d,%d) is not a filling square", n, x, y)
		}
		if seen[s] {
			t.Fatalf("order[%d] = (%d,%d) repeats", n, x, y)
		}
		seen[s] = true
	}
	// The spiral starts at (2,1): the spawn squares are held back to the end
	// of the outer ring (indices 32..35), so no home square fills first.
	if o[0] != sq(2, 1) || o[1] != sq(3, 1) {
		t.Fatalf("spiral start wrong: %v", o[:12])
	}
	sp := spawns()
	for i := 0; i < 32; i++ {
		for k := 0; k < Gnomes; k++ {
			if o[i] == sp[k] {
				t.Fatalf("spawn (%d,%d) fills at index %d, want held back to 32..35", sp[k]%W, sp[k]/W, i)
			}
		}
	}
	for i := 32; i < 36; i++ {
		found := false
		for k := 0; k < Gnomes; k++ {
			if o[i] == sp[k] {
				found = true
			}
		}
		if !found {
			t.Fatalf("order[%d] = (%d,%d), want a spawn square", i, o[i]%W, o[i]/W)
		}
	}
	// Every square, centre included, fills before the run ends, and the
	// first spawn fill is far later than the old tick 2020.
	if last := CaveTrembleTick(CaveSquares-1) + CaveInWarn; last >= RunTicks {
		t.Fatalf("last square fills at %d, want before %d", last, RunTicks)
	}
	if firstSpawn := CaveTrembleTick(32) + CaveInWarn; firstSpawn <= 2100 {
		t.Fatalf("first spawn fills at %d, want well after 2100", firstSpawn)
	}
}

func TestPhase8FillTiming(t *testing.T) {
	g := blank()
	g.park()
	o := caveOrder()
	g.tick = CaveInStart + CaveInWarn - 1
	g.phaseCaveIn()
	if g.cells[o[0]] == CellFilled {
		t.Fatal("filled before the warning ended")
	}
	g.tick = CaveInStart + CaveInWarn
	g.phaseCaveIn()
	if g.cells[o[0]] != CellFilled || g.caveIdx != 1 {
		t.Fatal("first square did not fill")
	}
	g.tick = CaveInStart + CaveInWarn + CaveInEvery
	g.phaseCaveIn()
	if g.cells[o[1]] != CellFilled || g.caveIdx != 2 {
		t.Fatal("second square did not fill on time")
	}
}

// Rules spec 2.5 phase 8 (v4): a fill knocks one flame and scrambles the
// gnome to open floor; it never puts a gnome with flames left straight out.
func TestPhase8FilledSquareKnocksAndScrambles(t *testing.T) {
	g := blank()
	g.park()
	c := g.addCharge(0, sq(5, 5), 30, 2)
	g.put(2, sq(5, 5))
	g.fill(sq(5, 5))
	gn := g.gnomes[2]
	if gn.out {
		t.Fatal("a full-lantern gnome must not be put out by one fill")
	}
	if gn.flames != StartFlames-1 || gn.dizzy != DizzyTicks {
		t.Fatalf("fill should knock one flame and make dizzy: %+v", gn)
	}
	if gn.square() == sq(5, 5) || g.cells[gn.square()] != CellFloor || !atCentre(gn.px, gn.py) {
		t.Fatalf("gnome should scramble to a floor centre, got square %d", gn.square())
	}
	if g.charges[c].live {
		t.Fatal("charge on a filled square must be removed")
	}
	if g.flame[sq(5, 5)] != 0 {
		t.Fatal("removed charge must not burst")
	}
	// The last flame is still the last flame.
	g = blank()
	g.park()
	g.gnomes[2].flames = 1
	g.put(2, sq(5, 5))
	g.fill(sq(5, 5))
	if !g.gnomes[2].out {
		t.Fatal("a fill on the last flame must put the gnome out")
	}
	// A dizzy gnome loses no second flame to the ceiling, but still moves.
	g = blank()
	g.park()
	g.gnomes[2].dizzy = 10
	g.put(2, sq(5, 5))
	g.fill(sq(5, 5))
	if g.gnomes[2].out || g.gnomes[2].flames != StartFlames || g.gnomes[2].square() == sq(5, 5) {
		t.Fatalf("dizzy gnome on a fill: %+v", g.gnomes[2])
	}
}

func TestPhase8FillAheadSnapsGnomeBack(t *testing.T) {
	g := blank()
	g.park()
	g.phaseMove(only(0, sym(DirRight, false)))
	g.fill(sq(2, 1))
	gn := g.gnomes[0]
	if gn.out || gn.px != Sub || gn.dir != DirNone {
		t.Fatalf("gnome stepping toward a filled square should snap back: %+v", gn)
	}
}

func TestPhase8BurstStopsAtFilled(t *testing.T) {
	g := blank()
	g.park()
	g.fill(sq(4, 1))
	g.addCharge(0, sq(3, 1), 1, 3)
	for k := 0; k < MaxReach+2; k++ {
		g.phaseBurst()
	}
	if g.flame[sq(4, 1)] != 0 || g.flame[sq(5, 1)] != 0 {
		t.Fatal("a filled square must stop the burst unlit")
	}
}

func TestCaveSquareMatchesOrder(t *testing.T) {
	order := caveOrder()
	for n := 0; n < CaveSquares; n++ {
		if CaveSquare(n) != order[n] {
			t.Fatalf("CaveSquare(%d) = %d, want %d", n, CaveSquare(n), order[n])
		}
	}
	if CaveSquare(-1) != -1 || CaveSquare(CaveSquares) != -1 {
		t.Fatal("out-of-range cave step must give -1")
	}
}
