// snapshot.js reads the Int32Array that Rules.snapshot fills. Offsets come
// from the rules' own layout(), never from numbers written here, so the
// client cannot drift from the engine (05-client.md 5.2).

export const Cell = Object.freeze({ Floor: 0, Wall: 1, Pillar: 2, Rock: 3, Ore: 4, Barrel: 5, Cracking: 6, Filled: 7 });
export const Kit = Object.freeze({ None: 0, Satchel: 1, Horn: 2, Boots: 3 });
export const Dir = Object.freeze({ None: 0, Up: 1, Right: 2, Down: 3, Left: 4 });
export const End = Object.freeze({ None: 0, Time: 1, Out: 2, LastStand: 3 });

export const header = (s) => ({ tick: s[0], score: s[1], end: s[2], caveIdx: s[3] });
export const cell = (s, L, sq) => s[L.cells + sq];
export const kit = (s, L, sq) => s[L.kit + sq];
export const flame = (s, L, sq) => s[L.flame + sq];
export const danger = (s, L, sq) => s[L.danger + sq];

/** Gnome i as plain numbers; px and py are in 1/sub of a square. */
export function gnome(s, L, i) {
  const o = L.gnomes + i * L.gnomeLen;
  const bits = s[o + 7];
  return {
    px: s[o], py: s[o + 1], dir: s[o + 2], flames: s[o + 3], dizzy: s[o + 4],
    charges: s[o + 5], reach: s[o + 6], out: (bits & 1) !== 0, boots: (bits & 2) !== 0,
  };
}

/** Charge slot c; live is false for an empty slot. */
export function charge(s, L, c) {
  const o = L.charges + c * L.chargeLen;
  return { live: s[o] === 1, x: s[o + 1], y: s[o + 2], fuse: s[o + 3], owner: s[o + 4], slide: s[o + 5] };
}

/** The square a gnome mostly stands on (centre rounding), for effects only. */
export function squareOf(px, py, L) {
  const x = Math.round(px / L.sub);
  const y = Math.round(py / L.sub);
  return y * L.W + x;
}
