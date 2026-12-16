// check-tokens.mjs checks client/design/tokens.json against the token rules in
// docs/foundations/06-design-tokens-and-art.md section 6.1: the shape every
// theme must have, 4.5:1 contrast for text pairs, and that no scenery colour
// sits near the danger colour (CIE76 delta E under 20 fails), so orange-red
// always means danger. Usage: node scripts/check-tokens.mjs [tokens.json]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2] ?? join(root, "client/design/tokens.json");
const T = JSON.parse(readFileSync(file, "utf8"));

let failures = 0;
const fail = (msg) => {
  failures++;
  console.error("FAIL " + msg);
};

const HEX = /^#[0-9A-Fa-f]{6}$/;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => {
  const [r, g, b] = rgb(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const lab = (hex) => {
  const [r, g, b] = rgb(hex).map(lin);
  const xyz = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883,
  ].map((t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116));
  return [116 * xyz[1] - 16, 500 * (xyz[0] - xyz[1]), 200 * (xyz[1] - xyz[2])];
};
const deltaE = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

const colour = (path, v) => {
  if (typeof v !== "string" || !HEX.test(v)) fail(`${path}: "${v}" is not a #RRGGBB colour`);
  return v;
};

if (T.version !== 1) fail("version must be 1");
const danger = colour("core.danger", T.core?.danger);
const ui = T.core?.ui ?? {};
for (const k of ["ink", "paper", "muted", "panel", "line"]) colour(`core.ui.${k}`, ui[k]);
if (!Array.isArray(T.core?.lantern) || T.core.lantern.length !== 4) fail("core.lantern must hold 4 colours, one per gnome");
else T.core.lantern.forEach((c, i) => colour(`core.lantern[${i}]`, c));

// Text pairs the UI uses (ui/screens.js and index.html).
for (const [fg, bg] of [["ink", "paper"], ["ink", "panel"], ["muted", "paper"], ["muted", "panel"]]) {
  const r = contrast(ui[fg], ui[bg]);
  if (!(r >= 4.5)) fail(`text ${fg} on ${bg}: contrast ${r.toFixed(2)} is under 4.5`);
}

const fields = ["name", "palette", "accent", "keyLight", "fill", "exposure", "toneMap", "grade", "fog", "ambience", "weather"];
const paletteKeys = ["floor", "wall", "pillar", "rock", "barrel", "moss"];
const names = Object.keys(T.themes ?? {});
if (names.length !== 5) fail(`expected 5 themes, found ${names.length}`);
for (const name of names) {
  const th = T.themes[name];
  if (!/^[a-z][A-Za-z0-9]*$/.test(name)) fail(`theme name ${name} is not lower camel case`);
  for (const f of fields) if (!(f in th)) fail(`${name}: missing ${f}`);
  const scenery = [];
  for (const k of paletteKeys) scenery.push([`palette.${k}`, colour(`${name}.palette.${k}`, th.palette?.[k])]);
  scenery.push(["accent", colour(`${name}.accent`, th.accent)]);
  scenery.push(["keyLight.color", colour(`${name}.keyLight.color`, th.keyLight?.color)]);
  scenery.push(["fill.sky", colour(`${name}.fill.sky`, th.fill?.sky)]);
  scenery.push(["fill.ground", colour(`${name}.fill.ground`, th.fill?.ground)]);
  scenery.push(["fog.color", colour(`${name}.fog.color`, th.fog?.color)]);
  // Props around the ring (render/scenery.js) are scenery too; numbers
  // (how much moss grows) are not colours.
  for (const [k, v] of Object.entries(th.scenery ?? {})) if (typeof v === "string" && k !== "props") scenery.push([`scenery.${k}`, colour(`${name}.scenery.${k}`, v)]);
  for (const [k, c] of scenery) {
    if (!HEX.test(c ?? "")) continue;
    const d = deltaE(c, danger);
    if (d < 20) fail(`${name}.${k} ${c} is ${d.toFixed(1)} from the danger colour (needs 20 or more)`);
  }
  if (!["AgX", "ACES"].includes(th.toneMap)) fail(`${name}: toneMap must be AgX or ACES`);
  if (!(th.exposure > 0.5 && th.exposure < 2)) fail(`${name}: exposure out of range`);
}
if (!Array.isArray(T.zoneThemes) || T.zoneThemes.length !== 5) fail("zoneThemes must map the 5 zones to themes");
else T.zoneThemes.forEach((n, i) => { if (!T.themes?.[n]) fail(`zoneThemes[${i}] names no theme: ${n}`); });

if (failures) {
  console.error(`${failures} token problem(s)`);
  process.exit(1);
}
console.log(`tokens ok: ${names.length} themes, contrast and danger distance checked`);
