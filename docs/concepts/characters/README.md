# Character and kit renders (13 and 14 Dec)

Made with [tools/blender-gnomes](../../../tools/blender-gnomes/README.md). Cast and rules: [character-bible.md](../../character-bible.md).

- `lineup.png`: the six Knockers (Bramble, Flint, Grum, Ash, Pip, Tumble), `sheets.py lineup`
- `turnaround.png`: Bramble and Ash from the front, three-quarter, side and back, `sheets.py turn`
- `expr_bramble.png`, `expr_ash.png`: eight expressions each with barks, `sheets.py expr_*` then `label.py`
- `items.png`: the red-band knock charge, powder satchel, powder horn, iron-toe boots, dreaming geode, fizzcap brew, gnome ale, `items.py`
- `moments.png`: fizzcap frenzy, tipsy after ale, "uh oh" at a bat-dream, `sheets.py moments`
- `arena.png`: the cast at game scale in the Deep from the game camera, `arena.py`
- `web-export-face.jpg`: Bramble's game model before (left, the old export, which lost the skin colour) and after (right) the web export, `TZ_=1.35 DY=-3.2 CZ=1.5 python look_glb.py -- old.glb ../../assets/gnomes/bramble.glb out.jpg`
- `web-export-lineup.jpg`: all six game models after the web export, `TZ_=0.9 DY=-11 CZ=2.0 python look_glb.py -- <the six .glb> out.jpg`
- `whole-head-bramble-front.jpg`, `whole-head-bramble-quarter.jpg`, `whole-head-bramble-side.jpg`: Bramble's game model before (left) and after (right) the whole-head rebuild, from the front, three-quarter and side. Before, the skull was about half the size the face was laid out for, so the eyes, brows, hat and ears floated off it and the nose and cheeks read as separate balls. `ROT=0` (or `-35`, `-90`) `TZ_=1.25 DY=-4.2 CZ=1.35 python look_glb.py -- old.glb ../../assets/gnomes/bramble.glb out.jpg`
- `whole-head-ash-quarter.jpg`, `whole-head-tumble-quarter.jpg`: the same for Ash (mohawk, eyepatch strap, scar now on the head) and Tumble (hair and goggle strap now on the head), `ROT=-20`
- `specs-bramble-front.jpg`, `specs-bramble-quarter.jpg`: Bramble's game model before (left) and after (right) the 14 Dec change: round brass wire spectacles, and pointed caps that sit higher with the brim tipped up at the front so the brows stay in sight when raised. `ROT=0` (or `-35`) `TZ_=1.3 DY=-4.2 CZ=1.4 python look_glb.py -- old.glb ../../assets/gnomes/bramble.glb out.jpg`
- `whole-head-lineup-front.jpg` (redrawn 14 Dec with Bramble's spectacles), `whole-head-lineup-quarter.jpg`, `whole-head-lineup-back.jpg`: all six game models after the rebuild, `ROT=0` (or `-30`, `180`) `TZ_=1.05 DY=-12 CZ=1.7 python look_glb.py -- <the six .glb> out.jpg`

- Added 14 Dec with the three ladies (Hazel, Nell, Wren):
  - `lineup9.png`: all nine Knockers in the full build, `sheets.py lineup9`
  - `expr_hazel.png`, `expr_nell.png`, `expr_wren.png`: eight expressions each with barks, `sheets.py expr_*` then `label.py` (Hazel's tall cap: `SHEET_ORTHO=7.9` for both scripts, with `ROW_Y=530,1060 BUBBLE_Y=55,590 BUBBLE_DX=75` for label.py)
  - `ladies-game-front.jpg`, `ladies-game-quarter.jpg`, `ladies-game-side.jpg`, `ladies-game-back.jpg`: the three game models, `ROT=0` (or `-35`, `-90`, `180`) `TZ_=1.05 DY=-6.5 CZ=1.7 python look_glb.py -- hazel.glb nell.glb wren.glb out.jpg`
  - `nine-lineup-front.jpg`, `nine-lineup-quarter.jpg`, `nine-lineup-back.jpg`: all nine game models, `ROT=0` (or `-30`, `180`) `TZ_=1.0 DY=-21.5 CZ=1.3 python look_glb.py -- <the nine .glb> out.jpg`

Known flaws: `expr_bramble.png`, `expr_ash.png`, `items.png`, `moments.png` and `arena.png` were drawn before the whole-head rebuild and still show the old small skull (lineup.png and turnaround.png are redrawn); cloth has no folds. In arena.png the blast reads as glowing lumps rather than a dust shockwave, pillars and rubble look too alike, and the bottom row is cut off; the game itself is drawn by three.js, so treat it as a lighting study.
