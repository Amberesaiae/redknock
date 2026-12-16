# tools/blender-gnomes/

Blender scripts that build the Knockers, their kit and the arena by code, rig them, and render sheets. Rules: [../../CLAUDE.md](../../CLAUDE.md). Cast: [../../docs/character-bible.md](../../docs/character-bible.md). Scorecard: [../../docs/scorecard.md](../../docs/scorecard.md).

## Rules here

- Everything is procedural: shapes, materials and rigs come from the scripts. No downloaded models or textures.
- Looks live in cast.py and follow character-bible.md. Add a slot option in gnomes.py, then use it from cast.py.
- Face shape keys and bone names (root, spine, head, arm_up/arm_lo/hand .L/.R, foot .L/.R; brows angry/worried/raised/low; mouth smile/laugh/frown/grimace/oh/smirk) are an interface the game reads. Rename one only together with the client code.
- Game exports go to ../../assets/gnomes/ as glTF binary (.glb) with shape keys and skin. Keep each to two meshes and one material, under 15,000 triangles and 600 KB (client/test/character.test.mjs checks). Change BODY_TRIS or HEAD_WEIGHT in export_glb.py, not the files.
- A colour the game must show has to be a plain number on the material: mat() stores `rk_col` and `rk_blush`, which export_glb.py bakes into vertex colours. Shader-only colour (noise, nodes) does not reach the game.
- Heads are one closed shape. Metaballs show at about 0.58 of the radius Blender is given, so build head, beard and hair parts with `blob(..., true_size=True)`, which sizes them as they will appear. Grow nose, cheeks and ears into the skull as elements of the same blob, never as separate balls.
- Anything worn on the head (straps, glasses temples, hair roots, scars, the mohawk) is placed with `Gnome.onto()`, which finds the head surface, so it sits on the head whatever its size. Never hard-code a skull radius.
- Brows stay below a hat brim: `brow_ceiling()` works out the brim of the pointed caps from `CAP_TOP` and the `CAP_BRIM_*` numbers, and `brow_mesh()` keeps every brow shape key under it. Change the cap's height or brim only through those numbers.
- Eyes sit about a third inside the face (`build_face`); eyelids are `lid_cap()` front half-shells that slide into the head when open.
- Smooth hard shapes (helmet, beanie, bandana, stubble cap) are built at game density and marked `ob['rk_keep'] = True`, so the web export keeps them whole: cutting a dome down turns it into a cone.
- Hair is one blob per style (`build_hair()`): a scalp mass that fades at the hairline from `HAIR`, combed locks laid with `lock()`, then plaits, bun or ponytail. Keep the front hairline high enough that the brows stay clear of it.
- Anything that hangs off the head but rests on the body (the plaits) goes in `self.soft` with a head-to-spine weight, so `build_rig()` skins it to both bones and a head turn bends it instead of pushing it through the coat.
- Blender 5.3 leaves a new shape key at value 1.0. Set every key to 0 after `shape_key_add()`, and drive any extra face part with keys (the lips) from `express()` together with the mouth.
- Check a change from several angles before exporting: front, three-quarter, side and back, close up and whole body.
- Renders go to ../../docs/concepts/characters/.
- Built with Blender's bpy 5.3 as a Python module, Cycles on CPU.
