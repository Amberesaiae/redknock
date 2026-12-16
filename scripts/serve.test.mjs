import { test } from "node:test";
import assert from "node:assert/strict";
import { resolvePath, resolveDistPath, pickEncoding, cacheControl } from "./serve.mjs";

test("the dev server serves only client/ and assets/", () => {
  assert.match(resolvePath("/client/"), /client[\\/]index\.html$/);
  assert.match(resolvePath("/assets/gnomes/pip.glb"), /assets[\\/]gnomes[\\/]pip\.glb$/);
  for (const bad of ["/go.mod", "/client/../go.mod", "/client/%2e%2e/go.mod", "/engine/hash.go", "/client/.gitignore", "/.git/config", "/client/%00x", "/%E0%A4%A"]) {
    assert.equal(resolvePath(bad), null, bad);
  }
});

test("the dist server stays inside dist/", () => {
  assert.match(resolveDistPath("/"), /dist[\\/]index\.html$/);
  assert.match(resolveDistPath("/src/main.js"), /dist[\\/]src[\\/]main\.js$/);
  // Dot segments are normalised by the URL parser into dist/ (a 404, never
  // an escape); encoded separators that survive parsing are refused.
  for (const bad of ["/../go.mod", "/%2e%2e/go.mod", "/src/../../go.mod", "/..%2fgo.mod"]) {
    assert.match(resolveDistPath(bad), /dist[\\/]go\.mod$/, bad);
  }
  for (const bad of ["/.git/config", "/src/%00x"]) {
    assert.equal(resolveDistPath(bad), null, bad);
  }
});

// S3-22: compression negotiation and cache policy.
test("pickEncoding prefers brotli, honours q=0, skips compressed formats", () => {
  assert.equal(pickEncoding("gzip, deflate, br", "x/main.js"), "br");
  assert.equal(pickEncoding("gzip", "x/rules.wasm"), "gzip");
  assert.equal(pickEncoding("br;q=0, gzip", "x/style.css"), "gzip");
  assert.equal(pickEncoding("gzip;q=0", "x/style.css"), null);
  assert.equal(pickEncoding(undefined, "x/main.js"), null);
  assert.equal(pickEncoding("gzip, br", "x/pip.glb"), null);
  assert.equal(pickEncoding("gzip, br", "x/cast-faces.jpg"), null);
});

test("cacheControl: dev never caches; dist revalidates page, keeps bulk", () => {
  assert.equal(cacheControl("/repo/dist/index.html", false), "no-store");
  assert.equal(cacheControl("/repo/dist/index.html", true), "no-cache");
  assert.match(cacheControl("/repo/dist/vendor/three/build/three.core.js", true), /max-age=604800/);
  assert.match(cacheControl("/repo/dist/assets/gnomes/pip.glb", true), /max-age=604800/);
  assert.match(cacheControl("/repo/dist/design/cast-faces.jpg", true), /max-age=604800/);
  assert.match(cacheControl("/repo/dist/src/main.js", true), /max-age=3600/);
  assert.match(cacheControl("/repo/dist/wasm/rules.wasm", true), /max-age=3600/);
});
