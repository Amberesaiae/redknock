package engine

import "testing"

// randomTape makes a plausible input stream: held directions, some places.
func randomTape(s *uint32, n int) []int {
	in := make([]int, n)
	cur := 0
	for k := range in {
		if intn(s, 6) == 0 {
			cur = intn(s, 5)
		}
		in[k] = cur
		if intn(s, 25) == 0 {
			in[k] = cur + 5
		}
	}
	return in
}

// Rules spec 2.8: the same seed and inputs give the same state, every tick.
func TestDeterminismTwoGamesSameHashEveryTick(t *testing.T) {
	s := seedState(11)
	for trial := 0; trial < 30; trial++ {
		seed := xorshift(&s)
		in := randomTape(&s, RunTicks)
		a, b := New(seed), New(seed)
		for k := 0; k < RunTicks && !a.Done(); k++ {
			a.Step(in[k])
			b.Step(in[k])
			if a.Hash() != b.Hash() {
				t.Fatalf("seed %d: hashes differ at tick %d", seed, k)
			}
		}
	}
}

func TestDeterminismReplayEqualsStepping(t *testing.T) {
	s := seedState(12)
	for trial := 0; trial < 30; trial++ {
		seed := xorshift(&s)
		in := randomTape(&s, RunTicks)
		g := New(seed)
		n := 0
		for n < RunTicks && !g.Done() {
			g.Step(in[n])
			n++
		}
		r, err := Replay(seed, EncodeTape(in[:n]))
		if err != nil {
			t.Fatalf("seed %d: %v", seed, err)
		}
		if r.Hash != g.Hash() || r.Score != g.Score() || r.Ticks != g.Tick() || r.EndReason != g.EndReason() {
			t.Fatalf("seed %d: replay %+v, stepped score %d ticks %d", seed, r, g.Score(), g.Tick())
		}
	}
}

// Bounds: no input symbol 0..255 panics, and no run passes RunTicks.
func TestBoundsAnyInputNeverPanicsOrOverruns(t *testing.T) {
	s := seedState(13)
	for trial := 0; trial < 20; trial++ {
		g := New(xorshift(&s))
		for k := 0; k < RunTicks+50; k++ {
			g.Step(int(xorshift(&s) % 256))
		}
		if g.Tick() > RunTicks || !g.Done() {
			t.Fatalf("tick %d done %v", g.Tick(), g.Done())
		}
	}
}

func TestSnapshotLayout(t *testing.T) {
	if SnapshotLen != 728 || SnapGnomes != 433 || SnapCharges != 465 || SnapDanger != 585 {
		t.Fatalf("layout moved: len %d gnomes %d charges %d danger %d (05-client.md 5.2)", SnapshotLen, SnapGnomes, SnapCharges, SnapDanger)
	}
	g := New(4)
	g.Step(sym(DirRight, true))
	dst := make([]int32, SnapshotLen)
	g.Snapshot(dst)
	if dst[0] != 1 || dst[SnapCells] != CellWall || dst[SnapCharges] != 1 {
		t.Fatalf("header %v cell0 %d charge0 live %d", dst[:4], dst[SnapCells], dst[SnapCharges])
	}
	for s := 0; s < Squares; s++ {
		if g.cells[s] == CellBarrel && dst[SnapKit+s] != 0 {
			t.Fatal("snapshot shows kit inside a barrel")
		}
	}
	// The charge just placed under the player: its square is in danger for
	// exactly the fuse left, and the far corner is safe.
	var danger [Squares]int
	g.dangerMap(&danger, -1, 0)
	for s := 0; s < Squares; s++ {
		want := int32(danger[s])
		if danger[s] >= safeDanger {
			want = SnapSafe
		}
		if dst[SnapDanger+s] != want {
			t.Fatalf("danger at %d: %d, want %d", s, dst[SnapDanger+s], want)
		}
	}
	if dst[SnapDanger+g.gnomes[0].square()] != int32(g.charges[0].fuse) || dst[SnapDanger+Squares-W-2] != SnapSafe {
		t.Fatalf("danger under player %d, far corner %d", dst[SnapDanger+g.gnomes[0].square()], dst[SnapDanger+Squares-W-2])
	}
	short := make([]int32, 10)
	g.Snapshot(short)
	for _, v := range short {
		if v != 0 {
			t.Fatal("a short buffer must be left alone")
		}
	}
}
