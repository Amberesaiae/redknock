#!/usr/bin/env node
// serve.mjs is a small static server for playing the client on this
// computer: `node scripts/serve.mjs` then open http://127.0.0.1:8080/client/.
// It serves only client/ and assets/, only to this machine, with the right
// type for .wasm. It has no dependencies and is not the production host.
// Build the rules first (scripts/build-wasm.sh, or check.sh).
// With `--dist` it serves the packed dist/ folder at / instead, exactly as a
// static host would: scripts/build-dist.sh, then `node scripts/serve.mjs --dist`.
//
// Page weight (S3-22): compressible files are sent brotli or gzip when the
// browser accepts it (precompressed .br/.gz siblings from pack.mjs are used
// as-is in dist mode; otherwise node:zlib compresses on the fly). Dist
// assets carry cache headers and ETags so repeat visits revalidate instead
// of re-downloading megabytes; the dev server stays no-store so edits show.
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createBrotliCompress, createGzip, constants as zlibConstants } from "node:zlib";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ALLOWED = ["client", "assets"];
const DIST = process.argv.includes("--dist");
const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST ?? "127.0.0.1";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};
// Already-compressed formats (glb/jpg/png) gain nothing and cost CPU.
const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".wasm", ".svg", ".txt"]);

/**
 * Picks a content encoding the client accepts for this file type.
 * @returns {"br"|"gzip"|null}
 */
export function pickEncoding(acceptEncoding, file) {
  if (!COMPRESSIBLE.has(extname(file))) return null;
  const accept = String(acceptEncoding ?? "").toLowerCase();
  const allows = (name) => new RegExp(`(^|,)\\s*${name}\\s*(;q=([0-9.]+))?\\s*(,|$)`).test(accept) &&
    !new RegExp(`(^|,)\\s*${name}\\s*;q=0(\\.0+)?\\s*(,|$)`).test(accept);
  if (allows("br")) return "br";
  if (allows("gzip")) return "gzip";
  return null;
}

/**
 * Cache policy. File names are not hashed, so nothing is immutable: the
 * page itself always revalidates, code revalidates after an hour, and the
 * pinned vendor build, models and design images — which change rarely and
 * are the bulk of the weight — may be kept for a week, with ETag
 * revalidation after that. The dev server never caches.
 */
export function cacheControl(file, dist) {
  if (!dist) return "no-store";
  const rel = file.split(sep).join("/");
  if (rel.endsWith("/index.html") || rel.endsWith(".html")) return "no-cache";
  if (/\/(vendor|assets|design)\//.test(rel)) return "public, max-age=604800, stale-while-revalidate=86400";
  return "public, max-age=3600, stale-while-revalidate=86400";
}

/** Maps a request path to a file under dist/, or null. */
export function resolveDistPath(urlPath) {
  let p;
  try {
    p = decodeURIComponent(new URL(urlPath, "http://x").pathname);
  } catch {
    return null;
  }
  if (p.includes("\0")) return null;
  if (p.endsWith("/")) p += "index.html";
  const rel = normalize(p).replace(/^[/\\]+/, "");
  if (rel.split(sep).some((s) => s === ".." || s.startsWith("."))) return null;
  return join(ROOT, "dist", rel);
}

/** Maps a request path to a file under client/ or assets/, or null. */
export function resolvePath(urlPath) {
  let p;
  try {
    p = decodeURIComponent(new URL(urlPath, "http://x").pathname);
  } catch {
    return null;
  }
  if (p.includes("\0")) return null;
  if (p.endsWith("/")) p += "index.html";
  const rel = normalize(p).replace(/^[/\\]+/, "");
  const top = rel.split(sep)[0];
  if (!ALLOWED.includes(top) || rel.split(sep).some((s) => s === ".." || s.startsWith("."))) return null;
  return join(ROOT, rel);
}

function send(res, code, text) {
  res.writeHead(code, { "content-type": "text/plain; charset=utf-8" });
  res.end(text);
}

const server = createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "GET only");
  if (!DIST && (req.url === "/" || req.url === "")) {
    res.writeHead(302, { location: "/client/" });
    return res.end();
  }
  const file = DIST ? resolveDistPath(req.url ?? "/") : resolvePath(req.url ?? "/");
  if (!file) return send(res, 404, "not found");
  let st;
  try {
    st = await stat(file);
  } catch {
    return send(res, 404, "not found");
  }
  if (st.isDirectory()) {
    res.writeHead(302, { location: `${req.url.replace(/\/?$/, "/")}` });
    return res.end();
  }
  const encoding = pickEncoding(req.headers["accept-encoding"], file);
  const etag = `W/"${st.size}-${Math.floor(st.mtimeMs)}${encoding ? `-${encoding}` : ""}"`;
  const headers = {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": cacheControl(file, DIST),
    etag,
    vary: "accept-encoding",
    "x-content-type-options": "nosniff",
  };
  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, headers);
    return res.end();
  }
  if (!encoding) {
    res.writeHead(200, { ...headers, "content-length": st.size });
    if (req.method === "HEAD") return res.end();
    return createReadStream(file).pipe(res);
  }
  headers["content-encoding"] = encoding;
  // pack.mjs precompresses dist: serve that file untouched when present.
  if (DIST) {
    const pre = `${file}.${encoding === "br" ? "br" : "gz"}`;
    try {
      const pst = await stat(pre);
      res.writeHead(200, { ...headers, "content-length": pst.size });
      if (req.method === "HEAD") return res.end();
      return createReadStream(pre).pipe(res);
    } catch {
      // No precompressed sibling: compress on the fly below.
    }
  }
  res.writeHead(200, headers);
  if (req.method === "HEAD") return res.end();
  const zip = encoding === "br"
    ? createBrotliCompress({ params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } })
    : createGzip({ level: 6 });
  createReadStream(file).pipe(zip).pipe(res);
});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  server.listen(PORT, HOST, () =>
    console.log(`Red Knock on http://${HOST}:${PORT}/${DIST ? "" : "client/"}  (Ctrl+C to stop)`),
  );
}
