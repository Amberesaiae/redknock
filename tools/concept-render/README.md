# Concept renderer (preview only)

The small CPU renderer that made the images in [docs/concepts](../../docs/concepts/README.md). It is not part of the game: the game uses three.js.

- `rkrender.py`: numpy ray marcher over signed-distance shapes, one object per grid cell; soft shadows, ambient occlusion, hemisphere and point lights, fog, bloom, ACES tone mapping.
- `scenes.py`: zone themes and the scenes (arena, close-up, blast, cave-in, line-up, title).
- `make_shots.py`: `python3 make_shots.py <shot> <outdir> [supersample]` writes `<shot>_raw.png` and screen points for labels.
- `compose.py`: `python3 compose.py <rawdir> <outdir>` adds the HUD, labels and callouts with Pillow, using the Inter font.

Needs Python 3, numpy and Pillow. One 1280×720 frame takes about 40 seconds on 4 CPU cores at supersample 1.5.
