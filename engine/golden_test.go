package engine

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// Testing 7.3: golden replays pin behaviour. A change that alters one is a
// bug or a new rules version. Rebuild with: go run ./cmd/rk golden
func TestGoldenReplays(t *testing.T) {
	files, err := filepath.Glob("testdata/golden/*.txt")
	if err != nil {
		t.Fatal(err)
	}
	if len(files) < 8 {
		t.Fatalf("found %d golden files, want at least 8", len(files))
	}
	var endings [4]int
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		kv := map[string]string{}
		for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
			k, v, ok := strings.Cut(line, " ")
			if !ok {
				t.Fatalf("%s: bad line %q", f, line)
			}
			kv[k] = v
		}
		num := func(k string) uint64 {
			n, err := strconv.ParseUint(kv[k], 10, 64)
			if err != nil {
				t.Fatalf("%s: %s: %v", f, k, err)
			}
			return n
		}
		r, err := Replay(uint32(num("seed")), kv["tape"])
		if err != nil {
			t.Fatalf("%s: %v", f, err)
		}
		want := Result{Score: int(num("score")), Ticks: int(num("ticks")), EndReason: int(num("end")), Hash: uint32(num("hash"))}
		if r != want {
			t.Errorf("%s: replay gives %+v, golden says %+v", filepath.Base(f), r, want)
		}
		endings[r.EndReason]++
	}
	for e := EndTime; e <= EndLastStand; e++ {
		if endings[e] == 0 {
			t.Errorf("no golden ends with reason %d; the set should cover every ending", e)
		}
	}
}

// BenchmarkReplayFullRun measures the work the realm does for one save:
// a full-length run with three bots. It is the local stand-in for gas.
func BenchmarkReplayFullRun(b *testing.B) {
	raw, err := os.ReadFile("testdata/golden/auto-day-20800.txt")
	if err != nil {
		b.Skip(err)
	}
	var seed uint64
	var tape string
	for _, line := range strings.Split(string(raw), "\n") {
		if v, ok := strings.CutPrefix(line, "seed "); ok {
			seed, _ = strconv.ParseUint(v, 10, 32)
		}
		if v, ok := strings.CutPrefix(line, "tape "); ok {
			tape = v
		}
	}
	for b.Loop() {
		if _, err := Replay(uint32(seed), tape); err != nil {
			b.Fatal(err)
		}
	}
}
