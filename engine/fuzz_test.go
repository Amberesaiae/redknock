package engine

import (
	"errors"
	"testing"
)

// Testing 7.4: the decoder never panics, and anything it accepts re-encodes
// to exactly the same tape.
func FuzzDecodeTape(f *testing.F) {
	for _, s := range []string{"a", "a40c12fe30", "a2400", "b2a2", "a1", "", "zz", "j9"} {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, s string) {
		var dst [RunTicks]int
		n, err := DecodeTape(s, dst[:])
		if err != nil {
			var e Error
			if !errors.As(err, &e) || e < ErrTapeLength || e > ErrTapeCount {
				t.Fatalf("unexpected error %v", err)
			}
			return
		}
		if n < 1 || n > RunTicks {
			t.Fatalf("decoded %d ticks", n)
		}
		if again := EncodeTape(dst[:n]); again != s {
			t.Fatalf("accepted %q but it re-encodes as %q", s, again)
		}
	})
}

// Testing 7.4: replay never panics, never overruns, and is repeatable.
func FuzzReplay(f *testing.F) {
	f.Add(uint32(1), "a2400")
	f.Add(uint32(7), "c30f d20")
	f.Add(uint32(0), "fbcdejihg")
	f.Fuzz(func(t *testing.T, seed uint32, s string) {
		r1, err1 := Replay(seed, s)
		r2, err2 := Replay(seed, s)
		if r1 != r2 || err1 != err2 {
			t.Fatalf("two replays differ: %+v %v / %+v %v", r1, err1, r2, err2)
		}
		if err1 == nil && (r1.Ticks < 1 || r1.Ticks > RunTicks || r1.EndReason == EndNone) {
			t.Fatalf("bad result %+v", r1)
		}
	})
}
