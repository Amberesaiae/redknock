//go:build js && wasm

// Command wasm exposes the rules to the browser as one global object,
// RedknockRules. It holds no rules of its own: every call goes straight to
// engine/. The client loop crosses into WebAssembly at most twice a tick
// (step, then snapshot into a buffer shared once). See
// docs/foundations/05-client.md section 5.2.
package main

import (
	"encoding/binary"
	"syscall/js"

	"github.com/amberesaiae/red-knock/engine"
)

var (
	game    *engine.Game
	snap    = make([]int32, engine.SnapshotLen)
	snapRaw = make([]byte, engine.SnapshotLen*4)
	snapDst js.Value // a Uint8Array view over the caller's Int32Array
	tapeBuf = make([]byte, engine.RunTicks)
	tapeIn  = make([]int, engine.RunTicks)
)

func main() {
	api := map[string]any{
		"version":    guard(version, 0),
		"daySeed":    guard(daySeed, 0),
		"newRun":     guard(newRun, nil),
		"step":       guard(step, false),
		"snapshot":   guard(snapshot, false),
		"score":      guard(func(js.Value, []js.Value) any { return score() }, 0),
		"tick":       guard(func(js.Value, []js.Value) any { return tick() }, 0),
		"hash":       guard(func(js.Value, []js.Value) any { return hash() }, 0),
		"endReason":  guard(func(js.Value, []js.Value) any { return endReason() }, 0),
		"autopilot":  guard(autopilot, 0),
		"encodeTape": guard(encodeTape, ""),
		"replay":     guard(replay, map[string]any{"error": "redknock: bad call", "code": 0}),
		"layout":     guard(layout, nil),
		"zone":       guard(zone, 0),
		"caveSquare": guard(caveSquare, -1),
	}
	js.Global().Set("RedknockRules", js.ValueOf(api))
	if cb := js.Global().Get("onRedknockRulesReady"); cb.Type() == js.TypeFunction {
		cb.Invoke()
	}
	select {} // keep the exported functions alive
}

// guard wraps an exported function so that a bad call from JavaScript (a
// missing argument, a string where a number belongs) returns fallback
// instead of panicking. A panic inside a callback would end the Go program,
// and every later call into the rules would then throw.
func guard(f func(js.Value, []js.Value) any, fallback any) js.Func {
	return js.FuncOf(func(this js.Value, a []js.Value) (out any) {
		defer func() {
			if recover() != nil {
				out = fallback
			}
		}()
		return f(this, a)
	})
}

// arg returns argument i, or undefined when the caller passed fewer.
func arg(a []js.Value, i int) js.Value {
	if i < len(a) {
		return a[i]
	}
	return js.Undefined()
}

// intArg reads argument i as a whole number, or def when it is missing or
// not a finite number. JavaScript numbers above 2^53 or NaN never reach the
// rules as garbage.
func intArg(a []js.Value, i int, def int) int {
	v := arg(a, i)
	if v.Type() != js.TypeNumber {
		return def
	}
	f := v.Float()
	if f != f || f > 1<<52 || f < -(1<<52) {
		return def
	}
	return int(f)
}

// u32Arg reads argument i as a uint32 seed, wrapping the way JavaScript's
// >>> 0 does, so a seed from the page and a seed from the chain agree.
func u32Arg(a []js.Value, i int) uint32 { return uint32(int64(intArg(a, i, 0))) }

func version(js.Value, []js.Value) any { return engine.RulesVersion }

func daySeed(_ js.Value, a []js.Value) any {
	return float64(engine.DaySeed(intArg(a, 0, 0), engine.DaySalt))
}

func newRun(_ js.Value, a []js.Value) any {
	game = engine.New(u32Arg(a, 0))
	return nil
}

func step(_ js.Value, a []js.Value) any {
	if game == nil {
		return false
	}
	game.Step(intArg(a, 0, 0))
	return !game.Done()
}

