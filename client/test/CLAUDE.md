# client/test/ — client tests

`node:test` only, no dependencies. Run `cd client && npm test` (needs `client/wasm/` built). `three-register.mjs` maps `three` to the vendored copy as the page's import map does. `node-rules.mjs` loads the real `rules.wasm` in Node. Tests read real models from `assets/gnomes/`. Nothing here looks at pixels: on-screen checks need a browser.
