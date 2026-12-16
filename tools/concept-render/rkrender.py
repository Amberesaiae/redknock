"""Redknock concept preview renderer.

A small signed-distance-field ray marcher written for concept images only.
The game itself will use three.js with the same lighting recipe (key light
with soft shadows, hemisphere fill, AO, ACES tone mapping, bloom on emitters).

Everything here is made from simple shapes in code: no outside art.
"""
import math
import numpy as np

# ---------------------------------------------------------------- noise

def _hash(ix, iy, iz):
    h = (ix.astype(np.int64) * 73856093) ^ (iy.astype(np.int64) * 19349663) ^ (iz.astype(np.int64) * 83492791)
    h = (h ^ (h >> 13)) * 1274126177
    h = h ^ (h >> 16)
    return (h & 0xFFFF).astype(np.float64) / 65535.0


def vnoise(x, y, z):
    fx, fy, fz = np.floor(x), np.floor(y), np.floor(z)
    ux, uy, uz = x - fx, y - fy, z - fz
    ux = ux * ux * (3 - 2 * ux); uy = uy * uy * (3 - 2 * uy); uz = uz * uz * (3 - 2 * uz)
    ix, iy, iz = fx.astype(np.int64), fy.astype(np.int64), fz.astype(np.int64)
    def c(a, b, cc):
        return _hash(ix + a, iy + b, iz + cc)
    x00 = c(0, 0, 0) * (1 - ux) + c(1, 0, 0) * ux
    x10 = c(0, 1, 0) * (1 - ux) + c(1, 1, 0) * ux
    x01 = c(0, 0, 1) * (1 - ux) + c(1, 0, 1) * ux
    x11 = c(0, 1, 1) * (1 - ux) + c(1, 1, 1) * ux
    y0 = x00 * (1 - uy) + x10 * uy
    y1 = x01 * (1 - uy) + x11 * uy
    return y0 * (1 - uz) + y1 * uz


def fbm(x, y, z, oct=3):
    s, a, f = 0.0, 0.5, 1.0
    for _ in range(oct):
        s = s + a * vnoise(x * f, y * f, z * f)
        f *= 2.03; a *= 0.5
    return s / (1 - 0.5 ** oct)

# ---------------------------------------------------------------- primitives
sq = np.sqrt

