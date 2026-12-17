#!/usr/bin/env node
// pack.mjs copies what a player's browser needs into dist/, as one folder
// any static host can serve: the page, its code, the pinned three.js, the
// built rules and the gnome models. It leaves out tests and agent notes.
// Page weight (S3-22): only the vendor files the page imports ship, text
// and wasm files get precompressed .br siblings (gzip is compressed on
// the fly by serve.mjs, so dist does not carry both), and a _headers file
// carries the cache policy for hosts that read one (Netlify/Cloudflare
// Pages style); scripts/serve.mjs --dist applies the same policy itself.
// It does not publish anything; where dist/ goes is a deploy decision
// (decision 0007), taken by Esaiae. Build the rules first (build-wasm.sh).
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { brotliCompressSync, constants as zlibConstants } from "node:zlib";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "dist");
const C = join(ROOT, "client");
const PAGE = ["index.html", "style.css", "menu.css", "type.css", "guide.css", "title.css", "story.css", "src", "design", "wasm"];
const SKIP = new Set(["CLAUDE.md", "GO_VERSION"]);
// The vendor files the page actually imports (import map + addons), plus
// the licence. SHA256SUMS/VERSION stay in the repo, not in dist.
const VENDOR = [
  "LICENSE",
  "build/three.module.js",
  "build/three.core.js",
  "examples/jsm/loaders/GLTFLoader.js",
  "examples/jsm/utils/BufferGeometryUtils.js",
  "examples/jsm/utils/SkeletonUtils.js",
];
const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".wasm", ".svg", ".txt"]);

for (const f of ["rules.wasm", "wasm_exec.js"]) {
  try {
    await stat(join(C, "wasm", f));
  } catch {
    console.error(`client/wasm/${f} is missing: run scripts/build-dist.sh (builds the rules, then packs dist/)`);
    process.exit(1);
  }
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
for (const p of PAGE) {
  await cp(join(C, p), join(OUT, p), { recursive: true, filter: (src) => !SKIP.has(src.split(/[\\/]/).pop()) });
}
for (const p of VENDOR) {
  await mkdir(join(OUT, "vendor", "three", p, ".."), { recursive: true });
  await cp(join(C, "vendor", "three", p), join(OUT, "vendor", "three", p));
}
// All nine models ship: the player may pick any Knocker, and the rival
// line-up is drawn from the rest, so every model is reachable in a run.
await mkdir(join(OUT, "assets", "gnomes"), { recursive: true });
for (const f of await readdir(join(ROOT, "assets", "gnomes"))) {
  if (f.endsWith(".glb")) await cp(join(ROOT, "assets", "gnomes", f), join(OUT, "assets", "gnomes", f));
}

// The page sits at the top of dist/, so the models are one folder down.
const index = join(OUT, "index.html");
const html = await readFile(index, "utf8");
const meta = '<meta name="redknock-models" content="../assets/gnomes/">';
if (!html.includes(meta)) throw new Error("index.html lost its redknock-models meta");
await writeFile(index, html.replace(meta, '<meta name="redknock-models" content="assets/gnomes/">'));

// Cache policy for static hosts that read _headers. Names are not hashed,
// so nothing is immutable; serve.mjs --dist sends the same headers itself.
await writeFile(join(OUT, "_headers"), `# Red Knock dist cache policy (scripts/pack.mjs, S3-22).
/index.html
  Cache-Control: no-cache
/vendor/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=86400
/assets/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=86400
/design/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=86400
/*
  Cache-Control: public, max-age=3600, stale-while-revalidate=86400
  X-Content-Type-Options: nosniff
`);

// Precompressed brotli siblings for compressible files over 1 KB, so a
// host (or serve.mjs --dist) can send them without compressing per request.
// Gzip-only clients get on-the-fly compression from serve.mjs or the host.
async function precompress(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await precompress(p);
    else if (COMPRESSIBLE.has(extname(e.name)) && !e.name.endsWith(".br")) {
      const b = await readFile(p);
      if (b.length < 1024) continue;
      await writeFile(`${p}.br`, brotliCompressSync(b, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 9 } }));
    }
  }
}
await precompress(OUT);

// A list of every file with its size and SHA-256, so a host can be checked.
const lines = [];
let total = 0;
async function walk(dir) {
  for (const e of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p);
    else {
      const b = await readFile(p);
      total += b.length;
      lines.push(`${createHash("sha256").update(b).digest("hex")}  ${relative(OUT, p)}`);
    }
  }
}
await walk(OUT);
await writeFile(join(OUT, "SHA256SUMS"), lines.join("\n") + "\n");
console.log(`dist/: ${lines.length} files, ${(total / 1048576).toFixed(1)} MB (including .br siblings)`);
