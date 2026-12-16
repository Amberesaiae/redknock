// Command rk plays tapes against the rules from the command line, prints the
// mine for a seed, and writes the golden replays the engine tests check.
// It only wires the engine to flags and files; every rule is in engine/.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/amberesaiae/red-knock/engine"
)

// Salt is the public day-seed salt (decision 0002), kept in the engine.
const Salt = engine.DaySalt

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

func run(args []string, out, errw io.Writer) int {
	if len(args) == 0 {
		usage(errw)
		return 2
	}
	switch args[0] {
	case "seed":
		return cmdSeed(args[1:], out, errw)
	case "play":
		return cmdPlay(args[1:], out, errw)
	case "board":
		return cmdBoard(args[1:], out, errw)
	case "golden":
		return cmdGolden(args[1:], out, errw)
	case "trace":
		return cmdTrace(args[1:], out, errw)
	case "parity":
		return cmdParity(args[1:], out, errw)
	}
	usage(errw)
	return 2
}

func usage(w io.Writer) {
	fmt.Fprintln(w, `usage:
  rk seed  -day N                 print the day's seed
  rk play  -seed N -tape TAPE     replay a tape: score, ticks, end, hash
  rk board -seed N                draw the mine as text
  rk golden -dir DIR [-check]     write (or check) the golden replays
  rk trace -dir DIR               JSON of the state hash after every tick of each golden
  rk parity -games N [-from S]    JSON of N generated runs with a fold of every
                                  tick's hash and snapshot, for wasm parity`)
}

func cmdSeed(args []string, out, errw io.Writer) int {
	fs := flag.NewFlagSet("seed", flag.ContinueOnError)
	fs.SetOutput(errw)
	day := fs.Int("day", 0, "day number (days since 1970-01-01, UTC)")
	if fs.Parse(args) != nil {
		return 2
	}
	fmt.Fprintln(out, engine.DaySeed(*day, Salt))
	return 0
}

func cmdPlay(args []string, out, errw io.Writer) int {
	fs := flag.NewFlagSet("play", flag.ContinueOnError)
	fs.SetOutput(errw)
	seed := fs.Uint("seed", 0, "seed")
	tape := fs.String("tape", "", "tape text")
	if fs.Parse(args) != nil {
		return 2
	}
	r, err := engine.Replay(uint32(*seed), *tape)
	if err != nil {
		fmt.Fprintln(errw, err)
		return 1
	}
	fmt.Fprintf(out, "score %d\nticks %d\nend %d\nhash %d\n", r.Score, r.Ticks, r.EndReason, r.Hash)
	return 0
}

func cmdBoard(args []string, out, errw io.Writer) int {
	fs := flag.NewFlagSet("board", flag.ContinueOnError)
	fs.SetOutput(errw)
	seed := fs.Uint("seed", 0, "seed")
	if fs.Parse(args) != nil {
		return 2
	}
	g := engine.New(uint32(*seed))
	snap := make([]int32, engine.SnapshotLen)
	g.Snapshot(snap)
	fmt.Fprint(out, drawBoard(snap))
	fmt.Fprintf(out, "zone %d\n", engine.Zone(uint32(*seed)))
	return 0
}

// drawBoard renders a snapshot as text: # wall, o pillar, % rock, $ ore,
// B barrel, 0-3 gnomes, c charge, ~ flame.
func drawBoard(snap []int32) string {
	glyph := []byte(".#o%$B*X")
	var b strings.Builder
	for y := 0; y < engine.H; y++ {
		for x := 0; x < engine.W; x++ {
			s := y*engine.W + x
			ch := glyph[snap[engine.SnapCells+s]]
			if snap[engine.SnapFlame+s] > 0 {
				ch = '~'
			}
			for c := 0; c < engine.MaxCharges4; c++ {
				o := engine.SnapCharges + c*engine.SnapChargeLen
				if snap[o] == 1 && int(snap[o+1]+engine.Sub/2)/engine.Sub == x && int(snap[o+2]+engine.Sub/2)/engine.Sub == y {
					ch = 'c'
				}
			}
			for i := 0; i < engine.Gnomes; i++ {
				o := engine.SnapGnomes + i*engine.SnapGnomeLen
				if snap[o+7]&1 == 0 && int(snap[o]+engine.Sub/2)/engine.Sub == x && int(snap[o+1]+engine.Sub/2)/engine.Sub == y {
					ch = byte('0' + i)
				}
			}
			b.WriteByte(ch)
		}
		b.WriteByte('\n')
	}
	return b.String()
}

// golden describes one pinned run. The tape comes from a fixed generator so
// the set can be rebuilt; the file stores the tape itself, so the test never
// depends on the generator.
type golden struct {
	name  string
	seed  uint32
	style int // 0 idle, 1 wanderer, 2 wanderer that places, 3 autopilot
	gen   uint32
}

func goldens() []golden {
	return []golden{
		{"idle-day-20800", engine.DaySeed(20800, Salt), 0, 0},
		{"idle-seed-1", 1, 0, 0},
		{"wander-seed-2", 2, 1, 21},
		{"wander-seed-3", 3, 1, 31},
		{"knocker-seed-4", 4, 2, 41},
		{"knocker-seed-5", 5, 2, 51},
		{"knocker-day-20801", engine.DaySeed(20801, Salt), 2, 61},
		{"knocker-seed-0", 0, 2, 71},
		{"auto-day-20800", engine.DaySeed(20800, Salt), 3, 81},
		{"auto-seed-6", 6, 3, 91},
		{"auto-seed-7", 7, 3, 101},
		{"auto-seed-8", 8, 3, 111},
		{"auto-laststand-seed-9", 9, 3, 401},
		{"auto-laststand-seed-132", 132, 3, 401},
	}
}

