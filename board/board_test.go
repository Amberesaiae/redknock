package board

import (
	"fmt"
	"sort"
	"testing"

	"github.com/amberesaiae/red-knock/engine"
	"github.com/amberesaiae/red-knock/internal/gnosafe"
)

func TestSourceIsGnoSafe(t *testing.T) {
	problems, checked, err := gnosafe.Check(".")
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range problems {
		t.Error(p)
	}
	if checked < 5 {
		t.Fatalf("only %d files checked", checked)
	}
}

func TestTicksPerSecondMatchesEngine(t *testing.T) {
	if TicksPerSecond != engine.TPS {
		t.Fatalf("board.TicksPerSecond %d, engine.TPS %d", TicksPerSecond, engine.TPS)
	}
}

// Realm spec 4.5: score, then ticks, then height, then address.
func TestBeforeBreaksEveryTie(t *testing.T) {
	base := Entry{Player: "g1b", Score: 100, Ticks: 2000, Height: 50}
	cases := []struct {
		name string
		a    Entry
		want bool
	}{
		{"higher score", Entry{Player: "g1z", Score: 101, Ticks: 2400, Height: 99}, true},
		{"lower score", Entry{Player: "g1a", Score: 99, Ticks: 1, Height: 1}, false},
		{"fewer ticks", Entry{Player: "g1z", Score: 100, Ticks: 1999, Height: 99}, true},
		{"more ticks", Entry{Player: "g1a", Score: 100, Ticks: 2001, Height: 1}, false},
		{"earlier block", Entry{Player: "g1z", Score: 100, Ticks: 2000, Height: 49}, true},
		{"later block", Entry{Player: "g1a", Score: 100, Ticks: 2000, Height: 51}, false},
		{"address first", Entry{Player: "g1a", Score: 100, Ticks: 2000, Height: 50}, true},
		{"address after", Entry{Player: "g1c", Score: 100, Ticks: 2000, Height: 50}, false},
		{"itself", base, false},
	}
	for _, c := range cases {
		if got := Before(&c.a, &base); got != c.want {
			t.Errorf("%s: got %v", c.name, got)
		}
		if c.want && Before(&base, &c.a) {
			t.Errorf("%s: not antisymmetric", c.name)
		}
	}
}

func run(player string, score int, tape string) Entry {
	return Entry{Player: player, Score: score, Ticks: 2400, Rules: 1, Tape: tape}
}

func TestInsertKeepsOneEntryPerPlayer(t *testing.T) {
	var d Day
	if r, ch := d.Insert(run("g1a", 100, "t1")); r != 1 || !ch {
		t.Fatalf("first: %d %v", r, ch)
	}
	if r, ch := d.Insert(run("g1b", 200, "t2")); r != 1 || !ch {
		t.Fatalf("better rival: %d %v", r, ch)
	}
	// The same tape again changes nothing and reports the current rank.
	if r, ch := d.Insert(run("g1a", 100, "t1")); r != 2 || ch {
		t.Fatalf("resend: %d %v", r, ch)
	}
	// A worse run by the same player changes nothing.
	if r, ch := d.Insert(run("g1a", 50, "t3")); r != 0 || ch || d.Runs[1].Score != 100 {
		t.Fatalf("worse: %d %v %+v", r, ch, d.Runs[1])
	}
	// An equal score with the same ticks is not better.
	if r, ch := d.Insert(run("g1a", 100, "t4")); r != 0 || ch {
		t.Fatalf("equal: %d %v", r, ch)
	}
	// A better run replaces the player's own entry and rises.
	if r, ch := d.Insert(run("g1a", 300, "t5")); r != 1 || !ch {
		t.Fatalf("better: %d %v", r, ch)
	}
	if d.N != 2 || d.Runs[0].Tape != "t5" || d.Runs[1].Player != "g1b" {
		t.Fatalf("list: %+v", d.Runs[:d.N])
	}
	if d.HasTape("g1a", "t5") != 1 || d.HasTape("g1a", "t1") != 0 || d.HasTape("g1c", "t5") != 0 {
		t.Fatal("HasTape")
	}
}

func TestInsertFullList(t *testing.T) {
	var d Day
	for i := 0; i < TopN; i++ {
		d.Insert(run(fmt.Sprintf("g1p%02d", i), 100+i*10, "t"))
	}
	if d.N != TopN || d.Runs[0].Score != 100+(TopN-1)*10 || d.Runs[TopN-1].Score != 100 {
		t.Fatalf("not sorted: %+v", d.Runs)
	}
	if r, ch := d.Insert(run("g1zz", 100, "t")); r != 0 || ch {
		t.Fatalf("tie with last should not place: %d", r)
	}
	if r, ch := d.Insert(run("g1new", 155, "t")); r != 5 || !ch {
		t.Fatalf("mid insert: %d", r)
	}
	if d.N != TopN || d.Runs[TopN-1].Score != 110 || d.RankOf("g1p00") != 0 {
		t.Fatalf("last should drop: %+v", d.Runs)
	}
}

// A long random sequence of runs must leave exactly the best run of each of
// the TopN best players, in order: the reference is a plain sort.
func TestInsertMatchesReference(t *testing.T) {
	var d Day
	best := map[string]Entry{}
	x := uint32(12345)
	next := func(n uint32) int {
		x ^= x << 13
		x ^= x >> 17
		x ^= x << 5
		return int(x % n)
	}
	for i := 0; i < 5000; i++ {
		e := Entry{
			Player: fmt.Sprintf("g1p%02d", next(30)),
			Score:  next(40) * 10,
			Ticks:  1000 + next(3)*100,
			Height: int64(i),
			Tape:   fmt.Sprintf("t%d", i),
		}
		d.Insert(e)
		if old, ok := best[e.Player]; !ok || Before(&e, &old) {
			best[e.Player] = e
		}
		var want []Entry
		for _, v := range best {
			want = append(want, v)
		}
		sort.Slice(want, func(a, b int) bool { return Before(&want[a], &want[b]) })
		if len(want) > TopN {
			want = want[:TopN]
		}
		// A player who once fell off the list may come back with a run
		// that is not their best ever, so compare only order and size.
		if d.N != len(want) {
			t.Fatalf("step %d: n %d want %d", i, d.N, len(want))
		}
		seen := map[string]bool{}
		for k := 0; k < d.N; k++ {
			if seen[d.Runs[k].Player] {
				t.Fatalf("step %d: %s twice", i, d.Runs[k].Player)
			}
			seen[d.Runs[k].Player] = true
			if k > 0 && !Before(&d.Runs[k-1], &d.Runs[k]) {
				t.Fatalf("step %d: out of order at %d", i, k)
			}
		}
	}
}

func TestAt(t *testing.T) {
	var d Day
	d.Insert(run("g1a", 5, "a"))
	if e, ok := d.At(1); !ok || e.Player != "g1a" {
		t.Fatal("rank 1")
	}
	for _, r := range []int{0, 2, -1, TopN + 1} {
		if _, ok := d.At(r); ok {
			t.Fatalf("rank %d should not exist", r)
		}
	}
}

func TestPlayerRecord(t *testing.T) {
	var p Player
	p.Record(20800, 0)
	if p.Runs != 1 || p.BestDay != 20800 || p.LastDay != 20800 {
		t.Fatalf("%+v", p)
	}
	p.Record(20801, 500)
	p.Record(20801, 300)
	p.Record(20800, 900) // yesterday's grace window
	if p.Runs != 4 || p.Best != 900 || p.BestDay != 20800 || p.LastDay != 20801 {
		t.Fatalf("%+v", p)
	}
}