def sph(x, y, z, cx, cy, cz, r):
    return sq((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - r


def ell(x, y, z, cx, cy, cz, rx, ry, rz):
    px, py, pz = (x - cx) / rx, (y - cy) / ry, (z - cz) / rz
    k0 = sq(px * px + py * py + pz * pz)
    k1 = sq((px / rx) ** 2 + (py / ry) ** 2 + (pz / rz) ** 2)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def rbox(x, y, z, cx, cy, cz, bx, by, bz, r):
    qx = np.abs(x - cx) - bx + r
    qy = np.abs(y - cy) - by + r
    qz = np.abs(z - cz) - bz + r
    o = sq(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2)
    return o + np.minimum(np.maximum(np.maximum(qx, qy), qz), 0) - r


def capsule(x, y, z, a, b, r):
    pax, pay, paz = x - a[0], y - a[1], z - a[2]
    bax, bay, baz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
    h = np.clip((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz + 1e-9), 0, 1)
    return sq((pax - bax * h) ** 2 + (pay - bay * h) ** 2 + (paz - baz * h) ** 2) - r


def cyl(x, y, z, cx, cz, r, y0, y1, rr=0.02):
    dr = sq((x - cx) ** 2 + (z - cz) ** 2) - r + rr
    dy = np.abs(y - (y0 + y1) * 0.5) - (y1 - y0) * 0.5 + rr
    return np.minimum(np.maximum(dr, dy), 0) + sq(np.maximum(dr, 0) ** 2 + np.maximum(dy, 0) ** 2) - rr


def torus(x, y, z, cx, cy, cz, R, r):
    q = sq((x - cx) ** 2 + (z - cz) ** 2) - R
    return sq(q * q + (y - cy) ** 2) - r


def roundcone(x, y, z, cx, cy, cz, r1, r2, h):
    qx = sq((x - cx) ** 2 + (z - cz) ** 2)
    qy = y - cy
    b = (r1 - r2) / h
    a = math.sqrt(1 - b * b)
    k = -b * qx + a * qy
    d1 = sq(qx * qx + qy * qy) - r1
    d2 = sq(qx * qx + (qy - h) ** 2) - r2
    d3 = qx * a + qy * b - r1
    return np.where(k < 0, d1, np.where(k > a * h, d2, d3))


def octa(x, y, z, cx, cy, cz, s):
    return (np.abs(x - cx) + np.abs(y - cy) + np.abs(z - cz) - s) * 0.57735


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def roty(x, z, ang):
    c, s = np.cos(ang), np.sin(ang)
    return c * x + s * z, -s * x + c * z

# ---------------------------------------------------------------- cell types
EMPTY, WALL, PILLAR, BARREL, KNOCK, GNOME, DUST, ITEM, FLAME, LANTERN, ROCKFALL, HEAP, DEBRIS, RAIL = range(14)

# materials
(M_FLOOR, M_WALL, M_PILLAR, M_WOOD, M_HOOP, M_KNOCK, M_FUSE, M_SPARK, M_COAT, M_SKIN, M_BEARD, M_CAP,
 M_EYE, M_BOOT, M_FUR, M_GEM, M_FLAME, M_GLASS, M_TIMBER, M_IRON, M_MOSS, M_SHROOM, M_CRYSTAL, M_RUBBLE,
 M_ICE, M_ORE, M_CHEEK, M_PLINTH, M_SNOW, M_STEM, M_BELT, M_WHITE, M_PUFF) = range(33)

BIG = 9.0

# poses
P_IDLE, P_CHEER, P_WAVE, P_SHIVER, P_BOW, P_SULK, P_GIGGLE, P_RUN = range(8)


def t_wall(x, y, z, prm, th):
    h = 0.92 + 0.25 * prm[:, 0]
    d = rbox(x, y, z, 0, h * 0.5, 0, 0.5, h * 0.5, 0.5, 0.09)
    n = fbm(x * 2.6 + prm[:, 1] * 7, y * 2.6, z * 2.6, 2)
    d = d - 0.12 * n
    parts = [(d * 0.8, M_WALL)]
    if th['style'] == 'frost':
        parts.append((rbox(x, y, z, 0, h + 0.02, 0, 0.47, 0.06, 0.47, 0.05) - 0.03 * n, M_SNOW))
    if th['style'] == 'moss':
        parts.append((ell(x, y, z, 0.05, h - 0.02, 0, 0.46, 0.1, 0.46) - 0.04 * n, M_MOSS))
    return parts


def t_pillar(x, y, z, prm, th):
    st = th['style']
    n = vnoise(x * 4 + prm[:, 1] * 5.3, y * 4, z * 4)
    if st == 'crystal':
        d = rbox(x, y, z, 0, 0.5, 0, 0.44, 0.5, 0.44, 0.12) - 0.04 * n
        c1 = roundcone(x, y, z, 0.12, 0.85, 0.05, 0.11, 0.015, 0.5)
        c2 = roundcone(x, y, z, -0.14, 0.85, -0.1, 0.08, 0.01, 0.36)
        c3 = roundcone(x, y, z, -0.05, 0.85, 0.18, 0.07, 0.01, 0.28)
        return [(d * 0.8, M_PILLAR), (np.minimum(np.minimum(c1, c2), c3), M_CRYSTAL)]
    if st == 'lantern':
        d = rbox(x, y, z, 0, 0.5, 0, 0.44, 0.5, 0.44, 0.12) - 0.07 * n
        band = rbox(x, y, z, 0, 0.18, 0, 0.47, 0.05, 0.47, 0.02)
        return [(d * 0.8, M_PILLAR), (band, M_TIMBER)]
    if st == 'frost':
        d = rbox(x, y, z, 0, 0.47, 0, 0.44, 0.47, 0.44, 0.1) - 0.05 * n
        snow = ell(x, y, z, 0, 0.92, 0, 0.46, 0.14, 0.46) - 0.03 * n
        return [(d * 0.8, M_PILLAR), (snow, M_SNOW)]
    # moss
    d = rbox(x, y, z, 0, 0.45, 0, 0.44, 0.45, 0.44, 0.12) - 0.06 * n
    moss = ell(x, y, z, 0, 0.88, 0, 0.44, 0.12, 0.44) - 0.05 * n
    return [(d * 0.8, M_PILLAR), (moss, M_MOSS)]


def t_barrel(x, y, z, prm, th):
    st = th['style']
    if st == 'moss':  # mushroom
        stem = cyl(x, y, z, 0, 0, 0.16, 0, 0.5, 0.06)
        capd = ell(x, y, z, 0, 0.5, 0, 0.42, 0.26, 0.42)
        capd = np.maximum(capd, -(y - 0.42))
        return [(stem, M_STEM), (capd, M_SHROOM)]
    if st == 'crystal':  # geode boulder
        n = vnoise(x * 5 + prm[:, 1] * 3, y * 5, z * 5)
        b = ell(x, y, z, 0, 0.3, 0, 0.4, 0.32, 0.38) - 0.04 * n
        c = roundcone(x, y, z, 0.08, 0.45, 0.02, 0.07, 0.01, 0.32)
        c = np.minimum(c, roundcone(x, y, z, -0.12, 0.42, 0.1, 0.05, 0.01, 0.22))
        return [(b * 0.8, M_RUBBLE), (c, M_CRYSTAL)]
    if st == 'frost':  # ice block with snow
        b = rbox(x, y, z, 0, 0.36, 0, 0.36, 0.36, 0.36, 0.08)
        s = ell(x, y, z, 0, 0.72, 0, 0.36, 0.08, 0.36)
        return [(b, M_ICE), (s, M_SNOW)]
    # wooden ore barrel
    r = 0.33 + 0.045 * np.sin(np.pi * np.clip(y / 0.8, 0, 1))
    ang = prm[:, 1] * 6.0
    dr = sq(x * x + z * z) - r
    dy = np.abs(y - 0.4) - 0.4
    body = np.minimum(np.maximum(dr, dy), 0) + sq(np.maximum(dr, 0) ** 2 + np.maximum(dy, 0) ** 2)
    hoops = np.minimum(torus(x, y, z, 0, 0.16, 0, 0.345, 0.022), torus(x, y, z, 0, 0.64, 0, 0.345, 0.022))
    ore = sph(x, y, z, 0.08 * np.cos(ang), 0.76, 0.08 * np.sin(ang), 0.07) - 0.02 * vnoise(x * 20, y * 20, z * 20)
    return [(body - 0.01, M_WOOD), (hoops, M_HOOP), (ore, M_ORE)]


def t_knock(x, y, z, prm, th):
    s = 1.0 + 0.06 * prm[:, 0]  # pulse
    body = ell(x, y, z, 0, 0.31 * s, 0, 0.3 * s, 0.3 / s, 0.3 * s)
    band = cyl(x, y, z, 0, 0, 0.09, 0.56, 0.64, 0.02)
    fuse = capsule(x, y, z, (0, 0.62, 0), (0.07, 0.76, 0.02), 0.018)
    spark = sph(x, y, z, 0.075, 0.79, 0.02, 0.055)
    return [(body, M_KNOCK), (band, M_IRON), (fuse, M_FUSE), (spark, M_SPARK)]


def gnome_parts(x, y, z, prm):
    """Gnome built from simple shapes. prm: 0 pose,1 facing,2 coat idx,3 squash,4 ox,5 oz,6 eyes(0 open,1 squint)."""
    pose = prm[:, 0]
    x = x - prm[:, 4]; z = z - prm[:, 5]
    x, z = roty(x, z, prm[:, 1])
    sqf = prm[:, 3]
    y = y / sqf
    # bow / sulk: tilt upper body forward around pivot
    tilt = np.where(pose == P_BOW, 0.55, np.where(pose == P_SULK, 0.18, np.where(pose == P_GIGGLE, -0.12, 0.0)))
    shiv = 0.0
    x = x + shiv
    piv = 0.12
    c, s = np.cos(tilt), np.sin(tilt)
    yy = np.where(y > piv, piv + (y - piv) * c - z * s, y)
    zz = np.where(y > piv, (y - piv) * s + z * c, z)
    y, z = yy, zz
    body = ell(x, y, z, 0, 0.34, 0, 0.27, 0.3, 0.25)
    belt = np.maximum(ell(x, y, z, 0, 0.34, 0, 0.285, 0.31, 0.265), np.abs(y - 0.3) - 0.035)
    head = sph(x, y, z, 0, 0.68, 0.02, 0.175)
    nose = sph(x, y, z, 0, 0.665, 0.2, 0.062)
    beard = ell(x, y, z, 0, 0.56, 0.12, 0.17, 0.19, 0.11)
    beard = smin(beard, ell(x, y, z, 0, 0.47, 0.13, 0.1, 0.12, 0.07), 0.05)
    squint = prm[:, 6]
    ery = np.where(squint > 0.5, 0.012, 0.034)
    eyes = np.minimum(ell(x, y, z, 0.068, 0.722, 0.16, 0.03, ery, 0.022), ell(x, y, z, -0.068, 0.722, 0.16, 0.03, ery, 0.022))
    cheeks = np.minimum(sph(x, y, z, 0.11, 0.665, 0.12, 0.045), sph(x, y, z, -0.11, 0.665, 0.12, 0.045))
    # cap: round cone with bend (shear) toward back
    yc = y - 0.76
    bend = np.where(pose == P_CHEER, 0.5, np.where(pose == P_BOW, 0.25, 0.9)) * np.clip(yc, 0, 1) ** 2
    capd = roundcone(x + 0.0, y, z + bend, 0, 0.78, -0.01, 0.2, 0.03, 0.62) * 0.7
    brim = torus(x, y, z, 0, 0.8, -0.01, 0.165, 0.04)
    # arms by pose
    sh = 0.21
    ls = (sh, 0.47, 0.0); rs = (-sh, 0.47, 0.0)
    lh = np.where(pose[:, None] == P_CHEER, [[0.34, 0.86, 0.02]],
         np.where(pose[:, None] == P_WAVE, [[0.33, 0.84, 0.05]],
         np.where(pose[:, None] == P_SHIVER, [[0.1, 0.42, 0.2]],
         np.where(pose[:, None] == P_GIGGLE, [[0.08, 0.58, 0.2]],
         np.where(pose[:, None] == P_RUN, [[0.3, 0.33, 0.16]], [[0.3, 0.24, 0.05]])))))
    rh = np.where(pose[:, None] == P_CHEER, [[-0.34, 0.86, 0.02]],
         np.where(pose[:, None] == P_SHIVER, [[-0.1, 0.42, 0.2]],
         np.where(pose[:, None] == P_GIGGLE, [[-0.08, 0.58, 0.2]],
         np.where(pose[:, None] == P_RUN, [[-0.3, 0.33, -0.16]], [[-0.3, 0.24, 0.05]]))))
    arml = capsule(x, y, z, ls, (lh[:, 0], lh[:, 1], lh[:, 2]), 0.058)
    armr = capsule(x, y, z, rs, (rh[:, 0], rh[:, 1], rh[:, 2]), 0.058)
    hands = np.minimum(sph(x, y, z, lh[:, 0], lh[:, 1], lh[:, 2], 0.065), sph(x, y, z, rh[:, 0], rh[:, 1], rh[:, 2], 0.065))
    fz = np.where(pose == P_RUN, 0.08, 0.0)
    boots = np.minimum(ell(x, yy if False else y, z, 0.1, 0.06, 0.05 + fz, 0.085, 0.065, 0.12),
                       ell(x, y, z, -0.1, 0.06, 0.05 - fz, 0.085, 0.065, 0.12))
    coat = smin(body, np.minimum(arml, armr), 0.04)
    return [(coat * sqf, M_COAT), (belt * sqf, M_BELT), (head * sqf, M_SKIN), (nose * sqf, M_SKIN),
            (beard * sqf, M_BEARD), (eyes * sqf, M_EYE), (cheeks * sqf, M_CHEEK), (capd * sqf, M_CAP),
            (brim * sqf, M_CAP), (hands * sqf, M_SKIN), (boots * sqf, M_BOOT)]


def t_gnome(x, y, z, prm, th):
    sc = np.where(prm[:, 7] > 0, prm[:, 7], 1.22)
    parts = gnome_parts(x / sc, y / sc, z / sc, prm / np.c_[np.ones((len(sc), 4)), sc, sc, np.ones((len(sc), 2))])
    return [(d * sc, m) for d, m in parts]


def t_dust(x, y, z, prm, th):
    x2, z2 = roty(x - prm[:, 4], z - prm[:, 5], prm[:, 1])
    n = vnoise(x2 * 9, y * 9, z2 * 9)
    b = ell(x2, y, z2, 0, 0.27, 0, 0.3, 0.25, 0.28) - 0.045 * n
    ew = np.minimum(sph(x2, y, z2, 0.1, 0.36, 0.22, 0.07), sph(x2, y, z2, -0.1, 0.36, 0.22, 0.07))
    ep = np.minimum(sph(x2, y, z2, 0.1, 0.36, 0.28, 0.035), sph(x2, y, z2, -0.1, 0.36, 0.28, 0.035))
    feet = np.minimum(sph(x2, y, z2, 0.13, 0.04, 0.08, 0.06), sph(x2, y, z2, -0.13, 0.04, 0.08, 0.06))
    return [(b * 0.75, M_FUR), (ew, M_WHITE), (ep, M_EYE), (feet, M_FUR)]


def t_item(x, y, z, prm, th):
    bob = 0.36 + 0.05 * prm[:, 1]
    x2, z2 = roty(x, z, 0.6)
    g = octa(x2, (y - bob) * 0.8 + bob, z2, 0, bob, 0, 0.17)
    pl = cyl(x, y, z, 0, 0, 0.3, 0, 0.05, 0.02)
    return [(g, M_GEM), (pl, M_PLINTH)]


def t_flame(x, y, z, prm, th):
    m = prm[:, 0].astype(np.int64)
    n = vnoise(x * 7 + 11, y * 7, z * 7 + prm[:, 2] * 3)
    r = 0.2 + 0.06 * n
    cy = 0.3
    d = np.full(x.shape, BIG)
    for bit, (dx, dz) in enumerate([(1, 0), (-1, 0), (0, 1), (0, -1)]):
        on = (m >> bit) & 1
        ln = np.where(((m >> (bit + 4)) & 1) == 1, 0.25, 0.62)
        dd = capsule(x, y, z, (0, cy, 0), (dx * ln, cy, dz * ln), r)
        d = np.where(on == 1, np.minimum(d, dd), d)
    center = (m >> 8) & 1
    d = np.where(center == 1, np.minimum(d, sph(x, y, z, 0, cy + 0.05, 0, 0.36 + 0.05 * n)), d)
    return [(d * 0.8, M_FLAME)]


def t_lantern(x, y, z, prm, th):
    post = cyl(x, y, z, 0, 0, 0.07, 0, 1.55, 0.02)
    bar = rbox(x, y, z, 0.0, 1.5, 0.18, 0.04, 0.035, 0.2, 0.01)
    lamp = rbox(x, y, z, 0.0, 1.3, 0.33, 0.07, 0.1, 0.07, 0.02)
    frame = np.maximum(rbox(x, y, z, 0.0, 1.3, 0.33, 0.085, 0.115, 0.085, 0.015), -rbox(x, y, z, 0.0, 1.3, 0.33, 0.07, 0.2, 0.07, 0.0))
    frame = np.maximum(frame, -rbox(x, y, z, 0.0, 1.3, 0.33, 0.2, 0.09, 0.06, 0.0))
    frame = np.maximum(frame, -rbox(x, y, z, 0.0, 1.3, 0.33, 0.06, 0.09, 0.2, 0.0))
    top = roundcone(x, y, z, 0, 1.41, 0.33, 0.09, 0.02, 0.08)
    return [(post, M_TIMBER), (bar, M_TIMBER), (lamp, M_GLASS), (frame, M_IRON), (top, M_IRON)]


def t_rockfall(x, y, z, prm, th):
    h = prm[:, 0]
    n = vnoise(x * 3.7 + prm[:, 1] * 9, y * 3.7, z * 3.7)
    d = rbox(x, y, z, 0, h + 0.42, 0, 0.42, 0.4, 0.42, 0.14) - 0.08 * n
    return [(d * 0.75, M_RUBBLE)]


def t_heap(x, y, z, prm, th):
    h = prm[:, 0]
    n = fbm(x * 1.6 + prm[:, 1] * 4, y * 1.6, z * 1.6, 2)
    d = rbox(x, y, z, 0, h * 0.5, 0, 0.55, h * 0.5, 0.55, 0.25) - 0.22 * n
    parts = [(d * 0.6, M_WALL)]
    if th['style'] == 'frost':
        parts.append(((y - (h - 0.08 + 0.15 * n)) * 0.6 + np.maximum(d, 0) * 2.0 - 0.0 + np.where(y > h * 0.75, 0, 1.0), M_SNOW))
    return parts


def t_debris(x, y, z, prm, th):
    """A barrel caught in a blast: chunks flying out, a dust puff, ore glints."""
    k = prm[:, 0]  # 0..1 progress
    parts = []
    d = np.full(x.shape, BIG)
    for i in range(7):
        a = i * 0.9 + prm[:, 1] * 3
        rr = 0.12 + 0.3 * k
        cx, cz = rr * np.cos(a), rr * np.sin(a)
        cy = 0.18 + 0.5 * k * (0.6 + 0.4 * math.sin(i * 1.7)) + 0.05 * i % 0.2
        xx, zz = roty(x - cx, z - cz, a * 2)
        d = np.minimum(d, rbox(xx, y, zz, 0, cy, 0, 0.11, 0.035, 0.06, 0.01))
    parts.append((d, M_WOOD))
    puff = sph(x, y, z, 0, 0.22, 0, 0.1 + 0.2 * k) - 0.06 * vnoise(x * 6, y * 6, z * 6)
    parts.append((puff * 0.8, M_PUFF))
    ore = np.minimum(sph(x, y, z, 0.15, 0.55 + 0.2 * k, -0.1, 0.04), sph(x, y, z, -0.2, 0.4 + 0.3 * k, 0.12, 0.035))
    parts.append((ore, M_ORE))
    return parts


def t_rail(x, y, z, prm, th):
    # low timber rail along near side
    ax = prm[:, 0]  # 0 along x, 1 along z
    xx = np.where(ax > 0.5, z, x); zz = np.where(ax > 0.5, x, z)
    beam = rbox(xx, y, zz, 0, 0.42, 0, 0.5, 0.05, 0.06, 0.02)
    post = rbox(xx, y, zz, 0, 0.24, 0, 0.07, 0.24, 0.07, 0.02)
    return [(beam, M_TIMBER), (post, M_TIMBER)]


TYPEFN = {WALL: t_wall, PILLAR: t_pillar, BARREL: t_barrel, KNOCK: t_knock, GNOME: t_gnome, DUST: t_dust,
          ITEM: t_item, FLAME: t_flame, LANTERN: t_lantern, ROCKFALL: t_rockfall, HEAP: t_heap,
          DEBRIS: t_debris, RAIL: t_rail}

# ---------------------------------------------------------------- scene


class Scene:
    def __init__(self, x0=-5, x1=18, z0=-6, z1=17, theme=None):
        self.x0, self.z0 = x0, z0
        self.W, self.D = x1 - x0, z1 - z0
        self.T = np.zeros((self.W, self.D), np.int64)
        self.P = np.zeros((self.W, self.D, 8))
        self.warn = np.zeros((self.W, self.D))
        self.danger = np.zeros((self.W, self.D))
        self.theme = theme
        self.lights = []  # (pos, color, radius)
        self.ymax = 2.6

    def put(self, cx, cz, typ, **kw):
        i, j = cx - self.x0, cz - self.z0
        if 0 <= i < self.W and 0 <= j < self.D:
            self.T[i, j] = typ
            p = np.zeros(8)
            for k, v in kw.items():
                p[int(k[1:])] = v
            self.P[i, j] = p

    def get(self, cx, cz):
        i, j = cx - self.x0, cz - self.z0
        if 0 <= i < self.W and 0 <= j < self.D:
            return self.T[i, j]
        return EMPTY

    def lookup(self, ix, iz):
        i = ix - self.x0; j = iz - self.z0
        ok = (i >= 0) & (i < self.W) & (j >= 0) & (j < self.D)
        ic = np.clip(i, 0, self.W - 1); jc = np.clip(j, 0, self.D - 1)
        typ = np.where(ok, self.T[ic, jc], EMPTY)
        return typ, self.P[ic, jc], ok, ic, jc

    def cell_sdf(self, x, y, z, typ, prm):
        d = np.full(x.shape, BIG)
        for t in np.unique(typ):
            if t == EMPTY:
                continue
            m = typ == t
            parts = TYPEFN[t](x[m], y[m], z[m], prm[m], self.theme)
            dd = parts[0][0]
            for p, _ in parts[1:]:
                dd = np.minimum(dd, p)
            d[m] = dd
        return d

    def cell_mat(self, x, y, z, typ, prm):
        mat = np.zeros(x.shape, np.int64)
        for t in np.unique(typ):
            if t == EMPTY:
                continue
            m = typ == t
            parts = TYPEFN[t](x[m], y[m], z[m], prm[m], self.theme)
            ds = np.stack([p for p, _ in parts])
            ids = np.array([mm for _, mm in parts])
            mat[m] = ids[np.argmin(ds, axis=0)]
        return mat

    def sdf_world(self, px, py, pz):
        ix = np.floor(px).astype(np.int64); iz = np.floor(pz).astype(np.int64)
        typ, prm, *_ = self.lookup(ix, iz)
        d = self.cell_sdf(px - (ix + 0.5), py, pz - (iz + 0.5), typ, prm)
        return np.minimum(d, py)

    # ---------------------------------------------------------- marching
    def march(self, ro, rd, t0, t1, maxsteps=220, shadow=False, k=10.0):
        N = ro.shape[0]
        t = t0.copy()
        hit = np.zeros(N, bool)
        res = np.ones(N)
        act = np.nonzero(t < t1)[0]
        for _ in range(maxsteps):
            if act.size == 0:
                break
            ta = t[act]
            o = ro[act]; d = rd[act]
            px = o[:, 0] + d[:, 0] * ta; py = o[:, 1] + d[:, 1] * ta; pz = o[:, 2] + d[:, 2] * ta
            ix = np.floor(px).astype(np.int64); iz = np.floor(pz).astype(np.int64)
            typ, prm, *_ = self.lookup(ix, iz)
            dobj = self.cell_sdf(px - (ix + 0.5), py, pz - (iz + 0.5), typ, prm)
            dx = d[:, 0]; dz = d[:, 2]
            with np.errstate(divide='ignore', invalid='ignore'):
                tx = np.where(dx > 1e-9, (ix + 1 - px) / dx, np.where(dx < -1e-9, (ix - px) / dx, 1e9))
                tz = np.where(dz > 1e-9, (iz + 1 - pz) / dz, np.where(dz < -1e-9, (iz - pz) / dz, 1e9))
            dexit = np.minimum(tx, tz) + 2e-3
            if shadow:
                inside = dobj < dexit
                rr = np.where(inside, k * dobj / np.maximum(ta, 1e-3), 1.0)
                res[act] = np.minimum(res[act], rr)
                h = dobj < 2e-3
            else:
                h = dobj < 1.2e-3 * (1 + ta * 0.4)
            step = np.minimum(np.maximum(dobj, 1e-3), dexit)
            t[act] = ta + np.where(h, 0, step)
            fin = h | (t[act] >= t1[act])
            hit[act[h]] = True
            act = act[~fin]
        if shadow:
            res[hit] = 0
            return np.clip(res, 0, 1)
        return t, hit


# ---------------------------------------------------------------- materials (linear)

def srgb(c):
    return np.array([(v / 255.0) ** 2.2 for v in c])


COATS = [srgb((58, 104, 160)), srgb((86, 140, 70)), srgb((196, 158, 58)), srgb((222, 214, 196))]


def shade(scene, P, N, V, mat, hitcell_typ, hitprm, tdist, local):
    th = scene.theme
    n = P.shape[0]
    alb = np.zeros((n, 3)); rough = np.full(n, 0.8); emis = np.zeros((n, 3)); spec = np.full(n, 0.04)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]

    def setm(mid, col, r=0.8, s=0.04, noise=0.0, nscale=6.0):
        m = mat == mid
        if not m.any():
            return m
        c = np.broadcast_to(np.asarray(col, float), (m.sum(), 3)).copy() if np.ndim(col) == 1 else col
        if noise:
            nn = fbm(x[m] * nscale, y[m] * nscale, z[m] * nscale, 3)
            c = c * (1 - noise + 2 * noise * nn)[:, None]
        alb[m] = c; rough[m] = r; spec[m] = s
        return m

    # floor
    m = mat == M_FLOOR
    if m.any():
        fx, fz = x[m], z[m]
        ix, iz = np.floor(fx), np.floor(fz)
        inside = (ix >= 0) & (ix <= 12) & (iz >= 0) & (iz <= 10)
        chk = ((ix + iz) % 2 == 0)
        base = np.where(inside[:, None], np.where(chk[:, None], th['floorA'], th['floorB']), th['floorOut'])
        nn = fbm(fx * 2.5, 0.0, fz * 2.5, 3)
        base = base * (0.78 + 0.44 * nn)[:, None]
        gx = np.abs(fx - ix - 0.5); gz = np.abs(fz - iz - 0.5)
        edge = np.maximum(gx, gz)
        grout = np.clip((edge - 0.46) / 0.04, 0, 1) * inside
        base = base * (1 - 0.45 * grout)[:, None]
        if th['style'] == 'moss':
            mn = fbm(fx * 1.3 + 3, 1.0, fz * 1.3, 3)
            mm = np.clip((mn - 0.5) * 5, 0, 1)
            base = base * (1 - mm[:, None]) + th['moss'] * (0.7 + 0.5 * nn[:, None]) * mm[:, None]
        if th['style'] == 'frost':
            mn = fbm(fx * 1.1 + 3, 1.0, fz * 1.1, 3)
            mm = np.clip((mn - 0.55) * 4, 0, 1) * (1 - inside * 0.6)
            base = base * (1 - mm[:, None]) + srgb((235, 240, 248)) * mm[:, None]
        if th['style'] == 'crystal':
            vn = fbm(fx * 3 + 7, 2.0, fz * 3, 3)
            vein = np.clip(1 - np.abs(vn - 0.5) * 30, 0, 1)
            emis[m] += (th['accent'] * 0.5 * vein)[:, None] * np.ones(3) if False else th['accent'][None, :] * (0.6 * vein)[:, None]
        alb[m] = base; rough[m] = 0.9
        # warning glow (cave-in) and danger preview (blast reach)
        ixc = (ix - scene.x0).astype(int); izc = (iz - scene.z0).astype(int)
        okc = (ixc >= 0) & (ixc < scene.W) & (izc >= 0) & (izc < scene.D)
        ixc = np.clip(ixc, 0, scene.W - 1); izc = np.clip(izc, 0, scene.D - 1)
        w = scene.warn[ixc, izc] * okc
        dg = scene.danger[ixc, izc] * okc
        ring = np.clip((edge - 0.36) / 0.1, 0, 1)
        wglow = w * (0.35 + 0.65 * ring)
        emis[m] += srgb((255, 92, 30))[None, :] * (wglow * 5.0)[:, None]
        emis[m] += srgb((255, 140, 40))[None, :] * (dg * (0.05 + 0.22 * ring))[:, None]

    setm(M_WALL, th['rock'], 0.9, noise=0.35, nscale=3.0)
    setm(M_PILLAR, th['pillar'], 0.85, noise=0.3, nscale=3.5)
    setm(M_RUBBLE, th['rubble'], 0.9, noise=0.35, nscale=4.0)
    m = setm(M_WOOD, srgb((122, 82, 48)), 0.7, noise=0.0)
    if m.any():
        g = 0.75 + 0.25 * np.sin(np.arctan2(z[m] - np.floor(z[m]) - 0.5, x[m] - np.floor(x[m]) - 0.5) * 14) ** 2
        g = g * (0.8 + 0.4 * vnoise(x[m] * 2, y[m] * 25, z[m] * 2))
        alb[m] = alb[m] * g[:, None]
    setm(M_HOOP, srgb((70, 66, 62)), 0.4, 0.3)
    setm(M_KNOCK, srgb((28, 32, 46)), 0.35, 0.08)
    setm(M_IRON, srgb((60, 58, 56)), 0.45, 0.25)
    setm(M_FUSE, srgb((150, 120, 80)), 0.9)
    m = setm(M_SPARK, srgb((255, 200, 120)))
    emis[m] += srgb((255, 190, 90)) * 14
    m = mat == M_COAT
    if m.any():
        ci = np.clip(hitprm[m, 2].astype(int), 0, 3)
        alb[m] = np.stack(COATS)[ci] * (0.85 + 0.3 * fbm(x[m] * 9, y[m] * 9, z[m] * 9, 2))[:, None]
        rough[m] = 0.8
    setm(M_BELT, srgb((70, 48, 30)), 0.6, 0.06)
    setm(M_SKIN, srgb((236, 178, 140)), 0.6)
    setm(M_CHEEK, srgb((236, 138, 120)), 0.6)
    setm(M_BEARD, srgb((240, 236, 228)), 0.9, noise=0.12, nscale=30)
    setm(M_CAP, th['cap'], 0.65, 0.05, noise=0.08, nscale=12)
    setm(M_EYE, srgb((24, 20, 22)), 0.2, 0.3)
    setm(M_WHITE, srgb((245, 245, 240)), 0.3, 0.1)
    setm(M_BOOT, srgb((74, 50, 34)), 0.6, 0.06)
    setm(M_FUR, srgb((176, 150, 206)), 0.95, noise=0.15, nscale=25)
    m = setm(M_GEM, srgb((120, 230, 210)), 0.15, 0.5)
    if m.any():
        gc = np.stack([srgb((255, 214, 90)), srgb((90, 230, 215)), srgb((140, 230, 110))])
        gi = np.clip(hitprm[m, 0].astype(int), 0, 2)
        alb[m] = gc[gi]; emis[m] += gc[gi] * 1.6
    setm(M_PLINTH, srgb((120, 112, 100)), 0.8, noise=0.2)
    m = setm(M_FLAME, np.zeros(3))
    if m.any():
        f = np.clip(np.abs((N[m] * V[m]).sum(1)), 0, 1)
        core = f ** 3
        col = srgb((255, 110, 24)) * (1 - core)[:, None] + srgb((255, 214, 140)) * core[:, None]
        emis[m] += col * (1.1 + 2.6 * core)[:, None]
    m = setm(M_GLASS, srgb((255, 210, 140)))
    emis[m] += th['lamp'] * 7
    setm(M_TIMBER, srgb((104, 72, 46)), 0.8, noise=0.25, nscale=4)
    setm(M_MOSS, th['moss'], 0.95, noise=0.3, nscale=10)
    setm(M_SHROOM, srgb((168, 112, 78)), 0.6, noise=0.15, nscale=6)
    m = mat == M_SHROOM
    if m.any():
        sp = vnoise(x[m] * 9, y[m] * 9, z[m] * 9) > 0.72
        alb[m] = np.where(sp[:, None], srgb((236, 226, 200)), alb[m])
    setm(M_STEM, srgb((226, 214, 186)), 0.8)
    m = setm(M_CRYSTAL, th['accent'] * 0.6, 0.1, 0.5)
    emis[m] += th['accent'] * 1.2
    setm(M_ICE, srgb((170, 210, 232)), 0.15, 0.4)
    setm(M_SNOW, srgb((236, 242, 250)), 0.9)
    m = setm(M_ORE, srgb((150, 120, 64)), 0.3, 0.5)
    emis[m] += srgb((255, 210, 120)) * 0.0
    m = setm(M_PUFF, srgb((176, 158, 132)), 1.0)

    # ---------------- lighting
    L = th['keyDir'] / np.linalg.norm(th['keyDir'])
    ndl = np.clip((N * L).sum(1), 0, 1)
    sro = P + N * 0.02
    srd = np.broadcast_to(L, sro.shape).copy()
    t1 = np.where(L[1] > 1e-3, (scene.ymax + 1.0 - sro[:, 1]) / L[1], 30.0)
    sh = np.ones(n)
    mm = ndl > 0
    if mm.any():
        sh[mm] = scene.march(sro[mm], srd[mm], np.full(mm.sum(), 0.02), t1[mm], maxsteps=90, shadow=True, k=th.get('soft', 9.0))
    # AO
    ao = np.zeros(n)
    for i, h in enumerate([0.04, 0.1, 0.2, 0.36]):
        q = P + N * h
        d = scene.sdf_world(q[:, 0], q[:, 1], q[:, 2])
        ao += (h - np.minimum(d, h)) / (1.6 ** i)
    ao = np.clip(1 - 2.2 * ao, 0, 1)
    hemi = th['ground'][None, :] * (1 - (0.5 + 0.5 * N[:, 1]))[:, None] + th['sky'][None, :] * (0.5 + 0.5 * N[:, 1])[:, None]
    diff = th['key'][None, :] * (ndl * sh)[:, None] + hemi * ao[:, None]
    # point lights
    H = L[None, :] + V
    H = H / np.linalg.norm(H, axis=1, keepdims=True)
    shin = 2.0 / np.maximum(rough ** 4, 1e-3)
    sp_amt = spec * (shin + 2) / 8.0 * np.clip((N * H).sum(1), 0, 1) ** shin
    spec_col = th['key'][None, :] * (sp_amt * sh * ndl)[:, None]
    for (lp, lc, lr) in scene.lights:
        lv = np.asarray(lp)[None, :] - P
        dist = np.linalg.norm(lv, axis=1)
        ld = lv / dist[:, None]
        att = 1.0 / (1 + (dist / lr) ** 2) * np.clip(1 - dist / (lr * 4.5), 0, 1)
        nd = np.clip((N * ld).sum(1), 0, 1)
        diff += np.asarray(lc)[None, :] * (att * nd * (0.4 + 0.6 * ao))[:, None]
    col = alb * diff + spec_col + emis
    # fog
    fogd = th['fog']
    ff = 1 - np.exp(-fogd * np.maximum(tdist - th.get('fogStart', 14), 0))
    col = col * (1 - ff[:, None]) + th['fogCol'][None, :] * ff[:, None]
    return col


# ---------------------------------------------------------------- camera + render

def camera_rays(w, h, pos, target, fov_deg, jitter=(0.0, 0.0)):
    pos = np.asarray(pos, float); target = np.asarray(target, float)
    f = target - pos; f /= np.linalg.norm(f)
    r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r)
    u = np.cross(r, f)
    th = math.tan(math.radians(fov_deg) / 2)
    ys, xs = np.mgrid[0:h, 0:w]
    sx = ((xs + 0.5 + jitter[0]) / w * 2 - 1) * th * w / h
    sy = (1 - (ys + 0.5 + jitter[1]) / h * 2) * th
    d = f[None, None, :] + sx[..., None] * r[None, None, :] + sy[..., None] * u[None, None, :]
    d = d.reshape(-1, 3)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    o = np.broadcast_to(pos, d.shape).copy()
    return o, d, (pos, f, r, u, th)


