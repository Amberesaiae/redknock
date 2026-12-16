package engine

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// Testing 7.3 and replay format 3.4: a check split across calls gives the
// same Result as one Replay, and refuses anything Replay would refuse.

type goldenRun struct {
	name string
	seed uint32
	tape string
}

func goldenRuns(t *testing.T) []goldenRun {
	t.Helper()
	files, err := filepath.Glob("testdata/golden/*.txt")
	if err != nil || len(files) == 0 {
		t.Fatalf("no goldens: %v", err)
	}
	var out []goldenRun
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		var g goldenRun
		g.name = filepath.Base(f)
		for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
			k, v, _ := strings.Cut(line, " ")
			switch k {
			case "seed":
				n, err := strconv.ParseUint(v, 10, 32)
				if err != nil {
					t.Fatal(err)
				}
				g.seed = uint32(n)
			case "tape":
				g.tape = v
			}
		}
		out = append(out, g)
	}
	return out
}

func TestCheckSplitMatchesReplay(t *testing.T) {
	for _, gr := range goldenRuns(t) {
		want, err := Replay(gr.seed, gr.tape)
		if err != nil {
			t.Fatalf("%s: %v", gr.name, err)
		}
		for _, cuts := range [][]int{
			nil, {1}, {600}, {1200}, {want.Ticks - 1}, {want.Ticks},
			{300, 900, 1500, 2100}, {1200, 1200, 5000},
		} {
			c, err := StartCheck(gr.seed, gr.tape)
			if err != nil {
				t.Fatalf("%s: start: %v", gr.name, err)
			}
			if c.Ticks() != want.Ticks || c.At() != 0 {
				t.Fatalf("%s: ticks %d at %d", gr.name, c.Ticks(), c.At())
			}
			for _, cut := range cuts {
				if err := c.Advance(gr.tape, cut); err != nil {
					t.Fatalf("%s %v: advance %d: %v", gr.name, cuts, cut, err)
				}
				wantAt := cut
				if wantAt > want.Ticks {
					wantAt = want.Ticks
				}
				if c.At() < wantAt {
					t.Fatalf("%s %v: at %d after advance %d", gr.name, cuts, c.At(), cut)
				}
			}
			got, err := c.Finish(gr.tape)
			if err != nil || got != want {
				t.Errorf("%s %v: finish %+v %v, replay %+v", gr.name, cuts, got, err, want)
			}
			// Finishing again with the same tape changes nothing.
			if again, err := c.Finish(gr.tape); err != nil || again != want {
				t.Errorf("%s: second finish %+v %v", gr.name, again, err)
			}
		}
	}
}

func TestCheckHashAtCutMatchesStepping(t *testing.T) {
	gr := goldenRuns(t)[0]
	var in [RunTicks]int
	n, err := DecodeTape(gr.tape, in[:])
	if err != nil {
		t.Fatal(err)
	}
	g := New(gr.seed)
	for i := 0; i < 1200 && i < n; i++ {
		g.Step(in[i])
	}
	c, _ := StartCheck(gr.seed, gr.tape)
	if err := c.Advance(gr.tape, 1200); err != nil {
		t.Fatal(err)
	}
	var back Game
	if !back.loadState(c.state) || back != *g {
		t.Fatalf("state kept after 1200 ticks is not the stepped game")
	}
}

func TestCheckBackwardsStepsNothing(t *testing.T) {
	gr := goldenRuns(t)[0]
	c, _ := StartCheck(gr.seed, gr.tape)
	if err := c.Advance(gr.tape, 800); err != nil {
		t.Fatal(err)
	}
	h := c.state
	for _, up := range []int{0, -5, 400, 800} {
		if err := c.Advance("not even a tape", up); err != nil || c.At() != 800 || c.state != h {
			t.Fatalf("advance %d: err %v at %d", up, err, c.At())
		}
	}
}

func TestCheckRefusesChangedTape(t *testing.T) {
	runs := goldenRuns(t)
	var a, b goldenRun
	for _, r := range runs {
		if strings.HasPrefix(r.name, "auto-seed-6") {
			a = r
		}
		if strings.HasPrefix(r.name, "auto-seed-7") {
			b = r
		}
	}
	c, err := StartCheck(a.seed, a.tape)
	if err != nil {
		t.Fatal(err)
	}
	if err := c.Advance(a.tape, 1200); err != nil {
		t.Fatal(err)
	}
	at, h := c.At(), c.state
	for _, other := range []string{b.tape, a.tape[:len(a.tape)-1], a.tape + "a", ""} {
		if err := c.Advance(other, 2400); err != ErrTapeChanged {
			t.Errorf("advance with another tape: %v", err)
		}
		if _, err := c.Finish(other); err != ErrTapeChanged {
			t.Errorf("finish with another tape: %v", err)
		}
		if c.At() != at || c.state != h {
			t.Fatalf("a refused tape moved the state")
		}
	}
	if _, err := c.Finish(a.tape); err != nil {
		t.Fatalf("the right tape after refusals: %v", err)
	}
}

