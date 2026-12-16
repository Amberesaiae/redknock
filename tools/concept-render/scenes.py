"""Scene layouts and themes for the Redknock concept images."""
import math, random
import numpy as np
from rkrender import *


def v(*c):
    return np.array(c, float)


THEMES = {
    'lantern': dict(style='lantern', floorA=srgb((128, 100, 74)), floorB=srgb((114, 90, 66)), floorOut=srgb((70, 58, 48)),
                    rock=srgb((92, 82, 74)), pillar=srgb((108, 100, 92)), rubble=srgb((100, 88, 76)),
                    cap=srgb((196, 44, 38)), moss=srgb((90, 120, 60)), accent=srgb((255, 196, 110)), lamp=srgb((255, 196, 120)),
                    keyDir=v(-0.45, 1.0, 0.35), key=srgb((255, 220, 176)) * 1.35, sky=srgb((140, 132, 124)) * 0.42,
                    ground=srgb((120, 86, 56)) * 0.3, fog=0.03, fogStart=18, fogCol=srgb((34, 26, 20)),
                    exposure=1.0, bloom=0.45, gain=v(1.04, 1.0, 0.94), sat=1.02, lift=v(0.01, 0.008, 0.004), soft=8.0),
    'moss': dict(style='moss', floorA=srgb((128, 112, 82)), floorB=srgb((116, 102, 74)), floorOut=srgb((84, 86, 60)),
                 rock=srgb((122, 120, 108)), pillar=srgb((128, 124, 112)), rubble=srgb((118, 112, 98)),
                 cap=srgb((196, 44, 38)), moss=srgb((92, 136, 62)), accent=srgb((200, 240, 160)), lamp=srgb((255, 220, 160)),
                 keyDir=v(-0.3, 1.0, -0.25), key=srgb((255, 246, 226)) * 2.5, sky=srgb((170, 196, 210)) * 0.7,
                 ground=srgb((100, 120, 70)) * 0.35, fog=0.02, fogStart=18, fogCol=srgb((150, 170, 160)),
                 exposure=1.0, gain=v(0.99, 1.02, 0.98), sat=1.0, lift=v(0.0, 0.01, 0.01), soft=10.0),
    'crystal': dict(style='crystal', floorA=srgb((76, 78, 90)), floorB=srgb((68, 70, 82)), floorOut=srgb((46, 48, 60)),
                    rock=srgb((88, 90, 104)), pillar=srgb((92, 96, 112)), rubble=srgb((86, 86, 100)),
                    cap=srgb((196, 44, 38)), moss=srgb((80, 110, 90)), accent=srgb((90, 220, 230)), lamp=srgb((180, 240, 255)),
                    keyDir=v(0.35, 1.0, 0.25), key=srgb((190, 220, 255)) * 1.3, sky=srgb((90, 120, 150)) * 0.55,
                    ground=srgb((40, 70, 90)) * 0.4, fog=0.04, fogStart=15, fogCol=srgb((14, 24, 34)),
                    exposure=1.15, gain=v(0.94, 1.0, 1.06), sat=1.05, lift=v(0.0, 0.006, 0.012), soft=7.0),
    'frost': dict(style='frost', floorA=srgb((150, 158, 168)), floorB=srgb((138, 146, 158)), floorOut=srgb((170, 178, 190)),
                  rock=srgb((112, 118, 128)), pillar=srgb((118, 124, 136)), rubble=srgb((116, 120, 130)),
                  cap=srgb((196, 44, 38)), moss=srgb((90, 110, 80)), accent=srgb((160, 220, 255)), lamp=srgb((255, 214, 160)),
                  keyDir=v(0.4, 1.0, -0.3), key=srgb((235, 244, 255)) * 2.1, sky=srgb((170, 196, 226)) * 0.8,
                  ground=srgb((150, 170, 196)) * 0.4, fog=0.03, fogStart=16, fogCol=srgb((176, 192, 210)),
                  exposure=0.95, gain=v(0.97, 1.0, 1.04), sat=0.95, lift=v(0.01, 0.012, 0.018), soft=10.0),
}