def project(cam, w, h, p):
    pos, f, r, u, th = cam
    v = np.asarray(p, float) - pos
    z = v @ f
    sx = (v @ r) / z / (th * w / h)
    sy = (v @ u) / z / th
    return ((sx + 1) / 2 * w, (1 - sy) / 2 * h)


def render(scene, w, h, campos, target, fov):
    o, d, cam = camera_rays(w, h, campos, target, fov)
    N = o.shape[0]
    with np.errstate(divide='ignore', invalid='ignore'):
        tfloor = np.where(d[:, 1] < -1e-6, -o[:, 1] / d[:, 1], 200.0)
        tstart = np.where(o[:, 1] > scene.ymax, np.where(d[:, 1] < -1e-6, (scene.ymax - o[:, 1]) / d[:, 1], 200.0), 0.0)
    tstart = np.minimum(tstart, tfloor)
    t, hit = scene.march(o, d, tstart, tfloor)
    th = scene.theme
    img = np.zeros((N, 3))
    floor = (~hit) & (tfloor < 199)
    sky = (~hit) & (tfloor >= 199)
    img[sky] = th['fogCol']
    idx = np.nonzero(hit | floor)[0]
    tt = np.where(hit, t, tfloor)[idx]
    P = o[idx] + d[idx] * tt[:, None]
    V = -d[idx]
    mat = np.zeros(idx.size, np.int64)
    Nrm = np.zeros((idx.size, 3)); Nrm[:, 1] = 1
    prm_all = np.zeros((idx.size, 8))
    typ_all = np.zeros(idx.size, np.int64)
    hi = hit[idx]
    if hi.any():
        Ph = P[hi]
        # nudge back so the cell lookup matches the marching cell
        ix = np.floor(Ph[:, 0]).astype(np.int64); iz = np.floor(Ph[:, 2]).astype(np.int64)
        typ, prm, *_ = scene.lookup(ix, iz)
        lx = Ph[:, 0] - (ix + 0.5); lz = Ph[:, 2] - (iz + 0.5); ly = Ph[:, 1]
        mat[hi] = scene.cell_mat(lx, ly, lz, typ, prm)
        e = 1.5e-3
        nx = scene.cell_sdf(lx + e, ly, lz, typ, prm) - scene.cell_sdf(lx - e, ly, lz, typ, prm)
        ny = scene.cell_sdf(lx, ly + e, lz, typ, prm) - scene.cell_sdf(lx, ly - e, lz, typ, prm)
        nz = scene.cell_sdf(lx, ly, lz + e, typ, prm) - scene.cell_sdf(lx, ly, lz - e, typ, prm)
        nn = np.stack([nx, ny, nz], 1)
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
        Nrm[hi] = nn
        prm_all[hi] = prm
        typ_all[hi] = typ
    col = shade(scene, P, Nrm, V, mat, typ_all, prm_all, tt, None)
    img[idx] = col
    return img.reshape(h, w, 3), cam