func TestCheckRefusesWhatReplayRefuses(t *testing.T) {
	var gr goldenRun
	for _, r := range goldenRuns(t) {
		if strings.HasPrefix(r.name, "knocker-") {
			gr = r // ends early, so a longer tape is possible
		}
	}
	// Damaged tapes fail at the start, before any step.
	for _, bad := range []string{"", "z", "aa", "a0", "a1", strings.Repeat("ab", RunTicks)} {
		if _, err := StartCheck(gr.seed, bad); err == nil {
			t.Errorf("StartCheck(%q) accepted", bad)
		}
	}
	var in [RunTicks]int
	n, _ := DecodeTape(gr.tape, in[:])

	// A tape longer than the run: the extra input is refused when reached.
	if n >= RunTicks {
		t.Fatalf("%s runs the whole clock; pick a golden that ends early", gr.name)
	}
	{
		long := EncodeTape(append(append([]int{}, in[:n]...), 0))
		c, err := StartCheck(gr.seed, long)
		if err != nil {
			t.Fatal(err)
		}
		_, rerr := Replay(gr.seed, long)
		if _, err := c.Finish(long); err != ErrTapeTooLong || rerr != ErrTapeTooLong {
			t.Errorf("long tape: check %v, replay %v", err, rerr)
		}
	}
	// A tape shorter than the run is refused at the end, not before.
	short := EncodeTape(in[:n-1])
	c, err := StartCheck(gr.seed, short)
	if err != nil {
		t.Fatal(err)
	}
	if err := c.Advance(short, 1200); err != nil {
		t.Fatalf("short tape refused early: %v", err)
	}
	_, rerr := Replay(gr.seed, short)
	if _, err := c.Finish(short); err != ErrTapeTooShort || rerr != ErrTapeTooShort {
		t.Errorf("short tape: check %v, replay %v", err, rerr)
	}
	if ErrTapeChanged.Code() != 6 || ErrTapeChanged.Error() == Error(99).Error() {
		t.Errorf("ErrTapeChanged has no stable code and text")
	}
}

// Every golden, saved and loaded at every tick, gives back exactly the same
// game, caches included, and the text stays small.
func TestStateRoundTripsEveryTick(t *testing.T) {
	biggest := 0
	for _, gr := range goldenRuns(t) {
		var in [RunTicks]int
		n, err := DecodeTape(gr.tape, in[:])
		if err != nil {
			t.Fatal(err)
		}
		g := New(gr.seed)
		for i := 0; i <= n; i++ {
			s := g.saveState()
			if len(s) > biggest {
				biggest = len(s)
			}
			var back Game
			if !back.loadState(s) || back != *g {
				t.Fatalf("%s tick %d: state does not round-trip", gr.name, i)
			}
			if i < n {
				g.Step(in[i])
			}
		}
	}
	if biggest > 4096 {
		t.Errorf("state text up to %d bytes; keep it under 4 KB", biggest)
	}
	t.Logf("largest state text: %d bytes", biggest)
}

// A damaged, cut or padded state text is refused, never half loaded into a
// check that carries on.
func TestDamagedStateIsRefused(t *testing.T) {
	gr := goldenRuns(t)[0]
	c, _ := StartCheck(gr.seed, gr.tape)
	if err := c.Advance(gr.tape, 600); err != nil {
		t.Fatal(err)
	}
	good, goodSum := c.state, c.stateSum
	var g Game
	for _, bad := range []string{"", good[:len(good)-1], good + "x", "\x81"} {
		if g.loadState(bad) {
			t.Errorf("loadState accepted a damaged text of %d bytes", len(bad))
		}
	}
	// A text that still loads but is not the one kept is caught by its sum.
	c.state = "\xff" + good[1:]
	if !g.loadState(c.state) {
		t.Fatalf("test needs a text that loads")
	}
	if err := c.Advance(gr.tape, 1200); err != ErrStateDamaged {
		t.Errorf("advance on a damaged state: %v", err)
	}
	if _, err := c.Finish(gr.tape); err != ErrStateDamaged {
		t.Errorf("finish on a damaged state: %v", err)
	}
	c.state, c.stateSum = good, goodSum
	if _, err := c.Finish(gr.tape); err != nil {
		t.Errorf("finish after restoring: %v", err)
	}
	if ErrStateDamaged.Code() != 7 {
		t.Errorf("ErrStateDamaged code")
	}
}
