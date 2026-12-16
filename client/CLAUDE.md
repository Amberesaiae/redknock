# client/ — the page players use

Static files only: `index.html`, `style.css`, plain ES modules under `src/`, the design tokens under `design/`, a pinned three.js under `vendor/three/`, and the rules as WebAssembly under `wasm/` (built, not committed). Spec: `docs/foundations/05-client.md` (section 5.9 says what is and is not checked yet). Looks: `docs/foundations/06-design-tokens-and-art.md` and `docs/art-bible.md`.

- Only `src/sim/rules.js` calls WebAssembly. Only `src/chain/gno.js` calls the network or the wallet. Nothing in `src/render/` changes game state.
- No `Math.random` anywhere a rule could see it. The client never decides a score; at the end of every run it replays the tape through the rules and shows whether they agree.
- No bundler, no npm dependencies, no CDN. `package.json` exists only for `npm test`.
- Run it: `scripts/build-wasm.sh`, then `node scripts/serve.mjs`, then open http://127.0.0.1:8080/client/. Test it: `cd client && npm test` (also in `scripts/check.sh`).
- It ships offline (`src/chain/settings.js`). Filling in a chain, deploying, or publishing `dist/` is Esaiae's decision (decision 0007): stop and ask.