def _box(a, r, ax):
    c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(a.ndim)], mode='edge'), axis=ax)
    n = a.shape[ax]
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=ax)
    lo = np.take(c, np.arange(0, n), axis=ax)
    return (hi - lo) / (2 * r + 1)


def blur(a, r):
    for _ in range(3):
        a = _box(_box(a, r, 0), r, 1)
    return a


def aces(x):
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    return np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)


def post(img, th, vignette=0.35):
    from PIL import Image, ImageFilter
    h, w, _ = img.shape
    img = img * th.get('exposure', 1.0)
    # bloom from emitters / bright
    bright = np.clip(img - 1.0, 0, 40)
    bloom = np.zeros_like(img)
    for rad, wgt in [(3, 0.5), (10, 0.35), (28, 0.25)]:
        bloom += blur(bright, max(1, int(rad * w / 1280.0))) * wgt
    img = img + bloom * th.get('bloom', 0.6)
    # grade: lift/gain in linear
    img = img * th.get('gain', np.ones(3))[None, None, :]
    lum = (img * np.array([0.2126, 0.7152, 0.0722])).sum(2, keepdims=True)
    img = lum + (img - lum) * th.get('sat', 1.0)
    img = np.maximum(img, 0)
    out = aces(img)
    out = out ** (1 / 2.2)
    out = out + th.get('lift', np.zeros(3))[None, None, :]
    ys, xs = np.mgrid[0:h, 0:w]
    vx = (xs / w - 0.5) * 1.2; vy = (ys / h - 0.5) * 1.2
    vig = 1 - vignette * (vx * vx + vy * vy) ** 1.2
    out = out * vig[..., None]
    return (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)
