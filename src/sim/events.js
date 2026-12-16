// events.js compares two snapshots and names what happened between them, so
// effects, sound and faces can react. It is read-only: the rules already
// decided everything; this only notices it (05-client.md 5.6).

import { Cell, gnome, charge, squareOf } from "./snapshot.js";

/**
 * @typedef {{kind: string, square?: number, gnome?: number, slot?: number, count?: number}} GameEvent
 * kinds: place, burst, flame, crack, ore, barrel, pickup, knock, out, cave, tremble, end
 */

/**
 * @param {Int32Array} prev snapshot before the tick
 * @param {Int32Array} cur snapshot after the tick
 * @param {object} L layout
 * @param {(n:number)=>number} [caveSquare] rules' cave order, for tremble events
 * @returns {GameEvent[]}
 */
export function diff(prev, cur, L, caveSquare) {
  const out = [];
  const squares = L.W * L.H;
  for (let c = 0; c < L.maxCharges4; c++) {
    const a = charge(prev, L, c);
    const b = charge(cur, L, c);
    if (!a.live && b.live) out.push({ kind: "place", slot: c, gnome: b.owner, square: (b.y / L.sub) * L.W + b.x / L.sub });
    if (a.live && !b.live) {
      const sq = Math.round(a.y / L.sub) * L.W + Math.round(a.x / L.sub);
      out.push({ kind: "burst", slot: c, gnome: a.owner, square: sq });
    }
  }
  let newFlames = 0;
  for (let s = 0; s < squares; s++) {
    const pc = prev[L.cells + s];
    const cc = cur[L.cells + s];
    if (prev[L.flame + s] === 0 && cur[L.flame + s] > 0) {
      newFlames++;
      out.push({ kind: "flame", square: s });
    }
    if (pc !== cc) {
      if (cc === Cell.Cracking) out.push({ kind: pc === Cell.Ore ? "ore" : pc === Cell.Barrel ? "barrel" : "crack", square: s });
      if (cc === Cell.Filled) out.push({ kind: "cave", square: s });
    }
    if (prev[L.kit + s] !== 0 && cur[L.kit + s] === 0 && cc === Cell.Floor && cur[L.flame + s] === 0) {
      out.push({ kind: "pickup", square: s, count: prev[L.kit + s] });
    }
  }
  for (let i = 0; i < L.gnomeCount; i++) {
    const a = gnome(prev, L, i);
    const b = gnome(cur, L, i);
    if (b.flames < a.flames) out.push({ kind: "knock", gnome: i, square: squareOf(b.px, b.py, L), count: a.flames - b.flames });
    if (!a.out && b.out) out.push({ kind: "out", gnome: i, square: squareOf(b.px, b.py, L) });
  }
  if (caveSquare) {
    const t = cur[0];
    const n = (t - L.caveInStart) / L.caveInEvery;
    if (Number.isInteger(n) && n >= 0) {
      const sq = caveSquare(n);
      if (sq >= 0) out.push({ kind: "tremble", square: sq });
    }
  }
  if (prev[2] === 0 && cur[2] !== 0) out.push({ kind: "end", count: cur[2] });
  return out;
}
