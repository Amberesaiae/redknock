# client/src/render/ — drawing (reads only)

- Everything here reads snapshots and events; nothing writes game state. `Math.random` is allowed only for cosmetic effects.
- No allocation per frame in `update` paths: reuse the scratch vectors and colours each class keeps.
- Colours, sizes and motion come from `client/design/tokens.json`; do not hard-code a colour that a token covers.
- The nine Knockers are in `cast.js`; their models are `assets/gnomes/<id>.glb` (made by tools/blender-gnomes). The models carry no lantern, so `gnomes.js` adds one. Copy no one's characters, art or names.
- What a gnome is doing is one look state, picked each frame in `character.js` from the snapshot (idle, walk, place, dizzy, out). `gnomes.js` only reads that state to pose bones and pick the face. Add a pose by adding a state there, not by testing snapshot fields in `gnomes.js` (05-client.md 5.6.1).
- three.js drops dots from glTF node names (`arm_up.L` is stored as `arm_upL`); look bones up with `THREE.PropertyBinding.sanitizeNodeName`.
- `test/render.test.mjs` draws a whole run through the board, gnomes and effects in Node; keep it passing.
