"""Render the raw Redknock concept frames. Usage: python3 make_shots.py <shot> <outdir> [ss]"""
import sys, json, math, time, random
import numpy as np
from PIL import Image
from scenes import *

SHOT, OUT = sys.argv[1], sys.argv[2]
SS = float(sys.argv[3]) if len(sys.argv) > 3 else 1.5


def go(sc, w, h, pos, tgt, fov, name, marks=()):
    t0 = time.time()
    W, H = int(w * SS), int(h * SS)
    img, cam = render(sc, W, H, pos, tgt, fov)
    im = Image.fromarray(post(img, sc.theme)).resize((w, h), Image.LANCZOS)
    im.save(f'{OUT}/{name}_raw.png')
    pts = {k: project(cam, w, h, p) for k, p in marks}
    json.dump(pts, open(f'{OUT}/{name}_pts.json', 'w'))
    print(name, round(time.time() - t0, 1), 's', flush=True)


random.seed(7)
if SHOT == 'arena':
    sc = shot_arena('lantern')
    pos, t = game_cam()
    go(sc, 1280, 720, pos, t, GAME_CAM['fov'], 'arena')
elif SHOT == 'closeup':
    sc = shot_lineup('lantern')
    sc.lights.append(((6.0, 2.4, 8.0), srgb((255, 220, 180)) * 1.2, 3.0))
    pos, tgt = (6.0, 1.3, 9.75), (6.0, 0.72, 5.4)
    marks = [(f'g{x}', (x + 0.5, 1.95, 5.5)) for x in range(3, 9)]
    go(sc, 1280, 720, pos, tgt, 44, 'closeup', marks)
elif SHOT == 'blast':
    sc = shot_blast('lantern')
    pos, t = game_cam(target=(6.3, 0.0, 6.0), pitch=60, dist=12.5)
    go(sc, 1280, 720, pos, t, 33, 'blast', [('chain', (7.5, 0.9, 7.5)), ('g9', (9.5, 1.7, 7.5)), ('g3', (3.5, 1.7, 9.5))])
elif SHOT == 'cavein':
    sc = shot_cavein('lantern')
    pos, t = game_cam()
    go(sc, 1280, 720, pos, t, GAME_CAM['fov'], 'cavein')
elif SHOT == 'title':
    sc = shot_title('lantern')
    pos, t = game_cam(target=(6.5, 0.5, 6.6), pitch=40, dist=11.0)
    go(sc, 1280, 720, pos, t, 36, 'title', [('t', (6.5, 2.6, 4.0))])
elif SHOT.startswith('zone_'):
    z = SHOT[5:]
    sc = Scene(theme=THEMES[z])
    seeds = dict(lantern=5, moss=8, crystal=12, frost=15)
    base_board(sc, seed=seeds[z], barrel_p=0.5, keep={(3, 5), (9, 5), (6, 7), (5, 7)})
    if z == 'moss':  # twist: fewer pillars
        for (x, zz) in [(4, 4), (8, 6), (6, 2), (2, 6), (10, 4), (6, 8)]:
            sc.put(x, zz, EMPTY)
    gnome(sc, 3, 5, 0, P_RUN, face=math.pi / 2)
    gnome(sc, 9, 5, 2, P_WAVE, face=-0.5)
    knock(sc, 6, 7, 0.4)
    item(sc, 5, 7, 1, 0.3)
    sc.put(1, 7, DUST, p1=1.0)
    pos, t = game_cam()
    go(sc, 960, 540, pos, t, GAME_CAM['fov'], SHOT)