// snapshot copies the state into the Int32Array the caller passes. The view
// over it is made once and reused, so a tick allocates nothing.
func snapshot(_ js.Value, a []js.Value) any {
	if game == nil {
		return false
	}
	arr := arg(a, 0)
	if arr.Type() != js.TypeObject || arr.Get("byteLength").Type() != js.TypeNumber || arr.Get("byteLength").Int() < len(snapRaw) {
		return false // not a big enough typed array
	}
	if snapDst.IsUndefined() || !snapDst.Get("buffer").Equal(arr.Get("buffer")) {
		snapDst = js.Global().Get("Uint8Array").New(arr.Get("buffer"), arr.Get("byteOffset"), arr.Get("byteLength"))
	}
	game.Snapshot(snap)
	for i, v := range snap {
		binary.LittleEndian.PutUint32(snapRaw[i*4:], uint32(v))
	}
	js.CopyBytesToJS(snapDst, snapRaw)
	return true
}

func score() any {
	if game == nil {
		return 0
	}
	return game.Score()
}

func tick() any {
	if game == nil {
		return 0
	}
	return game.Tick()
}

func hash() any {
	if game == nil {
		return 0
	}
	return float64(game.Hash())
}

func endReason() any {
	if game == nil {
		return 0
	}
	return game.EndReason()
}

func autopilot(_ js.Value, a []js.Value) any {
	if game == nil {
		return 0
	}
	return game.Autopilot(u32Arg(a, 0))
}

// encodeTape turns the first n bytes of a Uint8Array of inputs into tape text.
func encodeTape(_ js.Value, a []js.Value) any {
	n := intArg(a, 1, -1)
	if n < 0 || n > engine.RunTicks {
		return ""
	}
	src := arg(a, 0)
	if src.Type() != js.TypeObject || src.Get("length").Type() != js.TypeNumber || src.Get("length").Int() < n {
		return "" // fewer inputs than n: never fill the gap with an old run's
	}
	if js.CopyBytesToGo(tapeBuf[:n], src.Call("subarray", 0, n)) != n {
		return ""
	}
	for i := 0; i < n; i++ {
		tapeIn[i] = int(tapeBuf[i])
	}
	return engine.EncodeTape(tapeIn[:n])
}

func replay(_ js.Value, a []js.Value) any {
	tape := arg(a, 1)
	if tape.Type() != js.TypeString {
		return map[string]any{"error": engine.ErrTapeLength.Error(), "code": engine.ErrTapeLength.Code()}
	}
	r, err := engine.Replay(u32Arg(a, 0), tape.String())
	if err != nil {
		code := 0
		if e, ok := err.(engine.Error); ok {
			code = e.Code()
		}
		return map[string]any{"error": err.Error(), "code": code}
	}
	return map[string]any{"score": r.Score, "ticks": r.Ticks, "endReason": r.EndReason, "hash": float64(r.Hash)}
}

// zone is the look of the day for a seed (rules version 1: look only).
func zone(_ js.Value, a []js.Value) any { return engine.Zone(u32Arg(a, 0)) }

// caveSquare is the square cave-in step n fills, or -1.
func caveSquare(_ js.Value, a []js.Value) any { return engine.CaveSquare(intArg(a, 0, -1)) }

// layout gives the snapshot offsets and board constants, so JavaScript never
// hard-codes them.
func layout(js.Value, []js.Value) any {
	return map[string]any{
		"length": engine.SnapshotLen, "cells": engine.SnapCells, "kit": engine.SnapKit,
		"flame": engine.SnapFlame, "gnomes": engine.SnapGnomes, "gnomeLen": engine.SnapGnomeLen,
		"charges": engine.SnapCharges, "chargeLen": engine.SnapChargeLen,
		"danger": engine.SnapDanger, "safe": engine.SnapSafe, "squares": engine.Squares,
		"W": engine.W, "H": engine.H, "sub": engine.Sub, "tps": engine.TPS,
		"runTicks": engine.RunTicks, "fuseTicks": engine.FuseTicks, "flameTicks": engine.FlameTicks,
		"caveInStart": engine.CaveInStart, "caveInEvery": engine.CaveInEvery, "caveInWarn": engine.CaveInWarn,
		"caveSquares": engine.CaveSquares, "maxCharges4": engine.MaxCharges4, "gnomeCount": engine.Gnomes,
	}
}
