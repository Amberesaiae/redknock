package engine

import (
	"errors"
	"strings"
	"testing"
)

// Replay format 3.1.
func TestTapeEncodeExamples(t *testing.T) {
	var in []int
	for k := 0; k < 40; k++ {
		in = append(in, 0)
	}
	for k := 0; k < 12; k++ {
		in = append(in, 2)
	}
	in = append(in, 5)
	for k := 0; k < 30; k++ {
		in = append(in, 4)
	}
	if got := EncodeTape(in); got != "a40c12fe30" {
		t.Fatalf("EncodeTape = %q, want a40c12fe30", got)
	}
	if got := EncodeTape([]int{1, 1, 99, -1}); got != "b2a2" {
		t.Fatalf("out-of-range inputs: %q, want b2a2", got)
	}
}

func TestTapeRoundTrip(t *testing.T) {
	s := seedState(5)
	for trial := 0; trial < 500; trial++ {
		n := 1 + intn(&s, RunTicks)
		in := make([]int, n)
		cur := intn(&s, 10)
		for k := range in {
			if intn(&s, 8) == 0 {
				cur = intn(&s, 10)
			}
			in[k] = cur
		}
		tape := EncodeTape(in)
		if len(tape) > MaxTapeBytes {
			t.Fatalf("tape of %d ticks is %d bytes", n, len(tape))
		}
		var out [RunTicks]int
		m, err := DecodeTape(tape, out[:])
		if err != nil || m != n {
			t.Fatalf("decode %q: %d %v", tape, m, err)
		}
		for k := 0; k < n; k++ {
			if out[k] != in[k] {
				t.Fatalf("tick %d: %d != %d", k, out[k], in[k])
			}
		}
	}
}

// Replay format 3.3: each refusal has its own code.
func TestTapeDecodeRefusals(t *testing.T) {
	cases := []struct {
		tape string
		want Error
	}{
		{"", ErrTapeLength},
		{strings.Repeat("ab", RunTicks/2) + "a", ErrTapeLength},
		{"k", ErrTapeSymbol},
		{"A", ErrTapeSymbol},
		{"3a", ErrTapeSymbol},
		{"a1", ErrTapeCount},
		{"a0", ErrTapeCount},
		{"a05", ErrTapeCount},
		{"aa", ErrTapeCount},
		{"a3a2", ErrTapeCount},
		{"a2401", ErrTapeCount},
		{"a2000b401", ErrTapeCount},
		{"a99999999999999999999", ErrTapeCount},
	}
	var dst [RunTicks]int
	for _, tc := range cases {
		_, err := DecodeTape(tc.tape, dst[:])
		var e Error
		if !errors.As(err, &e) || e != tc.want {
			t.Errorf("DecodeTape(%.20q) = %v, want %v", tc.tape, err, tc.want)
		}
	}
}

func TestTapeErrorCodesAreStable(t *testing.T) {
	for code, e := range []Error{0, ErrTapeLength, ErrTapeSymbol, ErrTapeCount, ErrTapeTooLong, ErrTapeTooShort} {
		if e.Code() != code {
			t.Errorf("%v has code %d, want %d", e, e.Code(), code)
		}
		if !strings.HasPrefix(e.Error(), "redknock: ") {
			t.Errorf("message %q must start with the realm prefix", e.Error())
		}
	}
}

// Replay must refuse a tape that runs past the end or stops short.
func TestReplayTooLongAndTooShort(t *testing.T) {
	g := New(3)
	n := 0
	for !g.Done() {
		g.Step(0)
		n++
	}
	exact := "a" + itoa(n)
	if n == 1 {
		exact = "a"
	}
	r, err := Replay(3, exact)
	if err != nil || r.Ticks != n || r.Hash != g.Hash() || r.Score != g.Score() {
		t.Fatalf("exact tape: %+v %v", r, err)
	}
	if _, err := Replay(3, exact+"b"); err != ErrTapeTooLong {
		t.Fatalf("long tape: %v", err)
	}
	if _, err := Replay(3, "a"+itoa(n-1)); err != ErrTapeTooShort {
		t.Fatalf("short tape: %v", err)
	}
}

func itoa(n int) string {
	return strings.TrimPrefix(EncodeTape(make([]int, n)), "a")
}