// makeTape plays the seed with a simple generated player until the run ends.
func makeTape(gd golden) []int {
	s := gd.gen | 1
	next := func(n uint32) int {
		s ^= s << 13
		s ^= s >> 17
		s ^= s << 5
		return int(s % n)
	}
	g := engine.New(gd.seed)
	var in []int
	cur := 0
	for !g.Done() {
		v := 0
		if gd.style == 3 {
			v = g.Autopilot(gd.gen)
		} else if gd.style > 0 {
			if next(6) == 0 {
				cur = next(5)
			}
			v = cur
			if gd.style == 2 && next(20) == 0 {
				v = cur + 5
			}
		}
		g.Step(v)
		in = append(in, v)
	}
	return in
}

func formatGolden(seed uint32, tape string, r engine.Result) string {
	return fmt.Sprintf("seed %d\ntape %s\nscore %d\nticks %d\nend %d\nhash %d\n",
		seed, tape, r.Score, r.Ticks, r.EndReason, r.Hash)
}

func cmdGolden(args []string, out, errw io.Writer) int {
	fs := flag.NewFlagSet("golden", flag.ContinueOnError)
	fs.SetOutput(errw)
	dir := fs.String("dir", "engine/testdata/golden", "folder of golden files")
	check := fs.Bool("check", false, "compare instead of writing")
	if fs.Parse(args) != nil {
		return 2
	}
	bad := 0
	for _, gd := range goldens() {
		tape := engine.EncodeTape(makeTape(gd))
		r, err := engine.Replay(gd.seed, tape)
		if err != nil {
			fmt.Fprintf(errw, "%s: %v\n", gd.name, err)
			return 1
		}
		text := formatGolden(gd.seed, tape, r)
		path := filepath.Join(*dir, gd.name+".txt")
		if *check {
			old, err := os.ReadFile(path)
			if err != nil || string(old) != text {
				fmt.Fprintf(errw, "%s: differs\n", path)
				bad++
			}
			continue
		}
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			fmt.Fprintln(errw, err)
			return 1
		}
		fmt.Fprintf(out, "%-22s score %5d ticks %4d end %d\n", gd.name, r.Score, r.Ticks, r.EndReason)
	}
	if bad > 0 {
		return 1
	}
	return 0
}

// goldenFile is one parsed golden replay.
type goldenFile struct {
	Name  string `json:"name"`
	Seed  uint32 `json:"seed"`
	Tape  string `json:"tape"`
	Score int    `json:"score"`
	Ticks int    `json:"ticks"`
	End   int    `json:"end"`
	Hash  uint32 `json:"hash"`
	// Hashes is the state hash after every tick, for parity checks.
	Hashes []uint32 `json:"hashes"`
}

func readGoldens(dir string) ([]goldenFile, error) {
	paths, err := filepath.Glob(filepath.Join(dir, "*.txt"))
	if err != nil {
		return nil, err
	}
	var out []goldenFile
	for _, p := range paths {
		raw, err := os.ReadFile(p)
		if err != nil {
			return nil, err
		}
		gf := goldenFile{Name: strings.TrimSuffix(filepath.Base(p), ".txt")}
		for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
			k, v, _ := strings.Cut(line, " ")
			switch k {
			case "seed":
				_, err = fmt.Sscan(v, &gf.Seed)
			case "tape":
				gf.Tape = v
			case "score":
				_, err = fmt.Sscan(v, &gf.Score)
			case "ticks":
				_, err = fmt.Sscan(v, &gf.Ticks)
			case "end":
				_, err = fmt.Sscan(v, &gf.End)
			case "hash":
				_, err = fmt.Sscan(v, &gf.Hash)
			}
			if err != nil {
				return nil, fmt.Errorf("%s: %s: %w", p, k, err)
			}
		}
		out = append(out, gf)
	}
	return out, nil
}

func cmdTrace(args []string, out, errw io.Writer) int {
	fs := flag.NewFlagSet("trace", flag.ContinueOnError)
	fs.SetOutput(errw)
	dir := fs.String("dir", "engine/testdata/golden", "folder of golden files")
	if fs.Parse(args) != nil {
		return 2
	}
	gs, err := readGoldens(*dir)
	if err != nil {
		fmt.Fprintln(errw, err)
		return 1
	}
	in := make([]int, engine.RunTicks)
	for i := range gs {
		n, err := engine.DecodeTape(gs[i].Tape, in)
		if err != nil {
			fmt.Fprintf(errw, "%s: %v\n", gs[i].Name, err)
			return 1
		}
		g := engine.New(gs[i].Seed)
		for t := 0; t < n; t++ {
			g.Step(in[t])
			gs[i].Hashes = append(gs[i].Hashes, g.Hash())
		}
	}
	enc := json.NewEncoder(out)
	if err := enc.Encode(gs); err != nil {
		fmt.Fprintln(errw, err)
		return 1
	}
	return 0
}
