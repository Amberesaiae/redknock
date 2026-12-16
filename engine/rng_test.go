package engine

import (
	"encoding/binary"
	"hash/fnv"
	"strconv"
	"testing"
)

// Rules spec 2.7: xorshift32 13/17/5 from 1 gives 270369.
func TestRNGXorshiftKnownValue(t *testing.T) {
	s := uint32(1)
	if got := xorshift(&s); got != 270369 {
		t.Fatalf("xorshift(1) = %d, want 270369", got)
	}
}

func TestRNGZeroSeedReplaced(t *testing.T) {
	if seedState(0) != rngZero {
		t.Fatal("a zero seed must be replaced, since xorshift never leaves 0")
	}
	if seedState(7) != 7 {
		t.Fatal("a non-zero seed must be kept")
	}
}

// The hand-written FNV-1a must match the standard library's.
func TestRNGFNVMatchesStdlib(t *testing.T) {
	for _, tc := range []struct {
		day  int
		salt string
	}{{0, "redknock/v1"}, {20800, "redknock/v1"}, {-3, "x"}, {123456789, ""}} {
		h := fnv.New32a()
		h.Write([]byte(tc.salt + ":" + strconv.Itoa(tc.day)))
		if got, want := DaySeed(tc.day, tc.salt), h.Sum32(); got != want {
			t.Errorf("DaySeed(%d, %q) = %d, want %d", tc.day, tc.salt, got, want)
		}
	}
	for _, seed := range []uint32{0, 1, 0xdeadbeef} {
		for k := uint32(1); k <= 3; k++ {
			var b [8]byte
			binary.LittleEndian.PutUint32(b[:4], seed)
			binary.LittleEndian.PutUint32(b[4:], k)
			h := fnv.New32a()
			h.Write(b[:])
			if got := Split(seed, k); got != h.Sum32() {
				t.Errorf("Split(%d, %d) = %d, want %d", seed, k, got, h.Sum32())
			}
		}
	}
}

func TestRNGIntnInRangeAndSpread(t *testing.T) {
	s := seedState(42)
	var counts [5]int
	for i := 0; i < 50000; i++ {
		v := intn(&s, 5)
		if v < 0 || v >= 5 {
			t.Fatalf("intn(5) = %d", v)
		}
		counts[v]++
	}
	for v, c := range counts {
		if c < 9000 || c > 11000 {
			t.Errorf("value %d came up %d times in 50000; expected about 10000", v, c)
		}
	}
}