def base_board(sc, seed=3, barrel_p=0.45, keep=(), pillars=True):
    rnd = random.Random(seed)
    th = sc.theme
    for x in range(13):
        for z in range(11):
            if x in (0, 12) or z in (0, 10):
                sc.put(x, z, WALL, p0=rnd.random() * 0.2, p1=rnd.random())
            elif pillars and x % 2 == 0 and z % 2 == 0:
                sc.put(x, z, PILLAR, p1=rnd.random())
    spawn = set()
    for (cx, cz) in [(1, 1), (11, 1), (1, 9), (11, 9)]:
        for dx, dz in [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)]:
            spawn.add((cx + dx, cz + dz))
    for x in range(1, 12):
        for z in range(1, 10):
            if sc.get(x, z) == EMPTY and (x, z) not in spawn and (x, z) not in keep and rnd.random() < barrel_p:
                sc.put(x, z, BARREL, p1=rnd.random())
    # surroundings: lantern posts on the far side, heaps behind, low rail on near side
    for x in range(-4, 17):
        for z in range(-5, 16):
            if 0 <= x <= 12 and 0 <= z <= 10:
                continue
            far = z < 0
            sideL = x < 0
            sideR = x > 12
            near = z > 10
            dist = max(-z if far else 0, -x if sideL else 0, x - 12 if sideR else 0, z - 10 if near else 0)
            if near:
                if dist == 1 and 0 <= x <= 12:
                    sc.put(x, z, RAIL, p0=0)
                continue
            if dist == 1:
                if (far and x % 3 == 1) or ((sideL or sideR) and z % 3 == 1 and z <= 10):
                    sc.put(x, z, LANTERN)
                    # lamp position: post center + (0,1.3,0.33) local
                    sc.lights.append(((x + 0.5, 1.3, z + 0.83), th['lamp'] * 1.3, 1.9))
                continue
            h = 0.9 + 0.35 * dist + rnd.random() * 0.5
            sc.put(x, z, HEAP, p0=min(h, 2.5), p1=rnd.random())
    sc.ymax = 2.7


GAME_CAM = dict(target=(6.5, 0.0, 5.9), pitch=66.0, dist=19.5, fov=33.0)


def game_cam(target=None, pitch=None, dist=None, yaw=0.0):
    t = np.array(target or GAME_CAM['target'], float)
    p = math.radians(pitch or GAME_CAM['pitch'])
    d = dist or GAME_CAM['dist']
    pos = t + d * np.array([math.sin(math.radians(yaw)) * math.cos(p), math.sin(p), math.cos(p) * math.cos(math.radians(yaw))])
    return pos, t


def gnome(sc, x, z, coat, pose=P_IDLE, face=0.0, sq=1.0, ox=0.0, oz=0.0, squint=0):
    sc.put(x, z, GNOME, p0=pose, p1=face, p2=coat, p3=sq, p4=ox, p5=oz, p6=squint)


def flame_cross(sc, cx, cz, rng, seed=0):
    """Fill flame cells from a knock at (cx,cz) with reach rng, stopping at pillars/walls, breaking barrels."""
    cells = {}
    cells[(cx, cz)] = 1 << 8
    for bit, (dx, dz) in enumerate([(1, 0), (-1, 0), (0, 1), (0, -1)]):
        cells[(cx, cz)] |= 1 << bit
        opp = {0: 1, 1: 0, 2: 3, 3: 2}[bit]
        for k in range(1, rng + 1):
            x, z = cx + dx * k, cz + dz * k
            t = sc.get(x, z)
            if t in (WALL, PILLAR):
                # previous cell becomes a tip
                px, pz = cx + dx * (k - 1), cz + dz * (k - 1)
                if (px, pz) != (cx, cz):
                    cells[(px, pz)] |= 1 << (bit + 4)
                break
            if t == BARREL:
                sc.put(x, z, DEBRIS, p0=0.55, p1=random.random())
                px, pz = cx + dx * (k - 1), cz + dz * (k - 1)
                if (px, pz) != (cx, cz):
                    cells[(px, pz)] |= 1 << (bit + 4)
                break
            m = cells.get((x, z), 0)
            m |= (1 << opp) | (1 << bit)
            if k == rng:
                m &= ~(1 << bit)
                m |= (1 << (opp + 4)) if False else 0
            cells[(x, z)] = m
    for (x, z), m in cells.items():
        sc.put(x, z, FLAME, p0=m, p2=random.random())
        sc.lights.append(((x + 0.5, 0.45, z + 0.5), srgb((255, 140, 50)) * (2.2 if m >> 8 & 1 else 0.9), 1.3))


