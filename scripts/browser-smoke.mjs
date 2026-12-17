#!/usr/bin/env node
// browser-smoke.mjs opens the client in a real headless Chrome and checks that
// it loads and plays: WebGL comes up, the rules load, the title shows today's
// cave, a practice run moves and can be paused, and today's run played
// standing still ends with the client's own replay check agreeing. It fails
// on any page error, any console error other than the missing favicon, and
// any failed request to this machine. Testing 7.8.
//
// check.sh runs this short form when its two unshipped needs are present
// (CHROME + playwright-core via NODE_PATH) and reports it as skipped when
// they are not; BROWSER_SMOKE=1 makes a missing need a failure (S3-20).
//
// Usage:
//   CHROME=/path/to/chrome NODE_PATH=/path/to/node_modules \
//     node scripts/browser-smoke.mjs [OUT_DIR] [--full]
// Build the rules first (scripts/build-wasm.sh or check.sh). OUT_DIR gets
// screenshots. --full also plays today's run standing still to the end,
// which takes about two minutes under a software renderer.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const full = args.includes("--full");
const out = args.find((a) => !a.startsWith("--")) ?? "browser-smoke-out";
mkdirSync(out, { recursive: true });
const chrome = process.env.CHROME;
if (!chrome) {
  console.error("browser-smoke: set CHROME to a Chrome or Chromium binary");
  process.exit(2);
}
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright-core"));
} catch {
  console.error("browser-smoke: playwright-core not found (set NODE_PATH to a node_modules that has it)");
  process.exit(2);
}

const port = Number(process.env.PORT ?? 8099);
const root = fileURLToPath(new URL("..", import.meta.url));
const server = spawn(process.execPath, ["scripts/serve.mjs"], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
await new Promise((ok, fail) => {
  server.stdout.once("data", ok);
  server.once("exit", (c) => fail(new Error(`server exited ${c}`)));
});

const problems = [];
const notes = [];
const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  // SwiftShader gives WebGL without a GPU; the rest keeps Chrome off the network.
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-background-networking", "--disable-component-update", "--no-pings"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("console", (m) => {
    const where = m.location()?.url ?? "";
    if (m.type() === "error" && !where.endsWith("/favicon.ico")) problems.push(`console error: ${m.text()} (${where})`);
    if (m.type() === "info" && m.text().startsWith("[redknock]")) notes.push(m.text());
  });
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(`http://127.0.0.1:${port}/`)) problems.push(`request failed: ${r.url()}`);
  });
  const shown = (id) => page.evaluate((i) => document.getElementById(i).classList.contains("show"), id);
  const text = (sel) => page.textContent(sel);

  await page.goto(`http://127.0.0.1:${port}/client/`, { waitUntil: "load" });
  await page.waitForFunction(() => !document.getElementById("loading").classList.contains("show"), null, { timeout: 30000 });
  const gl = await page.evaluate(() => {
    const g = document.createElement("canvas").getContext("webgl2");
    return g ? String(g.getParameter(g.VERSION)) : "";
  });
  if (!gl) problems.push("no WebGL 2");
  // A fresh browser opens on the story (docs/lore.md); it steps and skips.
  if (!(await shown("story"))) problems.push("first visit showed no story");
  else {
    await page.click("#story-next");
    if (!/2 of 5/i.test((await text("#story-count")) ?? "")) problems.push(`story did not step: ${await text("#story-count")}`);
    await page.click("#story-skip");
    await page.waitForTimeout(400);
    if (await shown("story")) problems.push("story did not close on skip");
  }
  const day = await text("#day-line");
  if (!/Today's seam/.test(day ?? "")) problems.push(`title shows no day: ${day}`);
  // The hub keeps the Keepers wall up front: a heading and a line either way,
  // names from the realm or a plain note when it cannot be read.
  if (!(await page.isVisible("#keepers"))) problems.push("the hub shows no Keepers wall");
  await page.screenshot({ path: `${out}/1-title.png` });

  await page.click("#play-practice");
  // The camera moves from the camp down into the mine first (2.2 s the first
  // time); a slow software renderer can take longer, so wait for the guide.
  const guided = await page.waitForSelector("#guide-card", { state: "visible", timeout: 30000 }).then(() => true, () => false);
  // A fresh browser gets the first-run guide; the run waits behind it.
  if (!guided) problems.push("first run showed no guide");
  else {
    await page.click("#guide-next");
    if ((await text("#guide-count")) !== "2 of 5") problems.push(`guide did not step: ${await text("#guide-count")}`);
    await page.click("#guide-skip");
    if (await page.isVisible("#guide-card")) problems.push("Skip did not close the guide");
  }
  for (const k of ["ArrowRight", "ArrowRight", "Space", "ArrowLeft", "ArrowDown", "ArrowDown"]) {
    await page.keyboard.down(k);
    await page.waitForTimeout(350);
    await page.keyboard.up(k);
  }
  // A software renderer on a loaded machine can run the game clock far
  // slower than real time (frames are capped at 250 ms of game time), so
  // wait for the clock to move instead of assuming a fixed delay (S3-20).
  const moved = await page
    .waitForFunction(() => document.getElementById("hud-time").textContent !== "2:00", null, { timeout: 90000 })
    .then(() => true, () => false);
  if (!moved) problems.push("practice clock never moved");
  await page.screenshot({ path: `${out}/2-practice.png` });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  if (!(await shown("pause"))) problems.push("Escape did not pause");
  await page.click("#quit");
  await page.waitForTimeout(400);

  if (full) {
    if (!(await shown("title"))) await page.click("#res-title-btn").catch(() => {});
    await page.click("#play-day");
    await page.waitForTimeout(600);
    if (await page.isVisible("#guide-card")) problems.push("the guide showed a second time");
    await page.waitForFunction(() => document.getElementById("results").classList.contains("show"), null, { timeout: 240000 });
    const check = await text("#res-check");
    if (!/same score/.test(check ?? "")) problems.push(`replay check: ${check}`);
    if (!notes.some((n) => n.includes("replay agrees"))) problems.push("no 'replay agrees' line from the client");
    await page.screenshot({ path: `${out}/3-results.png` });
  }
} finally {
  await browser.close();
  server.kill();
}
for (const n of notes) console.log(n);
if (problems.length) {
  for (const p of problems) console.error("FAIL " + p);
  process.exit(1);
}
console.log(`browser smoke passed (${full ? "full" : "short"}); screenshots in ${out}`);
