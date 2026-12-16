package engine

import "testing"

// Rules spec 2.3: breakable and barrel counts vary by seed inside their
// bounds (never exactly the same mine twice over), kit drops respect the
// caps a gnome can hold (+4 charges, +4 reach), spawn squares are clear,
// and walls and pillars are where they belong.
func TestBoardCountsForManySeeds(t *testing.T) {
	breakableCounts := map[int]bool{}
	barrelCounts := map[int]bool{}
	for seed := uint32(0); seed < 2000; seed++ {
		g := New(seed)
		var kinds [8]int
		var kit [4]int
		for s := 0; s < Squares; s++ {
			x, y := s%W, s/W
			k := g.cells[s]
			kinds[k]++
			if isBorder(x, y) != (k == CellWall) {
				t.Fatalf("seed %d: square (%d,%d) wall mismatch", seed, x, y)
			}
			if isPillar(x, y) != (k == CellPillar) {
				t.Fatalf("seed %d: square (%d,%d) pillar mismatch", seed, x, y)
			}
			if isSpawnSafe(s) && k != CellFloor {
				t.Fatalf("seed %d: spawn-safe square (%d,%d) is not floor", seed, x, y)
			}
			if g.kit[s] != KitNone && k != CellBarrel {
				t.Fatalf("seed %d: kit outside a barrel at (%d,%d)", seed, x, y)
			}
			kit[g.kit[s]]++
		}
		if b := kinds[CellRock] + kinds[CellOre] + kinds[CellBarrel]; b < BreakableMin || b > BreakableMax {
			t.Fatalf("seed %d: %d breakables, want %d..%d", seed, b, BreakableMin, BreakableMax)
		}
		if kit[KitSatchelKind] < KitSatchelMin || kit[KitSatchelKind] > KitSatchelMax ||
			kit[KitHornKind] < KitHornMin || kit[KitHornKind] > KitHornMax ||
			kit[KitBootsKind] < KitBootsMin || kit[KitBootsKind] > KitBootsMax {
			t.Fatalf("seed %d: kit %v outside its bounds", seed, kit)
		}
		if kit[KitSatchelKind] > MaxCharges-StartCharges || kit[KitHornKind] > MaxReach-StartReach {
			t.Fatalf("seed %d: kit drops %v exceed what one gnome can hold", seed, kit)
		}
		if barrels := kit[KitSatchelKind] + kit[KitHornKind] + kit[KitBootsKind]; kinds[CellBarrel] != barrels {
			t.Fatalf("seed %d: %d barrels for %d kit", seed, kinds[CellBarrel], barrels)
		}
		breakableCounts[kinds[CellRock]+kinds[CellOre]+kinds[CellBarrel]] = true
		barrelCounts[kinds[CellBarrel]] = true
		if kinds[CellPillar] != 20 {
			t.Fatalf("seed %d: %d pillars, want 20", seed, kinds[CellPillar])
		}
	}
	if len(breakableCounts) < 5 || len(barrelCounts) < 3 {
		t.Fatalf("counts barely vary by seed: breakables %v barrels %v", breakableCounts, barrelCounts)
	}
}

func TestBoardEligibleSquaresAre67(t *testing.T) {
	n := 0
	for s := 0; s < Squares; s++ {
		x, y := s%W, s/W
		if !isBorder(x, y) && !isPillar(x, y) && !isSpawnSafe(s) {
			n++
		}
	}
	if n != 67 {
		t.Fatalf("eligible squares = %d, want 67 (rules spec 2.3)", n)
	}
}

func TestBoardOreIsAboutOneInFive(t *testing.T) {
	rock, ore := 0, 0
	for seed := uint32(0); seed < 2000; seed++ {
		g := New(seed)
		for s := 0; s < Squares; s++ {
			switch g.cells[s] {
			case CellRock:
				rock++
			case CellOre:
				ore++
			}
		}
	}
	pct := ore * 100 / (rock + ore)
	if pct < 17 || pct > 23 {
		t.Fatalf("ore is %d%% of soft rock, want about 20%%", pct)
	}
}

func TestBoardSameSeedSameMine(t *testing.T) {
	a, b := New(99), New(99)
	if a.cells != b.cells || a.kit != b.kit || a.Hash() != b.Hash() {
		t.Fatal("two mines from one seed differ")
	}
	if New(100).cells == a.cells {
		t.Fatal("seeds 99 and 100 gave the same mine")
	}
}

func TestBoardSquareGeometry(t *testing.T) {
	// Moving right from (1,1): one sub-step short of halfway is still (1,1);
	// at exactly halfway the nearest square flips to the square being
	// entered — the same rule placement and damage use (spec 2.5 phases 2, 7).
	px, py := 1*Sub+Sub/2, 1*Sub
	if s := squareAt(px-1, py, DirRight); s != sq(1, 1) {
		t.Fatalf("short of halfway right: square %d, want %d", s, sq(1, 1))
	}
	if s := squareAt(px, py, DirRight); s != sq(2, 1) {
		t.Fatalf("halfway right: square %d, want %d", s, sq(2, 1))
	}
	// Moving left from (2,1) to (1,1), halfway: already (1,1).
	if s := squareAt(px, py, DirLeft); s != sq(1, 1) {
		t.Fatalf("halfway left: square %d, want %d", s, sq(1, 1))
	}
	if s := squareAt(px+1, py, DirLeft); s != sq(2, 1) {
		t.Fatalf("short of halfway left: square %d, want %d", s, sq(2, 1))
	}
	from, to, off := ends(1*Sub, 3*Sub-4, DirUp)
	if from != sq(1, 3) || to != sq(1, 2) || off != 4 {
		t.Fatalf("ends up = %d %d %d", from, to, off)
	}
}