def knock(sc, x, z, pulse=0.0):
    sc.put(x, z, KNOCK, p0=pulse)
    sc.lights.append(((x + 0.58, 0.8, z + 0.52), srgb((255, 170, 80)) * 0.7, 0.5))


def item(sc, x, z, kind, bob=0.0):
    sc.put(x, z, ITEM, p0=kind, p1=bob)
    col = [srgb((255, 214, 90)), srgb((90, 230, 215)), srgb((140, 230, 110))][kind]
    sc.lights.append(((x + 0.5, 0.4, z + 0.5), col * 0.5, 0.6))


def danger(sc, cx, cz, rng, amt=1.0):
    for dx, dz in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
        for k in range(1, rng + 1):
            x, z = cx + dx * k, cz + dz * k
            t = sc.get(x, z)
            if t in (WALL, PILLAR):
                break
            sc.danger[x - sc.x0, z - sc.z0] = amt
            if t == BARREL:
                break
    sc.danger[cx - sc.x0, cz - sc.z0] = amt


# ---------------------------------------------------------------- the shots

def shot_arena(theme='lantern', seed=5, dressing=True):
    sc = Scene(theme=THEMES[theme])
    keep = {(3, 7), (4, 7), (9, 3), (5, 5), (10, 8), (5, 3), (7, 7), (3, 3), (7, 1), (1, 5), (11, 6), (7, 9), (9, 5),
            (8, 5), (10, 5), (9, 4), (9, 6), (9, 7), (6, 3), (4, 3), (5, 4), (5, 2), (5, 1), (6, 5), (7, 5), (2, 7), (3, 6), (3, 8)}
    base_board(sc, seed=seed, barrel_p=0.5, keep=keep)
    gnome(sc, 3, 7, 0, P_RUN, face=math.pi / 2, ox=0.05)
    gnome(sc, 9, 3, 1, P_IDLE, face=-0.6)
    gnome(sc, 6, 5, 2, P_RUN, face=-math.pi / 2, ox=-0.08)
    gnome(sc, 10, 8, 3, P_WAVE, face=0.4)
    knock(sc, 5, 3, 0.8)
    knock(sc, 7, 7, 0.0)
    danger(sc, 5, 3, 2, 1.0)
    item(sc, 3, 3, 1, 0.5)
    item(sc, 7, 1, 0, 0.0)
    item(sc, 1, 5, 2, 0.8)
    sc.put(11, 6, DUST, p1=2.6)
    sc.put(7, 9, DUST, p1=-0.4)
    flame_cross(sc, 9, 5, 2)
    return sc


def shot_blast(theme='lantern'):
    sc = Scene(theme=THEMES[theme])
    keep = {(5, 5), (6, 5), (7, 5), (5, 4), (5, 3), (5, 6), (7, 6), (7, 7), (3, 5), (2, 5), (9, 7), (1, 7)}
    base_board(sc, seed=11, barrel_p=0.62, keep=keep)
    for c in [(4, 5), (8, 5), (5, 2), (5, 7), (7, 3), (7, 8), (6, 7)]:
        if sc.get(*c) == EMPTY:
            sc.put(*c, BARREL, p1=random.random())
    random.seed(4)
    flame_cross(sc, 5, 5, 3)
    flame_cross(sc, 7, 5, 3)
    knock(sc, 7, 7, 0.9)  # next in the chain
    gnome(sc, 1, 7, 0, P_RUN, face=-math.pi / 2)
    gnome(sc, 9, 7, 2, P_SHIVER, face=-1.2, sq=0.94)
    gnome(sc, 3, 9, 1, P_CHEER, face=0.6)
    danger(sc, 7, 7, 3, 1.0)
    return sc


