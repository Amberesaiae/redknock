# Blender gnome builder

Builds the nine Knockers, their kit and an arena scene entirely by code in Blender, rigs them, and renders concept sheets. Nothing is downloaded: shapes are metaballs turned into meshes, materials are procedural.

Needs Blender's Python module: `pip install bpy==5.3.1` in a Python 3.13 virtual environment. Renders use Cycles on the CPU (4 cores: about 1 to 3 minutes a sheet). Run from this folder; images go to `out/`.

| Script | What it does |
|---|---|
| `gnomes.py` | Materials, shape helpers, the `Gnome` class (body, head, beards, headwear, extras, face with brow and mouth shape keys, armature with arm IK, `express()` and `pose()`), and props: knock charge, powder satchel, powder horn, iron-toe boots, geode, fizzcap brew jar, ale mug, pickaxe |
| `cast.py` | The nine starting looks (Bramble, Flint, Grum, Ash, Pip, Tumble, and the ladies Hazel, Nell and Wren), from [character-bible.md](../../docs/character-bible.md) |
| `scene.py` | Render settings, lights, camera, floor |
| `sheets.py` | `python sheets.py lineup`, `lineup9` (all nine), `expr_bramble`, `expr_ash`, `expr_hazel`, `expr_nell`, `expr_wren`, `turn`, `moments`; `SHEET_ORTHO=7.9` frames an expression sheet wider for a tall cap |
| `items.py` | The kit and geode dreams on plinths |
| `arena.py` | Four gnomes in a lit 13 by 11 mine from the game camera (66 degrees, field of view 33) |
| `label.py` | Adds titles, labels and speech bubbles to the expression sheets (Pillow, Inter font); `ROW_Y` and `BUBBLE_Y` move the rows for a wider-framed sheet |
| `look_glb.py` | `python look_glb.py -- a.glb b.glb out.jpg` renders glTF files side by side, to compare exports; `ROT=-35` turns each model for a three-quarter view |
| `export_glb.py` | `python export_glb.py bramble,flint,grum,ash,pip,tumble ../../assets/gnomes` exports the game copy: two skinned meshes (body about 12,000 triangles, face 476 with its shape keys), one material, colours baked into vertices. Rigid parts are skinned 100% to their bone; eyes, lids and parts marked `rk_keep` are never cut down; parts on the head keep four times the detail of the rest; no part is cut below 160 triangles, and the cut happens before solidify so thin shells keep both sides; a part's own `rk_weight` overrides the head weight (hair mass 2, plaits 3), and a look with long hair gets `HAIR_TRIS` more. About 460 KB a lad, 535 KB a lady |

How the head is built: skull, jaw, cheeks, nose and ears are one metaball, sized as they appear (`true_size`), so the head is one closed mesh; the eyes sit about a third inside it; the moustache is one tube from tip to tip laid on the upper lip in a lighter shade of the beard (styles curl, chevron, walrus, frizz in `STACHES`); accessories are placed on the head with `Gnome.onto()`; the pointed caps sit high enough, with the brim tipped up at the front, that the brows stay in sight when raised (`brow_ceiling()`). Glasses come as `shades` (Flint, smoked) or `specs` (Bramble, brass wire rims with no glass, since the game copy has no see-through parts).

How the ladies' hair is built (`build_hair()`): a scalp mass of small balls laid on the head with `onto()`, thinning towards a hairline that stays high across the forehead (`HAIR`, per style), then combed locks sunk into it as grooves, then the style: `plaits` (two braids over the shoulders, skinned from head to chest so a head turn bends them), `bun` (a coiled bun with two red-banded powder sticks through it) or `ponytail` (a high tail with a headband). `lashes` adds three short curved lashes at the outer corner of each eye; `lip_col` adds lips, a soft ring round the mouth with the same ten shape keys, driven together with the mouth. Extras for them: `hem` (scalloped coat hem), `apron`, `whistle`, and `satchel` now lays its strap on the coat, so it fits any girth.

Known limits: the game copy drops the cloth noise, bump, sheen, the glow on eye glints and lamp lenses, and moving eyelids (the sheets keep them); cloth has no folds; hands are mittens; hair is solid. See the quality bar in the character bible.
