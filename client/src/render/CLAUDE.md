# client/src/render/ — drawing (reads only)

- Everything here reads snapshots and events; nothing writes game state. `Math.random` is allowed only for cosmetic effects.
- No allocation per frame in `update` paths: reuse the scratch vectors and colours each class keeps.
- Colours, sizes and motion come from `client/design/tokens.json`; do not hard-code a colour that a token covers.
- The nine Knockers are in `cast.js`; their models are `assets/gnomes/<id>.glb` (made by tools/blender-gnomes). The models carry no lantern, so `gnomes.js` adds one. Copy no one's characters, art or names.
- What a gnome is doing is one look state, picked each frame in `character.js` from the snapshot (idle, walk, place, dizzy, out). `gnomes.js` only reads that state to pose bones and pick the face. Add a pose by adding a state there, not by testing snapshot fields in `gnomes.js` (05-client.md 5.6.1).
- three.js drops dots from glTF node names (`arm_up.L` is stored as `arm_upL`); look bones up with `THREE.PropertyBinding.sanitizeNodeName`.
- `test/render.test.mjs` draws a whole run through the board, gnomes and effects in Node; keep it passing.
- Clarity first: every effect must help the player read the board, or it goes. The gnome models are drawn as made (no rim, tint or crest); each crew's one mark is its ground ring's shape (`gnomes.js` `CREW`, `MARKS`), and nothing is drawn over a face.
- Weight and personality in play: `feel.js` (footfalls, lean) and `personality.js` (each Knocker's gait, fidgets, and the hop, nod, flinch and jolt reactions) ride on top of the drawn position and never move it, nor change a gnome's pace; `camera.js` picks the few camera moments and the small shake from events, and `scene.js` applies them (never turning the camera, always keeping the player's gnome in frame, all off with reduced motion). Tested in `test/feel.test.mjs`, `test/personality.test.mjs` and `test/camera.test.mjs`.
- `camp.js` is the hub: the camp on a ledge out of the play camera's frame, your Knocker and three crew at work (`crewFor`), the hub camera pose per screen shape, and the one move down onto the board (`fly`, `skip`; it holds the stage camera through `stage.hold`). Keep it to one light and no new shadow casters. Tested in `test/hub.test.mjs`.