def shot_cavein(theme='lantern'):
    sc = Scene(theme=THEMES[theme])
    base_board(sc, seed=21, barrel_p=0.18, keep={(6, 5), (4, 5), (8, 3), (7, 7)})
    rnd = random.Random(2)
    # spiral order of interior cells from the edge inward
    order = []
    x0, z0, x1, z1 = 1, 1, 11, 9
    while x0 <= x1 and z0 <= z1:
        for x in range(x0, x1 + 1): order.append((x, z0))
        for z in range(z0 + 1, z1 + 1): order.append((x1, z))
        if z0 < z1:
            for x in range(x1 - 1, x0 - 1, -1): order.append((x, z1))
        if x0 < x1:
            for z in range(z1 - 1, z0, -1): order.append((x0, z))
        x0 += 1; z0 += 1; x1 -= 1; z1 -= 1
    order = [c for c in order if sc.get(*c) != PILLAR]
    fallen = 30
    for c in order[:fallen]:
        sc.put(*c, HEAP, p0=0.85 + rnd.random() * 0.15, p1=rnd.random())
    for i, c in enumerate(order[fallen:fallen + 3]):
        sc.put(*c, ROCKFALL, p0=[0.35, 1.0, 1.7][i], p1=rnd.random())
        sc.warn[c[0] - sc.x0, c[1] - sc.z0] = [1.0, 0.85, 0.7][i]
    for i, c in enumerate(order[fallen + 3:fallen + 7]):
        sc.warn[c[0] - sc.x0, c[1] - sc.z0] = 0.45 - 0.08 * i
    for c in order[fallen:fallen + 7]:
        sc.lights.append(((c[0] + 0.5, 0.25, c[1] + 0.5), srgb((255, 90, 30)) * 1.1, 0.8))
    gnome(sc, 6, 5, 0, P_SHIVER, face=0.3)
    gnome(sc, 4, 5, 2, P_RUN, face=math.pi / 2)
    knock(sc, 7, 7, 0.4)
    sc.put(8, 3, DUST, p1=0.8)
    # lanterns flicker red-orange at the finale
    sc.lights = [(p, c * np.array([1.2, 0.75, 0.6]), r) for (p, c, r) in sc.lights]
    return sc


def shot_lineup(theme='lantern'):
    """Close-up stage: a short row of gnomes in poses, a pillar and barrels behind."""
    sc = Scene(theme=THEMES[theme])
    base_board(sc, seed=9, barrel_p=0.0)
    for c in [(4, 6), (6, 6), (8, 6), (4, 8), (6, 8), (8, 8), (2, 6), (2, 8), (10, 6), (10, 8)]:
        sc.put(*c, EMPTY)
    for c in [(3, 4), (5, 4), (8, 4), (9, 3), (2, 5), (10, 7), (1, 8)]:
        sc.put(*c, BARREL, p1=random.random())
    gnome(sc, 3, 5, 0, P_CHEER, face=0.15, sq=1.0)
    gnome(sc, 4, 5, 2, P_GIGGLE, face=0.0, squint=1)
    gnome(sc, 5, 5, 1, P_WAVE, face=-0.15)
    gnome(sc, 6, 5, 3, P_SHIVER, face=-0.2, sq=0.95)
    gnome(sc, 7, 5, 0, P_BOW, face=-0.3)
    gnome(sc, 8, 5, 2, P_SULK, face=-0.4)
    knock(sc, 6, 4, 0.3)
    sc.put(7, 4, DUST, p1=0.3)
    item(sc, 2, 6, 1, 0.3)
    return sc


def shot_title(theme='lantern'):
    sc = Scene(theme=THEMES[theme])
    base_board(sc, seed=31, barrel_p=0.4, keep={(x, z) for x in range(3, 10) for z in (7, 8, 9)})
    for c in [(4, 8), (6, 8), (8, 8)]:
        sc.put(*c, EMPTY)
    for i, (x, pose, coat) in enumerate([(4, P_WAVE, 1), (5, P_CHEER, 0), (6, P_CHEER, 2), (7, P_GIGGLE, 3), (8, P_WAVE, 0)]):
        gnome(sc, x, 7, coat, pose, face=(6 - x) * 0.12, squint=1 if pose == P_GIGGLE else 0)
    knock(sc, 6, 8, 0.5)
    item(sc, 4, 8, 0, 0.3)
    item(sc, 8, 8, 1, 0.6)
    return sc
