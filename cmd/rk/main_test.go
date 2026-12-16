package main

import (
	"bytes"
	"strings"
	"testing"

	"github.com/amberesaiae/red-knock/engine"
)

func TestSeedCommandMatchesEngine(t *testing.T) {
	var out, errw bytes.Buffer
	if code := run([]string{"seed", "-day", "20800"}, &out, &errw); code != 0 {
		t.Fatalf("exit %d: %s", code, errw.String())
	}
	want := engine.DaySeed(20800, Salt)
	if strings.TrimSpace(out.String()) != itoa(uint64(want)) {
		t.Fatalf("seed printed %q, want %d", out.String(), want)
	}
}

func TestPlayRefusesBadTape(t *testing.T) {
	var out, errw bytes.Buffer
	if code := run([]string{"play", "-seed", "1", "-tape", "a1"}, &out, &errw); code != 1 {
		t.Fatalf("exit %d, want 1", code)
	}
	if !strings.Contains(errw.String(), "canonical") {
		t.Fatalf("error text %q", errw.String())
	}
}

func TestGoldenCheckPasses(t *testing.T) {
	var out, errw bytes.Buffer
	if code := run([]string{"golden", "-dir", "../../engine/testdata/golden", "-check"}, &out, &errw); code != 0 {
		t.Fatalf("goldens out of date: %s", errw.String())
	}
}

func TestBoardDrawsWalls(t *testing.T) {
	var out, errw bytes.Buffer
	run([]string{"board", "-seed", "1"}, &out, &errw)
	lines := strings.Split(out.String(), "\n")
	if lines[0] != strings.Repeat("#", engine.W) || !strings.HasPrefix(lines[1], "#0") {
		t.Fatalf("board:\n%s", out.String())
	}
}

func itoa(v uint64) string {
	if v == 0 {
		return "0"
	}
	var b []byte
	for v > 0 {
		b = append([]byte{byte('0' + v%10)}, b...)
		v /= 10
	}
	return string(b)
}

// The generated parity runs replay natively to what they recorded, cover
// every ending, and include raw bytes beyond 0..9.
func TestParityRunsReplay(t *testing.T) {
	runs := parityRuns(30, 7)
	var endings [4]int
	for _, pr := range runs {
		r, err := engine.Replay(pr.Seed, pr.Tape)
		if err != nil {
			t.Fatalf("%s: %v", pr.Name, err)
		}
		if r.Score != pr.Score || r.Ticks != pr.Ticks || r.EndReason != pr.End || r.Hash != pr.Hash {
			t.Fatalf("%s: replay %+v, recorded %+v", pr.Name, r, pr)
		}
		endings[r.EndReason]++
	}
	if endings[engine.EndTime] == 0 || endings[engine.EndOut] == 0 {
		t.Fatalf("endings %v", endings)
	}
	if a, b := parityRuns(5, 9), parityRuns(5, 9); a[4] != b[4] {
		t.Fatal("parity runs are not repeatable")
	}
}
