package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"

	"github.com/amberesaiae/red-knock/engine"
)

// parityRun is one generated run for scripts/wasm-parity.mjs. HashFold folds
// the state hash after every tick, and SnapFold folds every value of every
// tick's snapshot (danger map included), each as FNV-1a 32 over 4-byte
// little-endian words, so a single mismatch anywhere shows. Auto is the
// autopilot's r for runs the autopilot played, or -1. Testing 7.5.
type parityRun struct {
	Name     string `json:"name"`
	Seed     uint32 `json:"seed"`
	Tape     string `json:"tape"`
	Score    int    `json:"score"`
	Ticks    int    `json:"ticks"`
	End      int    `json:"end"`
	Hash     uint32 `json:"hash"`
	HashFold uint32 `json:"hashFold"`
	SnapFold uint32 `json:"snapFold"`
	Auto     int64  `json:"auto"`
}

const (
	foldOffset uint32 = 2166136261
	foldPrime  uint32 = 16777619
)

func fold(h, v uint32) uint32 {
	for k := 0; k < 4; k++ {
		h ^= v & 0xff
		h *= foldPrime
		v >>= 8
	}
	return h
}

// parityRuns plays n runs: a third by the autopilot, a third by a held
// random walk with places, a third by raw bytes 0..255 (out-of-range input
// is part of the contract). Seeds come from a xorshift stream from `from`.
func parityRuns(n int, from uint32) []parityRun {
	s := from | 1
	next := func() uint32 {
		s ^= s << 13
		s ^= s >> 17
		s ^= s << 5
		return s
	}
	runs := make([]parityRun, 0, n)
	snap := make([]int32, engine.SnapshotLen)
	in := make([]int, 0, engine.RunTicks)
	for k := 0; k < n; k++ {
		seed := next()
		if k%7 == 0 {
			seed = engine.DaySeed(20800+k, engine.DaySalt)
		}
		style := k % 3
		r := next()
		g := engine.New(seed)
		pr := parityRun{Seed: seed, HashFold: foldOffset, SnapFold: foldOffset, Auto: -1}
		in = in[:0]
		cur := 0
		for !g.Done() {
			v := 0
			switch style {
			case 0:
				v = g.Autopilot(r)
			case 1:
				if next()%6 == 0 {
					cur = int(next() % 5)
				}
				v = cur
				if next()%20 == 0 {
					v += 5
				}
			case 2:
				v = int(next() % 256)
			}
			g.Step(v)
			in = append(in, v)
			pr.HashFold = fold(pr.HashFold, g.Hash())
			g.Snapshot(snap)
			for _, x := range snap {
				pr.SnapFold = fold(pr.SnapFold, uint32(x))
			}
		}
		if style == 0 {
			pr.Auto = int64(r)
		}
		pr.Name = fmt.Sprintf("gen-%d-style-%d", k, style)
		pr.Tape = engine.EncodeTape(in)
		pr.Score, pr.Ticks, pr.End, pr.Hash = g.Score(), g.Tick(), g.EndReason(), g.Hash()
		runs = append(runs, pr)
	}
	return runs
}

func cmdParity(args []string, out, errw io.Writer) int {
	fs := flag.NewFlagSet("parity", flag.ContinueOnError)
	fs.SetOutput(errw)
	games := fs.Int("games", 60, "how many runs to generate")
	from := fs.Uint("from", 2026, "seed of the generator")
	if fs.Parse(args) != nil || *games < 1 || *games > 100000 {
		return 2
	}
	if err := json.NewEncoder(out).Encode(parityRuns(*games, uint32(*from))); err != nil {
		fmt.Fprintln(errw, err)
		return 1
	}
	return 0
}
