"""Redknock character builder for Blender (bpy, headless).

Builds stylised gnomes from metaball volumes (organic, sculpt-like forms),
gives each an armature rig and a face with shape keys (mouth, brows) plus
eyelids and irises as separate rigged parts, so expressions are data.

Blender is Z-up; a gnome stands at the origin and faces -Y.
"""
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.bvhtree import BVHTree

# ------------------------------------------------------------------ helpers

def srgb(c):
    def f(u):
        u = u / 255.0
        return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4
    return (f(c[0]), f(c[1]), f(c[2]), 1.0)


_MATS = {}

def mat(name, col, rough=0.6, metal=0.0, sss=0.0, bump=0.0, bscale=30.0, emit=None, estr=0.0,
        sheen=0.0, coat=0.0, vary=0.0, vscale=4.0, stretch=None, alpha=1.0, trans=0.0, ior=1.45, blush=None):
    """Principled material with optional noise bump and colour variation.
    blush: list of (centre xyz in object space, radius, rgb) mixed into base colour."""
    key = name
    if key in _MATS:
        return _MATS[key]
    m = bpy.data.materials.new(name)
    # Plain numbers for the web export, which bakes colours into vertices.
    m['rk_col'] = list(srgb(col)[:3])
    if blush:
        m['rk_blush'] = [list(c) + [r] + list(srgb(bc)[:3]) for c, r, bc in blush]
    m.use_nodes = True
    nt = m.node_tree
    N = nt.nodes; L = nt.links
    b = N['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(col)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.9, 0.35, 0.2)
        b.inputs['Subsurface Scale'].default_value = 0.05
    if sheen:
        b.inputs['Sheen Weight'].default_value = sheen
        b.inputs['Sheen Roughness'].default_value = 0.4
    if coat:
        b.inputs['Coat Weight'].default_value = coat
    if trans:
        b.inputs['Transmission Weight'].default_value = trans
        b.inputs['IOR'].default_value = ior
    if emit is not None:
        b.inputs['Emission Color'].default_value = srgb(emit)
        b.inputs['Emission Strength'].default_value = estr
    tc = N.new('ShaderNodeTexCoord')
    src = tc.outputs['Object']
    if stretch is not None:
        mp = N.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = stretch
        L.new(src, mp.inputs['Vector'])
        src = mp.outputs['Vector']
    colsock = b.inputs['Base Color']
    base_out = None
    if vary:
        nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = vscale; nz.inputs['Detail'].default_value = 4
        L.new(tc.outputs['Object'], nz.inputs['Vector'])
        mr = N.new('ShaderNodeMapRange')
        mr.inputs['To Min'].default_value = 1 - vary; mr.inputs['To Max'].default_value = 1 + vary
        L.new(nz.outputs['Fac'], mr.inputs['Value'])
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
        mx.inputs['Factor'].default_value = 1.0
        mx.inputs['A'].default_value = srgb(col)
        cmb = N.new('ShaderNodeCombineColor')
        for s in ('Red', 'Green', 'Blue'):
            L.new(mr.outputs['Result'], cmb.inputs[s])
        L.new(cmb.outputs['Color'], mx.inputs['B'])
        base_out = mx.outputs['Result']
    if blush:
        prev = base_out
        for (cx, cy, cz), rad, bc in blush:
            mpb = N.new('ShaderNodeMapping')
            mpb.inputs['Location'].default_value = (-cx / rad, -cy / rad, -cz / rad)
            mpb.inputs['Scale'].default_value = (1 / rad, 1 / rad, 1 / rad)
            L.new(tc.outputs['Object'], mpb.inputs['Vector'])
            gr = N.new('ShaderNodeTexGradient'); gr.gradient_type = 'SPHERICAL'
            L.new(mpb.outputs['Vector'], gr.inputs['Vector'])
            mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'
            L.new(gr.outputs['Fac'], mx.inputs['Factor'])
            if prev is None:
                mx.inputs['A'].default_value = srgb(col)
            else:
                L.new(prev, mx.inputs['A'])
            mx.inputs['B'].default_value = srgb(bc)
            prev = mx.outputs['Result']
        base_out = prev
    if base_out is not None:
        L.new(base_out, colsock)
    if bump:
        nz2 = N.new('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = bscale; nz2.inputs['Detail'].default_value = 8
        L.new(src, nz2.inputs['Vector'])
        bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump
        L.new(nz2.outputs['Fac'], bp.inputs['Height'])
        L.new(bp.outputs['Normal'], b.inputs['Normal'])
    _MATS[key] = m
    return m


def link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def mesh_from_eval(src, name):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = src.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    me.name = name
    ob = bpy.data.objects.new(name, me)
    return ob


_uid = [0]

def blob(name, elems, res=0.022, thresh=0.6, mat_=None, disp=None, smooth=True, true_size=False):
    """elems: list of dicts {t:'ball'|'ell'|'cap', co, r, size(xyz), rot(quat or euler), neg}.
    Returns a mesh object (metaball converted).

    A metaball's surface sits well inside its radius: where the field,
    stiffness * (1 - (d/r)^2)^3, falls to the threshold. With the defaults
    (stiffness 2, threshold 0.6) that is 0.58 of the radius. With
    true_size=True each element's r (times its size, for ellipsoids) is the
    radius the surface really has on its own, so the numbers in a layout
    are the sizes you see."""
    _uid[0] += 1
    mb = bpy.data.metaballs.new(f"mb{_uid[0]}x")
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = thresh
    for e in elems:
        t = e.get('t', 'ball')
        el = mb.elements.new(type={'ball': 'BALL', 'ell': 'ELLIPSOID', 'cap': 'CAPSULE'}[t])
        el.co = e['co']
        el.stiffness = e.get('stiff', 2.0)
        k = math.sqrt(1 - (thresh / el.stiffness) ** (1 / 3)) if true_size else 1.0
        el.radius = e.get('r', 0.2) / k
        if t == 'ell':
            sx, sy, sz = e['size']
            el.size_x, el.size_y, el.size_z = sx, sy, sz
        if t == 'cap':
            el.size_x = e['half']
        if 'rot' in e:
            r = e['rot']
            el.rotation = r if isinstance(r, Quaternion) else Euler(r).to_quaternion()
        if e.get('neg'):
            el.use_negative = True
    mo = bpy.data.objects.new(f"MB{_uid[0]}x", mb)
    bpy.context.scene.collection.objects.link(mo)
    bpy.context.view_layer.update()
    ob = mesh_from_eval(mo, name)
    bpy.data.objects.remove(mo)
    bpy.data.metaballs.remove(mb)
    link(ob)
    if disp:
        tex = bpy.data.textures.new(name + "_t", type=disp.get('type', 'CLOUDS'))
        if hasattr(tex, 'noise_scale'):
            tex.noise_scale = disp.get('scale', 0.25)
        if hasattr(tex, 'noise_depth'):
            tex.noise_depth = disp.get('depth', 2)
        md = ob.modifiers.new("disp", 'DISPLACE')
        md.texture = tex
        md.strength = disp.get('strength', 0.03)
        md.mid_level = 0.5
        md.texture_coords = 'LOCAL' if disp.get('local', True) else 'GLOBAL'
        bpy.context.view_layer.update()
        ob2 = mesh_from_eval(ob, name)
        bpy.data.objects.remove(ob)
        ob = link(ob2)
    if smooth:
        for p in ob.data.polygons:
            p.use_smooth = True
    if mat_:
        ob.data.materials.append(mat_)
    return ob


def cap_between(a, b, r, **kw):
    a, b = Vector(a), Vector(b)
    d = b - a
    q = Vector((1, 0, 0)).rotation_difference(d.normalized())
    return dict(t='cap', co=(a + b) / 2, half=d.length / 2, r=r, rot=q, **kw)


def build_mesh(name, verts, faces, mat_=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ob = link(bpy.data.objects.new(name, me))
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    if mat_:
        me.materials.append(mat_)
    return ob


def tube(name, pts, radii, seg=10, mat_=None, cap_ends=True):
    """Swept tube through pts with per-point radius."""
    verts, faces = [], []
    n = len(pts)
    pts = [Vector(p) for p in pts]
    # Rotation-minimising frames (parallel transport): each ring's frame is
    # the last one turned just enough to follow the path, so the tube never
    # twists or flips where it bends (the old fixed "up" axis switched at a
    # steep bend and left a seam across pointed caps).
    u = None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        if u is None:
            up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((0, 1, 0))
            u = t.cross(up).normalized()
        else:
            u = (u - t * u.dot(t))
            u = u.normalized() if u.length > 1e-9 else t.orthogonal().normalized()
        v = t.cross(u).normalized()
        for k in range(seg):
            a = 2 * math.pi * k / seg
            verts.append(p + radii[i] * (math.cos(a) * u + math.sin(a) * v))
    for i in range(n - 1):
        for k in range(seg):
            a0 = i * seg + k; a1 = i * seg + (k + 1) % seg
            faces.append((a0, a1, a1 + seg, a0 + seg))
    if cap_ends:
        verts.append(pts[0]); verts.append(pts[-1])
        c0, c1 = len(verts) - 2, len(verts) - 1
        for k in range(seg):
            faces.append((c0, (k + 1) % seg, k))
            faces.append((c1, (n - 1) * seg + k, (n - 1) * seg + (k + 1) % seg))
    return build_mesh(name, verts, faces, mat_)


def ring_tube(name, pts, radii, seg=8, mat_=None, normal=(0, 1, 0)):
    """A tube round a closed loop (lips, ruffles, headbands). Each ring's frame
    is taken from one fixed normal, so the loop closes without a twist."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    N0 = Vector(normal).normalized()
    verts, faces = [], []
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % n] - pts[i - 1]).normalized()
        u = N0 - t * N0.dot(t)
        u = u.normalized() if u.length > 1e-9 else t.orthogonal().normalized()
        v = t.cross(u).normalized()
        for k in range(seg):
            a = 2 * math.pi * k / seg
            verts.append(p + radii[i] * (math.cos(a) * u + math.sin(a) * v))
    for i in range(n):
        j = (i + 1) % n
        for k in range(seg):
            a0 = i * seg + k; a1 = i * seg + (k + 1) % seg
            b0 = j * seg + k; b1 = j * seg + (k + 1) % seg
            faces.append((a0, a1, b1, b0))
    return build_mesh(name, verts, faces, mat_)


def uvsphere(name, r, loc, mat_=None, scale=(1, 1, 1), seg=32, rings=16, theta=(0, math.pi)):
    verts, faces = [], []
    t0, t1 = theta
    for i in range(rings + 1):
        th = t0 + (t1 - t0) * i / rings
        for k in range(seg):
            ph = 2 * math.pi * k / seg
            verts.append(Vector((r * math.sin(th) * math.cos(ph) * scale[0],
                                 r * math.sin(th) * math.sin(ph) * scale[1],
                                 r * math.cos(th) * scale[2])))
    for i in range(rings):
        for k in range(seg):
            a = i * seg + k; b = i * seg + (k + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    ob = build_mesh(name, verts, faces, mat_)
    ob.location = loc
    return ob


def lid_cap(name, R, upper, mat_=None, reach=math.radians(86), seg=20, rings=6):
    """An eyelid: half of a shell that covers only the front of the eye,
    upper or lower half. Its open edge runs across the eye through the centre;
    its outer edge lies about 86 degrees round from the front, where the eye
    goes into the head, so when the lid turns open it slides back into the
    head instead of swinging a flap out behind the eye."""
    verts, faces = [], []
    p0, p1 = (0.0, math.pi) if upper else (math.pi, 2 * math.pi)
    for i in range(rings + 1):
        th = reach * i / rings
        for k in range(seg + 1):
            ph = p0 + (p1 - p0) * k / seg
            verts.append(Vector((R * math.sin(th) * math.cos(ph), -R * math.cos(th), R * math.sin(th) * math.sin(ph))))
    w = seg + 1
    for i in range(rings):
        for k in range(seg):
            a = i * w + k
            f = (a, a + 1, a + 1 + w, a + w)
            faces.append(f if upper else f[::-1])
    ob = build_mesh(name, verts, faces, mat_)
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)   # close the pole
    bm.normal_update()
    for f in bm.faces:  # normals point away from the eye centre
        if f.normal.dot(f.calc_center_median()) < 0:
            f.normal_flip()
    bm.to_mesh(ob.data); bm.free()
    return ob


def torus(name, R, r, loc, mat_=None, rot=(0, 0, 0), scale=(1, 1, 1), seg=48, rseg=12):
    verts, faces = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        for k in range(rseg):
            b = 2 * math.pi * k / rseg
            verts.append(Vector(((R * scale[0] + r * math.cos(b)) * math.cos(a),
                                 (R * scale[1] + r * math.cos(b)) * math.sin(a),
                                 r * math.sin(b) * scale[2])))
    for i in range(seg):
        for k in range(rseg):
            a = i * rseg + k; b = i * rseg + (k + 1) % rseg
            c = ((i + 1) % seg) * rseg + (k + 1) % rseg; d = ((i + 1) % seg) * rseg + k
            faces.append((a, b, c, d))
    ob = build_mesh(name, verts, faces, mat_)
    ob.location = loc; ob.rotation_euler = rot
    return ob


def rbox(name, size, loc, mat_=None, bevel=0.02, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = link(bpy.data.objects.new(name, me))
    if bevel:
        md = ob.modifiers.new("bev", 'BEVEL'); md.width = bevel; md.segments = 4
    if mat_:
        me.materials.append(mat_)
    ob.location = loc; ob.rotation_euler = rot
    for p in me.polygons:
        p.use_smooth = True
    return ob


def cyl(name, r, h, loc, mat_=None, rot=(0, 0, 0), seg=32, r2=None, bevel=0.0):
    r2 = r if r2 is None else r2
    verts, faces = [], []
    for k in range(seg):
        a = 2 * math.pi * k / seg
        verts.append((r * math.cos(a), r * math.sin(a), -h / 2))
        verts.append((r2 * math.cos(a), r2 * math.sin(a), h / 2))
    for k in range(seg):
        a, b = 2 * k, 2 * ((k + 1) % seg)
        faces.append((a, b, b + 1, a + 1))
    faces.append(tuple(2 * k for k in reversed(range(seg))))
    faces.append(tuple(2 * k + 1 for k in range(seg)))
    ob = build_mesh(name, verts, faces, mat_, smooth=False)
    if bevel:
        md = ob.modifiers.new("bev", 'BEVEL'); md.width = bevel; md.segments = 3; md.limit_method = 'ANGLE'
    ob.data.shade_smooth() if False else None
    md2 = ob.modifiers.new("ws", 'WEIGHTED_NORMAL') if False else None
    ob.location = loc; ob.rotation_euler = rot
    for p in ob.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    return ob


# ------------------------------------------------------------------ the gnome

SKIN = {
    'peach': ((238, 186, 152), (232, 128, 112)),
    'tan': ((206, 150, 112), (196, 104, 86)),
    'umber': ((150, 98, 70), (150, 72, 60)),
    'deep': ((104, 68, 50), (120, 58, 50)),
}


class Gnome:
    """One rigged gnome. spec keys: name, coat, coat2, skin, beard, beard_col, hair_col, head (headwear),
    hat_col, nose, eyes_col, extras (list), height scale."""

    def __init__(self, spec, loc=(0, 0, 0), face_dir=0.0):
        self.spec = spec
        self.name = spec['name']
        self.parts = []          # (obj, bone) rigid parts
        self.soft = []           # (obj, fn(co) -> weight on head, rest on spine) skinned parts
        self._bvh = {}
        self.loc = Vector(loc)
        self.face_dir = face_dir
        self.build()

    # -------------------------------------------------------------- build
    def build(self):
        s = self.spec
        n = self.name
        sk, blushc = SKIN[s.get('skin', 'peach')]
        self.m_skin = mat(f"skin_{n}", sk, rough=0.48, sss=0.18, vary=0.05, vscale=6,
                          blush=[((0, -0.47, 1.17), 0.17, blushc), ((0.2, -0.33, 1.13), 0.13, blushc),
                                 ((-0.2, -0.33, 1.13), 0.13, blushc)])
        self.m_coat = mat(f"coat_{n}", s['coat'], rough=0.85, sheen=0.4, bump=0.25, bscale=120, vary=0.07)
        self.m_coat2 = mat(f"coat2_{n}", s.get('coat2', (92, 62, 40)), rough=0.55, bump=0.2, bscale=60, vary=0.1)
        self.m_beard = mat(f"beard_{n}", s.get('beard_col', (236, 230, 220)), rough=0.8, sheen=0.6, bump=0.6,
                           bscale=40, stretch=(3.0, 3.0, 0.35), vary=0.08, vscale=9)
        bc = s.get('beard_col', (236, 230, 220))
        # the moustache takes a slightly lighter shade (darker for white
        # beards) so it reads as its own shape against the beard behind it
        sc = tuple(int(c * 0.88) for c in bc) if sum(bc) > 600 else tuple(int(c + (255 - c) * 0.12) for c in bc)
        self.m_stache = mat(f"stache_{n}", s.get('stache_col', sc), rough=0.75, sheen=0.6, bump=0.5,
                            bscale=40, stretch=(1.0, 3.0, 3.0), vary=0.06, vscale=9)
        self.m_boot = mat(f"boot_{n}", s.get('boot', (70, 46, 30)), rough=0.45, bump=0.15, bscale=50, coat=0.2, vary=0.08)
        self.m_white = mat("eyewhite", (244, 240, 232), rough=0.18, coat=0.6)
        self.m_iris = mat(f"iris_{n}", s.get('eyes_col', (76, 52, 34)), rough=0.15, coat=1.0)
        self.m_pupil = mat("pupil", (10, 8, 8), rough=0.1, coat=1.0)
        self.m_mouth = mat("mouth", (64, 22, 22), rough=0.6)
        self.m_tooth = mat("tooth", (246, 240, 226), rough=0.3, coat=0.3)
        self.m_belt = mat("belt", (76, 50, 30), rough=0.5, bump=0.2, bscale=80, coat=0.15)
        self.m_brass = mat("brass", (206, 160, 80), rough=0.3, metal=1.0)
        self.build_body()
        self.build_head()
        self.lips = None
        self.build_face()
        self.build_hair()
        self.build_headwear()
        self.build_extras()
        self.build_rig()

    def build_body(self):
        n = self.name; s = self.spec
        w = s.get('girth', 1.0)
        el = [
            dict(t='ell', co=(0, 0.02, 0.42), size=(0.4 * w, 0.36 * w, 0.32), r=1.22),
            dict(t='ell', co=(0, 0.0, 0.66), size=(0.33 * w, 0.29 * w, 0.26), r=1.2),
            dict(t='ell', co=(0, 0.02, 0.24), size=(0.43 * w, 0.37 * w, 0.14), r=1.25),
            dict(t='ball', co=(0, 0, 0.86), r=0.24),
        ]
        # arms, rest pose hanging slightly out (A-pose)
        for sx in (1, -1):
            sh = (0.27 * w * sx, 0.0, 0.8); el_ = (0.42 * w * sx, -0.03, 0.62); wr = (0.5 * w * sx, -0.07, 0.45)
            el.append(cap_between(sh, el_, 0.14))
            el.append(cap_between(el_, wr, 0.125))
            el.append(dict(t='ball', co=wr, r=0.16))  # cuff
        self.coat = blob(f"{n}_coat", el, res=0.02, mat_=self.m_coat,
                         disp=dict(type='CLOUDS', scale=0.18, strength=0.035))
        self.arm_pts = {sx: ((0.27 * w * sx, 0.0, 0.8), (0.42 * w * sx, -0.03, 0.62), (0.5 * w * sx, -0.07, 0.45)) for sx in (1, -1)}
        # belt fitted to the coat by ray casts
        rx = self.radius_at(self.coat, 0.52, 'x'); ry = self.radius_at(self.coat, 0.52, 'y')
        self.body_r = (rx, ry)
        b = torus(f"{n}_belt", 1.0, 0.045, (0, 0.0, 0.52), self.m_belt, scale=(rx + 0.012, ry + 0.012, 1.0))
        bk = rbox(f"{n}_buckle", (0.15, 0.04, 0.12), (0, -ry - 0.03, 0.52), self.m_brass, bevel=0.015)
        bk2 = rbox(f"{n}_buckle_in", (0.09, 0.05, 0.065), (0, -ry - 0.034, 0.52), self.m_belt, bevel=0.01)
        # trouser legs
        tr = mat(f"trouser_{n}", s.get('trouser', (70, 60, 52)), rough=0.85, sheen=0.3, bump=0.25, bscale=120, vary=0.06)
        legs = blob(f"{n}_legs", [cap_between((0.15, 0.0, 0.32), (0.17, -0.02, 0.16), 0.11),
                                  cap_between((-0.15, 0.0, 0.32), (-0.17, -0.02, 0.16), 0.11)], res=0.016, mat_=tr)
        self.parts.append((legs, 'root'))
        self.parts += [(b, 'spine'), (bk, 'spine'), (bk2, 'spine')]
        # hands: big mittens with thumbs
        self.hands = {}
        for sx in (1, -1):
            wr = Vector(self.arm_pts[sx][2])
            c = wr + Vector((0.02 * sx, -0.03, -0.14))
            h = blob(f"{n}_hand{sx}", [
                dict(t='ell', co=c, size=(0.13, 0.11, 0.13), r=1.15),
                dict(t='ell', co=c + Vector((0, -0.02, -0.08)), size=(0.12, 0.1, 0.08), r=1.15),
                cap_between(c + Vector((-0.08 * sx, -0.07, 0.03)), c + Vector((-0.12 * sx, -0.12, -0.03)), 0.06),
            ], res=0.012, mat_=self.m_skin)
            self.hands[sx] = h
            self.parts.append((h, 'hand.L' if sx > 0 else 'hand.R'))
        # boots
        for sx in (1, -1):
            bo = blob(f"{n}_boot{sx}", [
                dict(t='ell', co=(0.17 * sx, -0.05, 0.1), size=(0.15, 0.24, 0.11), r=0.9),
                dict(t='ell', co=(0.17 * sx, 0.02, 0.17), size=(0.13, 0.13, 0.12), r=0.9),
                dict(t='ell', co=(0.17 * sx, -0.18, 0.08), size=(0.12, 0.12, 0.08), r=0.9),
            ], res=0.014, mat_=self.m_boot)
            self.parts.append((bo, 'foot.L' if sx > 0 else 'foot.R'))

    def build_head(self):
        n = self.name; s = self.spec
        nose = s.get('nose', 1.0)
        # One closed head: skull, jaw, cheeks, nose and ears are elements of a
        # single metaball, sized as they really appear (true_size), so they
        # fuse into one shape instead of reading as balls stuck together.
        el = [
            dict(t='ell', co=(0, 0, 1.25), size=(0.37, 0.35, 0.37), r=1.0),       # skull
            dict(t='ell', co=(0, -0.12, 1.1), size=(0.27, 0.25, 0.21), r=1.0),     # jaw
            dict(t='ball', co=(0.17, -0.25, 1.17), r=0.095, stiff=4.0),           # cheeks
            dict(t='ball', co=(-0.17, -0.25, 1.17), r=0.095, stiff=4.0),
            dict(t='ball', co=(0, -0.42, 1.18), r=0.115 * nose, stiff=5.0),       # nose
            dict(t='ball', co=(0, -0.36, 1.25), r=0.06 * nose, stiff=4.0),        # bridge
        ]
        for sx in (1, -1):  # ears: a rim on the side of the skull, joined by a stalk
            el.append(dict(t='ell', co=(0.375 * sx, 0.03, 1.24), size=(0.045, 0.09, 0.12), r=1.0, rot=(0, 0.25 * sx, -0.35 * sx)))
            el.append(cap_between((0.3 * sx, 0.03, 1.23), (0.37 * sx, 0.03, 1.24), 0.05))
        self.head = blob(f"{n}_head", el, res=0.014, mat_=self.m_skin, true_size=True)
        self.parts.append((self.head, 'head'))
        # beard
        st = s.get('beard', 'full')
        bel = []
        if st == 'full':
            bel = [dict(t='ell', co=(0, -0.27, 0.96), size=(0.3, 0.17, 0.25), r=0.95),
                   dict(t='ell', co=(0.2, -0.22, 1.05), size=(0.14, 0.14, 0.16), r=0.95),
                   dict(t='ell', co=(-0.2, -0.22, 1.05), size=(0.14, 0.14, 0.16), r=0.95),
                   dict(t='ell', co=(0, -0.3, 0.78), size=(0.2, 0.12, 0.2), r=0.95)]
        elif st == 'long':
            bel = [dict(t='ell', co=(0, -0.27, 0.96), size=(0.32, 0.18, 0.26), r=0.95),
                   dict(t='ell', co=(0.22, -0.2, 1.05), size=(0.15, 0.15, 0.17), r=0.95),
                   dict(t='ell', co=(-0.22, -0.2, 1.05), size=(0.15, 0.15, 0.17), r=0.95),
                   dict(t='ell', co=(0, -0.33, 0.72), size=(0.24, 0.14, 0.26), r=0.95),
                   dict(t='ell', co=(0, -0.37, 0.48), size=(0.17, 0.11, 0.2), r=0.95),
                   dict(t='ell', co=(0, -0.38, 0.3), size=(0.1, 0.08, 0.13), r=0.95)]
        elif st == 'short':
            bel = [dict(t='ell', co=(0, -0.26, 1.0), size=(0.26, 0.15, 0.17), r=0.95),
                   dict(t='ell', co=(0.19, -0.2, 1.06), size=(0.12, 0.12, 0.12), r=0.95),
                   dict(t='ell', co=(-0.19, -0.2, 1.06), size=(0.12, 0.12, 0.12), r=0.95)]
        elif st == 'braids':
            bel = [dict(t='ell', co=(0, -0.26, 0.98), size=(0.28, 0.16, 0.2), r=0.95),
                   dict(t='ell', co=(0.19, -0.2, 1.05), size=(0.13, 0.13, 0.14), r=0.95),
                   dict(t='ell', co=(-0.19, -0.2, 1.05), size=(0.13, 0.13, 0.14), r=0.95)]
            for sx in (1, -1):
                for i in range(5):
                    bel.append(dict(t='ball', co=(0.1 * sx, -0.3 - 0.01 * i, 0.84 - 0.09 * i), r=0.075 - 0.006 * i))
        elif st == 'stubble' or st == 'none':
            bel = []
        if bel:
            self.beard = blob(f"{n}_beard", bel, res=0.014, mat_=self.m_beard, true_size=True,
                              disp=dict(type='STUCCI', scale=0.08, strength=0.04))
            self.parts.append((self.beard, 'head'))
            if st == 'braids':
                for sx in (1, -1):
                    rb = torus(f"{n}_braidring{sx}", 0.05, 0.016, (0.1 * sx, -0.34, 0.52), self.m_brass)
                    self.parts.append((rb, 'head'))
        else:
            self.beard = None
        # moustache: one swept tube, tip to tip under the nose
        self.stache = None
        if s.get('moustache', st != 'none'):
            self.stache = self.stache_mesh(s.get('stache', 'chevron'))
            self.parts.append((self.stache, 'head'))
        # brows (shape keyed, built in face)

    STACHES = {
        # width, droop, lift at the tip, radius at centre, widest, tip; curl radius
        'curl': (0.16, 0.035, 0.05, 0.034, 0.05, 0.02, 0.042),
        'chevron': (0.17, 0.05, 0.0, 0.044, 0.054, 0.03, 0.0),
        'walrus': (0.19, 0.14, 0.0, 0.052, 0.066, 0.038, 0.0),
        'frizz': (0.19, 0.06, 0.0, 0.048, 0.06, 0.03, 0.0),
    }

    def stache_mesh(self, style):
        """A moustache as one closed tube from tip to tip, laid on the upper
        lip just under the nose. Each point stands about two thirds proud of
        the skin or beard below it, so it reads as its own shape, and it takes
        a lighter shade of the beard so it separates from the beard."""
        n = self.name; s = self.spec
        width, droop, lift, r0, r1, r2, curl = self.STACHES[style]
        nose = s.get('nose', 1.0)
        zb = 1.18 - 0.115 * nose - 0.008        # just under the nose
        under = [o for o in (self.head, self.beard) if o is not None]
        ns = 12
        side = []
        for i in range(ns + 1):
            t = i / ns
            x = 0.01 + width * t
            z = zb - droop * math.sin(t * math.pi / 2) ** 1.5 + lift * t ** 3
            if t < 0.35:
                r = r0 + (r1 - r0) * math.sin(t / 0.35 * math.pi / 2)
            else:
                r = r1 + (r2 - r1) * ((t - 0.35) / 0.65) ** 1.2
            side.append([x, z, r])
        if curl:  # roll up, then back in towards the face, as a shrinking spiral
            x0, z0, _ = side[-1]
            cx, cz = x0 - 0.2 * curl, z0 + curl
            steps = 10
            for j in range(1, steps + 1):
                a = -math.pi / 2 + 0.25 + j * (math.pi * 1.45) / steps
                rr = curl * (1 - 0.35 * j / steps)
                side.append([cx + rr * math.cos(a), cz + rr * math.sin(a), max(0.008, r2 * (1 - 0.55 * j / steps))])
        pts, rad = [], []
        for sx in (-1, 1):
            seq = side[::-1] if sx < 0 else side
            for k, (x, z, r) in enumerate(seq):
                if sx > 0 and k == 0:
                    continue  # the centre point is shared by both halves
                y = self.surface_y(sx * x, min(z, zb - 0.02), under)
                y = (y if y is not None else -0.4) - 0.35 * r
                pts.append((sx * x, y, z)); rad.append(r)
        ob = tube(f"{n}_stache", pts, rad, 16, self.m_stache)
        if style == 'frizz':
            tex = bpy.data.textures.new(n + "_stx", 'STUCCI'); tex.noise_scale = 0.04
            md = ob.modifiers.new("d", 'DISPLACE'); md.texture = tex; md.strength = 0.012; md.texture_coords = 'LOCAL'
        self.stache_low = min(p[2] - r for p, r in zip(pts, rad) if abs(p[0]) < 0.07)
        return ob

    def radius_at(self, ob, z, axis):
        me = ob.data
        bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices for p in me.polygons])
        if axis == 'x':
            hit = bvh.ray_cast(Vector((0, 0, z)), Vector((1, 0, 0)))[0]
            return abs(hit.x) if hit else 0.35
        hit = bvh.ray_cast(Vector((0, 0, z)), Vector((0, -1, 0)))[0]
        return abs(hit.y) if hit else 0.35

    def surface_y(self, x, z, objs):
        """Front-most surface point along -Y ray at (x, z)."""
        best = None
        for ob in objs:
            if ob is None:
                continue
            me = ob.data
            bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices for p in me.polygons])
            hit, nrm, _, _ = bvh.ray_cast(Vector((x, -2.0, z)), Vector((0, 1, 0)))
            if hit is not None and (best is None or hit.y < best):
                best = hit.y
        return best

    def onto(self, p, off=0.0, objs=None, centre=(0, 0, 1.25)):
        """Put point p on the head: cast from outside towards the skull centre
        and return where it meets the surface, pushed out by off (negative
        sinks it in). Accessories built from these points sit on the head
        whatever its size, instead of floating off it."""
        C = Vector(centre); d = Vector(p) - C
        d = d.normalized() if d.length > 1e-9 else Vector((0, -1, 0))
        best = None
        for ob in (objs or [self.head]):
            if ob is None:
                continue
            bvh = self._bvh.get(ob.name)
            if bvh is None:  # parts never change once built, so build each tree once
                me = ob.data
                bvh = self._bvh[ob.name] = BVHTree.FromPolygons([v.co for v in me.vertices], [q.vertices for q in me.polygons])
            hit = bvh.ray_cast(C + d * 2.0, -d)[0]
            if hit is not None and (best is None or (hit - C).length > (best - C).length):
                best = hit
        if best is None:
            best = C + d * 0.37
        return best + d * off

    def build_face(self):
        n = self.name; s = self.spec
        # eyes
        self.eyes = {}
        er = 0.1 * s.get('eye_size', 1.0)
        for sx in (1, -1):
            # Seat the eye in the face: about two thirds of the ball stands
            # proud of the skin (a cartoon eye), the rest sits in the head.
            yf = self.surface_y(0.135 * sx, 1.32, [self.head])
            c = Vector((0.135 * sx, (yf if yf is not None else -0.34) + 0.32 * er, 1.32))
            ball = uvsphere(f"{n}_eye{sx}", er, c, self.m_white, seg=24, rings=12)
            # iris + pupil as shallow caps on the front of the ball, parented to an empty at ball centre
            piv = bpy.data.objects.new(f"{n}_eyepiv{sx}", None); link(piv); piv.location = c
            iris = uvsphere(f"{n}_iris{sx}", er * 1.005, (0, 0, 0), self.m_iris, seg=24, rings=6, theta=(0, 0.62))
            iris.rotation_euler = (math.pi / 2, 0, 0)  # cap points -Y
            iris.parent = piv
            pup = uvsphere(f"{n}_pupil{sx}", er * 1.01, (0, 0, 0), self.m_pupil, seg=20, rings=4, theta=(0, 0.3))
            pup.rotation_euler = (math.pi / 2, 0, 0); pup.parent = piv
            hl = uvsphere(f"{n}_glint{sx}", er * 0.18, (0.03 * sx * 0 - 0.025, -er * 0.92, 0.03), mat("glint", (255, 255, 255), rough=0.1, emit=(255, 255, 255), estr=2.0), seg=10, rings=6)
            hl.parent = piv
            # eyelids: shells slightly larger than the ball; rotate about X to close
            lu = lid_cap(f"{n}_lidU{sx}", er * 1.07, True, self.m_skin)
            ll = lid_cap(f"{n}_lidL{sx}", er * 1.06, False, self.m_skin)
            lpu = bpy.data.objects.new(f"{n}_lidpivU{sx}", None); link(lpu); lpu.location = c
            lpl = bpy.data.objects.new(f"{n}_lidpivL{sx}", None); link(lpl); lpl.location = c
            lu.parent = lpu; ll.parent = lpl
            for lid in (lu, ll):
                sol = lid.modifiers.new("sol", 'SOLIDIFY'); sol.thickness = 0.01
            self.eyes[sx] = dict(ball=ball, piv=piv, lu=lpu, ll=lpl, c=c, r=er)
            for o in (ball, piv, lpu, lpl):
                self.parts.append((o, 'head'))
        # brows: tube with shape keys
        self.brows = {}
        bcol = s.get('brow_col', s.get('beard_col', (236, 230, 220)))
        mb = mat(f"brow_{n}", bcol, rough=0.85, sheen=0.5, bump=0.5, bscale=60, stretch=(1, 1, 4))
        for sx in (1, -1):
            ob = self.brow_mesh(sx, mb, s.get('brow_thick', 1.0))
            self.brows[sx] = ob
            self.parts.append((ob, 'head'))
        # mouth on beard / face surface
        surf = [o for o in (self.beard, self.head, getattr(self, 'stache', None)) if o is not None]
        zc = 0.995 if self.beard is not None else 1.0
        if getattr(self, 'stache', None) is not None:
            zc = min(zc, self.stache_low - 0.008)
        ys = self.surface_y(0, zc, [o for o in surf if o is not getattr(self, 'stache', None)])
        self.mouth_c = Vector((0, (ys if ys is not None else -0.36) - 0.004, zc))
        self.mouth = self.mouth_mesh()
        self.parts.append((self.mouth, 'head'))
        self.teeth = self.teeth_mesh()
        self.parts.append((self.teeth, 'head'))
        if s.get('lip_col'):
            self.lips = self.lips_mesh(s['lip_col'])
            self.parts.append((self.lips, 'head'))
        if s.get('lashes'):
            self.build_lashes()

    def build_lashes(self):
        """Three short lashes at the outer top corner of each eye, rooted on
        the eye just in front of where it meets the skin. They are fixed to
        the head (the game copy has no moving lids), so they read at game
        scale as an eyeliner flick."""
        n = self.name; s = self.spec
        m = mat(f"lash_{n}", s.get('lash_col', (44, 30, 26)), rough=0.5)
        for sx in (1, -1):
            e = self.eyes[sx]; c = e['c']; er = e['r']
            front = Vector((0, -1, 0)); up = Vector((0, 0, 1)); out = Vector((sx, 0, 0))
            for k, (psi, L) in enumerate(((40, 0.034), (62, 0.042), (84, 0.036))):
                ps = math.radians(psi); th = math.radians(62)
                rim = up * math.cos(ps) + out * math.sin(ps)          # direction round the eye
                d = (front * math.cos(th) + rim * math.sin(th)).normalized()
                root = c + d * er * 0.99
                tipd = (rim * 1.0 + d * 0.5 + up * 0.15).normalized()
                mid = root + tipd * L * 0.5 - d * 0.004
                tip = root + tipd * L + up * 0.012 + out * 0.006
                self.parts.append((tube(f"{n}_lash{sx}_{k}", [root, mid, tip], [0.0075, 0.005, 0.0012], 6, m), 'head'))

    def lips_mesh(self, col):
        """Lips: a soft ring round the mouth's front edge in a lip colour,
        with the same shape keys as the mouth, so they follow every face."""
        n = self.name; c = self.mouth_c
        m = mat(f"lips_{n}", col, rough=0.4, coat=0.3)
        ns = 24

        def ring(key):
            out = self.mouth_outline(key)
            P, R = [], []
            for i, (x, z) in enumerate(out):
                if i % 2:
                    continue  # every other point is enough for a lip line
                top = i <= ns
                u = x / max(abs(out[0][0]), 1e-6)
                k = max(0.0, 1 - u * u)
                P.append(Vector((x * 1.04, c.y + 2.2 * x * x - 0.005, c.z + z * 1.04 + (0.004 if top else -0.004))))
                R.append(0.006 + (0.007 if top else 0.009) * k ** 0.7)
            return P, R

        P, R = ring('neutral')
        ob = ring_tube(f"{n}_lips", P, R, 6, m, normal=(0, 1, 0))
        ob.shape_key_add(name='Basis')
        for key in self.MOUTHS:
            if key == 'neutral':
                continue
            k = ob.shape_key_add(name=key)
            P2, _ = ring(key)
            tmp = ring_tube("tmp", P2, R, 6, None, normal=(0, 1, 0))
            for i, v in enumerate(tmp.data.vertices):
                k.data[i].co = v.co
            bpy.data.objects.remove(tmp)
            k.value = 0.0
        return ob

    # Pointed caps: the hat sits this high, and its brim is tipped up at the
    # front so the face has a forehead. brow_ceiling() reads the same numbers.
    CAP_TOP = 1.53
    CAP_BRIM_R, CAP_BRIM_W, CAP_BRIM_TILT = 0.355, 0.05, -0.1

    def brow_ceiling(self, x):
        """How high a brow may reach at x before it would slip under the hat
        brim (the face is built before the hat, so this is worked out from the
        brim's numbers). None for headwear with no brim over the brows."""
        if self.spec.get('head', 'cap') not in ('cap', 'tallcap'):
            return None
        R, w, a = self.CAP_BRIM_R, self.CAP_BRIM_W, self.CAP_BRIM_TILT
        front = math.sqrt(max(R * R - x * x, 0.0))
        return self.CAP_TOP + 0.03 - front * math.sin(a) - w * math.cos(a)

    def brow_mesh(self, sx, m, thick):
        n = self.name
        seg, ns = 8, 9
        extra_arch = self.spec.get('brow_arch', 0.0)  # finer, higher arched brows

        def pts_for(inner_dz, outer_dz, arch, lift):
            P = []
            for i in range(ns):
                t = i / (ns - 1)
                x = sx * (0.06 + 0.17 * t)
                z = 1.445 + lift + inner_dz * (1 - t) + outer_dz * t + (arch + extra_arch) * math.sin(math.pi * t)
                y = -0.305 - 0.06 * (1 - (2 * t - 1) ** 2) + 0.06 * t
                P.append(Vector((x, y, z)))
            return P

        rad = [0.022 * thick * (0.7 + 0.5 * math.sin(math.pi * (i / (ns - 1)) ** 0.8)) for i in range(ns)]

        def under_brim(P):
            # keep every point of the brow (its thickness included) below the
            # brim, so a raised brow stays in sight instead of sliding under it
            out = []
            for p, r in zip(P, rad):
                c = self.brow_ceiling(p.x)
                if c is not None and p.z > c - r - 0.006:
                    p = Vector((p.x, p.y, c - r - 0.006))
                out.append(p)
            return out

        base = under_brim(pts_for(0, 0, 0.02, 0))
        ob = tube(f"{n}_brow{sx}", base, rad, seg, m)
        shapes = {k: under_brim(P) for k, P in {
            'angry': pts_for(-0.07, 0.03, 0.0, -0.01),
            'worried': pts_for(0.06, -0.03, 0.01, 0.01),
            'raised': pts_for(0.0, 0.0, 0.04, 0.06),
            'low': pts_for(-0.02, -0.02, 0.0, -0.04),
        }.items()}
        ob.shape_key_add(name='Basis')
        for nm, P in shapes.items():
            k = ob.shape_key_add(name=nm)
            tmp = tube("tmp", P, rad, seg)
            for i, v in enumerate(tmp.data.vertices):
                k.data[i].co = v.co
            bpy.data.objects.remove(tmp)
        return ob

    # mouth outlines: functions of u in [-1,1] -> (top, bottom) z offsets; width
    MOUTHS = {
        'neutral': (0.07, lambda u: 0.004 - 0.006 * u * u, lambda u: -0.004 - 0.008 * (1 - u * u)),
        'smile': (0.1, lambda u: 0.025 * u * u - 0.004, lambda u: 0.025 * u * u - 0.03 * (1 - u * u) - 0.006),
        'laugh': (0.11, lambda u: 0.03 * u * u + 0.012, lambda u: 0.02 * u * u - 0.085 * (1 - u * u) ** 0.8),
        'frown': (0.08, lambda u: -0.02 * u * u + 0.008, lambda u: -0.022 * u * u - 0.004),
        'grimace': (0.11, lambda u: 0.02 - 0.004 * u * u, lambda u: -0.035 + 0.006 * u * u),
        'oh': (0.045, lambda u: 0.035 * (1 - u * u) ** 0.5, lambda u: -0.045 * (1 - u * u) ** 0.5),
        'smirk': (0.08, lambda u: 0.004 + 0.022 * max(u, 0) ** 2 - 0.004 * u, lambda u: -0.004 + 0.02 * max(u, 0) ** 2 - 0.01 * (1 - u * u)),
    }

    def mouth_outline(self, key):
        w, top, bot = self.MOUTHS[key]
        ns = 24
        P = []
        for i in range(ns + 1):  # top edge left->right
            u = -1 + 2 * i / ns
            P.append((u * w, top(u)))
        for i in range(ns - 1, 0, -1):  # bottom edge right->left
            u = -1 + 2 * i / ns
            P.append((u * w, bot(u)))
        return P

    def mouth_mesh(self):
        n = self.name
        c = self.mouth_c
        depth = 0.03

        def verts_for(key):
            out = self.mouth_outline(key)
            V = []
            for (x, z) in out:
                y = c.y + 2.2 * x * x  # wrap round the face
                V.append(Vector((x, y, c.z + z)))
            for (x, z) in out:
                y = c.y + 2.2 * x * x + depth
                V.append(Vector((x * 0.85, y, c.z + z * 0.85)))
            return V

        base = verts_for('neutral')
        m = len(base) // 2
        faces = [tuple(range(m))[::-1], tuple(range(m, 2 * m))]
        for i in range(m):
            j = (i + 1) % m
            faces.append((i, j, j + m, i + m))
        ob = build_mesh(f"{n}_mouth", base, faces, self.m_mouth)
        ob.shape_key_add(name='Basis')
        for key in self.MOUTHS:
            if key == 'neutral':
                continue
            k = ob.shape_key_add(name=key)
            for i, v in enumerate(verts_for(key)):
                k.data[i].co = v
        return ob

    def teeth_mesh(self):
        c = self.mouth_c
        ob = rbox(f"{self.name}_teeth", (0.14, 0.012, 0.026), (c.x, c.y - 0.004, c.z + 0.0), self.m_tooth, bevel=0.006)
        ob.hide_render = True
        return ob

    # ------------------------------------------------------------ hair
    # Long hair for the Knockers who have it. hairline(a) is the lowest
    # elevation (degrees above the skull centre) the hair comes down to at
    # azimuth a (0 front, 180 back); top is the highest it is built (lower
    # under a cap, which hides the rest).
    HAIR = {
        'plaits': dict(front=40, side=12, back=-30, top=56),
        'bun': dict(front=57, side=16, back=-30, top=90),
        'ponytail': dict(front=59, side=16, back=-26, top=90),
    }

    @staticmethod
    def _dir(a, e):
        a, e = math.radians(a), math.radians(e)
        return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))

    def hairline(self, a):
        h = self.HAIR[self.spec['hair']]
        a = abs((a + 180) % 360 - 180)
        if a <= 90:  # stays high across the forehead, then falls at the temples
            return h['front'] + (h['side'] - h['front']) * (a / 90) ** 2.5
        return h['side'] + (h['back'] - h['side']) * math.sin(math.radians(a - 90)) ** 1.2

    def on_hair(self, a, e, off=0.0):
        """A point on the outside of the hair (or the head where there is none)."""
        C = Vector((0, 0, 1.25))
        return self.onto(C + self._dir(a, e), off, objs=[o for o in (self.hair, self.head) if o is not None])

    def lock(self, name, ends, m, r=(0.028, 0.016), n=7, off=-0.016):
        """A lock of hair: a tapered tube laid on the hair along a path of
        (azimuth, elevation) points, a little sunk so it reads as a groove
        and ridge in the hair, not a rope on top of it."""
        pts = []
        for i in range(n):
            t = i / (n - 1) * (len(ends) - 1)
            j = min(int(t), len(ends) - 2); f = t - j
            a = ends[j][0] + (ends[j + 1][0] - ends[j][0]) * f
            e = ends[j][1] + (ends[j + 1][1] - ends[j][1]) * f
            pts.append(self.on_hair(a, e, off))
        rad = [r[0] + (r[1] - r[0]) * (i / (n - 1)) for i in range(n)]
        rad[0] *= 0.6
        return tube(name, pts, rad, 6, m)

    def combed(self, a, e_to):
        """The path of a lock combed from the hairline at azimuth a to the
        back of the head at elevation e_to. Front locks go straight over the
        top (an elevation past 90 is the far side), side locks sweep round."""
        e0 = self.hairline(a) + 4
        if abs(a) <= 35:
            return [(a, e0), (a, 90), (a, 180 - e_to)]
        back = 180 if a >= 0 else -180
        return [(a, e0), ((a + back) / 2, (e0 + e_to) / 2 + 8), (back, e_to)]

    def build_hair(self):
        """One closed mass of hair grown from the scalp: metaball balls set on
        the head inside the hairline, sized as they appear, so they fuse into
        a smooth layer about 0.07 thick with a soft hairline. Locks laid on it
        give it direction; plaits, a bun or a ponytail come out of it."""
        n = self.name; s = self.spec
        st = s.get('hair')
        self.hair = None
        if not st:
            return
        hc = s.get('hair_col', (120, 70, 40))
        m = mat(f"lhair_{n}", hc, rough=0.65, sheen=0.5, bump=0.5, bscale=60, stretch=(1, 1, 0.3), vary=0.06, vscale=9)
        lc = tuple(int(c * 0.86) for c in hc) if sum(hc) > 450 else tuple(int(c + (255 - c) * 0.14) for c in hc)
        ml = mat(f"lock_{n}", s.get('lock_col', lc), rough=0.6, sheen=0.6, bump=0.5, bscale=60, stretch=(1, 1, 0.3))
        h = self.HAIR[st]
        el = []
        e = -40.0
        while e <= h['top']:
            ring = max(1, round(64 * math.cos(math.radians(e))))
            for i in range(ring):
                a = 360.0 * i / ring
                if e < self.hairline(a):
                    continue
                back = max(0.0, -math.cos(math.radians(a)))           # fuller at the back
                edge = min(1.0, (e - self.hairline(a)) / 16.0) ** 0.7  # thinner at the hairline
                p = self.onto(Vector((0, 0, 1.25)) + self._dir(a, e), -0.004)
                el.append(dict(t='ball', co=tuple(p), r=(0.022 + 0.03 * edge) * (1 + 0.15 * back)))
            e += 5.0
        self.hair = blob(f"{n}_hairmass", el, res=0.012, mat_=m, true_size=True)
        self.hair['rk_weight'] = 2.0  # a smooth cap: the web copy can thin it more than the face
        self.parts.append((self.hair, 'head'))
        if st == 'plaits':
            self.build_plaits(m, ml)
        elif st == 'bun':
            self.build_bun(m, ml)
        elif st == 'ponytail':
            self.build_ponytail(m, ml)

    def braid(self, name, path, r0, r1, m, sway=0.028):
        """A plaited braid along path: short capsules that zig-zag from side
        to side, fused into one metaball, so it shows the crossing lobes."""
        P = [Vector(p) for p in path]
        # resample by length
        L = [0.0]
        for i in range(1, len(P)):
            L.append(L[-1] + (P[i] - P[i - 1]).length)
        N = 15
        S = []
        for k in range(N + 1):
            d = L[-1] * k / N
            j = max(i for i in range(len(L)) if L[i] <= d + 1e-9)
            j = min(j, len(P) - 2)
            f = (d - L[j]) / max(L[j + 1] - L[j], 1e-9)
            S.append(P[j].lerp(P[j + 1], f))
        el = []
        for k in range(N):
            t = (S[k + 1] - S[k]).normalized()
            side = t.cross(Vector((0, -1, 0)))
            if side.length < 0.3:
                side = t.cross(Vector((1, 0, 0)))
            side.normalize()
            r = r0 + (r1 - r0) * k / N
            sg = 1 if k % 2 else -1
            el.append(cap_between(tuple(S[k] + side * sway * sg), tuple(S[k + 1] - side * sway * sg), r))
        return blob(name, el, res=0.011, mat_=m, true_size=True), S

    def build_plaits(self, m, ml):
        n = self.name; s = self.spec
        coat = [self.coat]
        tie = mat(f"tie_{n}", s.get('tie_col', (206, 160, 80)), rough=0.4, sheen=0.3)
        for sx in (1, -1):
            root = self.on_hair(110 * sx, -4, -0.02)
            path = [root, Vector((0.37 * sx, 0.03, 1.0)), Vector((0.33 * sx, -0.14, 0.88)),
                    Vector((0.25 * sx, -0.2, 0.74)), Vector((0.2 * sx, -0.22, 0.6))]
            # lie over the shoulder and down the chest, clear of the coat and arm
            for i in range(1, len(path)):
                p = path[i]
                y = self.surface_y(p.x, p.z, coat)
                if y is not None:
                    path[i] = Vector((p.x, min(p.y, y - 0.055 + 0.01 * i), p.z))
            br, S = self.braid(f"{n}_plait{sx}", path, 0.062, 0.042, m)
            br['rk_weight'] = 3.0  # skinned to the chest, but read like the beards: keep the plaiting
            # the head carries the top of the plait, the chest the rest
            self.soft.append((br, lambda co: min(1.0, max(0.0, (co.z - 0.84) / 0.2))))
            end = S[-1]; t = (S[-1] - S[-2]).normalized()
            band = torus(f"{n}_plaittie{sx}", 0.045, 0.016, tuple(end), tie,
                         rot=Vector((0, 0, 1)).rotation_difference(t).to_euler(), seg=14, rseg=5)
            tuft = blob(f"{n}_plaittuft{sx}", [
                dict(t='ell', co=tuple(end + t * 0.05), size=(0.05, 0.045, 0.05), r=1.0),
                dict(t='ell', co=tuple(end + t * 0.1 + Vector((0.01 * sx, 0, 0))), size=(0.055, 0.04, 0.045), r=1.0),
            ], res=0.01, mat_=m, true_size=True)
            self.parts += [(band, 'spine'), (tuft, 'spine')]
            # side hair swept back from the temple into the plait, below the brim
            for k, a0 in enumerate((55, 80)):
                self.parts.append((self.lock(f"{n}_slock{sx}{k}", [(a0 * sx, 34 - 6 * k), (95 * sx, 14), (110 * sx, -2)], ml), 'head'))
            # a centre parting at the back, each half combed down into its plait
            for k, e0 in enumerate((50, 30, 8)):
                self.parts.append((self.lock(f"{n}_plock{sx}{k}", [(176 * sx, e0), (145 * sx, (e0 - 2) / 2), (112 * sx, -4)], ml), 'head'))

    def build_bun(self, m, ml):
        n = self.name; s = self.spec
        base = self.on_hair(180, 66, 0.0)
        d = (base - Vector((0, 0, 1.25))).normalized()
        c = base + d * 0.1
        bun = blob(f"{n}_bun", [dict(t='ball', co=tuple(c), r=0.15),
                                dict(t='ell', co=tuple(c + Vector((0, 0.01, -0.04))), size=(0.17, 0.15, 0.11), r=1.0)],
                   res=0.011, mat_=m, true_size=True)
        self.parts.append((bun, 'head'))
        # a coil wound round the bun, so it reads as hair twisted up
        pts, rad = [], []
        for i in range(48):
            t = i / 47
            th = math.radians(120 - 100 * t); ph = 2 * math.pi * 2.4 * t
            q = Vector((math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)))
            pts.append(c + q * 0.152); rad.append(0.03 - 0.016 * t)
        self.parts.append((tube(f"{n}_coil", pts, rad, 6, ml), 'head'))
        # combed up from the hairline all round to the bun
        for k, a in enumerate((0, 30, -30, 65, -65, 105, -105, 145, -145)):
            self.parts.append((self.lock(f"{n}_ulock{k}", self.combed(a, 64), ml, r=(0.028, 0.02)), 'head'))
        # two powder-stick hairpins through the bun, red bands at the ends
        paper = mat("chargepaper", (204, 170, 120), rough=0.8, bump=0.25, bscale=90, vary=0.1, vscale=8)
        band = mat("redband", (176, 26, 22), rough=0.55, sheen=0.3, coat=0.2, bump=0.1, bscale=60)
        for k, ang in enumerate((0.55, -0.55)):
            axis = Vector((math.cos(ang), 0.25, math.sin(ang))).normalized()
            rot = Vector((0, 0, 1)).rotation_difference(axis).to_euler()
            stick = cyl(f"{n}_pin{k}", 0.019, 0.58, tuple(c), paper, rot=rot, seg=12)
            self.parts.append((stick, 'head'))
            for sgn in (1, -1):
                b = cyl(f"{n}_pinband{k}{sgn}", 0.022, 0.04, tuple(c + axis * 0.24 * sgn), band, rot=rot, seg=12)
                self.parts.append((b, 'head'))

    def build_ponytail(self, m, ml):
        n = self.name; s = self.spec
        root = self.on_hair(180, 32, -0.02)
        # up off the crown, then falling close down the back of the head,
        # with a flick to one side at the tip
        path = [root, root + Vector((0, 0.08, 0.04)), root + Vector((0, 0.16, 0.0)), root + Vector((0.01, 0.21, -0.1)),
                root + Vector((0.02, 0.22, -0.24)), root + Vector((0.05, 0.19, -0.36)), root + Vector((0.09, 0.14, -0.42))]
        rad = [0.075, 0.09, 0.092, 0.082, 0.066, 0.045, 0.02]
        el = [cap_between(tuple(path[i]), tuple(path[i + 1]), (rad[i] + rad[i + 1]) / 2) for i in range(len(path) - 1)]
        el += [dict(t='ball', co=tuple(p), r=r) for p, r in zip(path, rad)]
        tail = blob(f"{n}_tail", el, res=0.011, mat_=m, true_size=True)
        self.parts.append((tail, 'head'))
        # strands along the tail
        for k, (dx, dz) in enumerate(((0.0, 1), (0.7, 0.7), (-0.7, 0.7))):
            pts = []
            for i, (p, r) in enumerate(zip(path[1:], rad[1:])):
                t = (path[min(i + 2, len(path) - 1)] - path[i]).normalized()
                side = t.cross(Vector((1, 0, 0))).normalized()
                pts.append(p + (side * dz + Vector((dx, 0, 0))).normalized() * r * 0.92)
            self.parts.append((tube(f"{n}_tstrand{k}", pts, [0.02, 0.022, 0.02, 0.016, 0.01, 0.004], 6, ml), 'head'))
        # the tie at the root
        bc = s.get('band_col', (214, 160, 56))
        bm = mat(f"band_{n}", bc, rough=0.7, sheen=0.4)
        t = (path[1] - path[0]).normalized()
        tie = torus(f"{n}_tie", 0.085, 0.024, tuple(path[0] + t * 0.05), bm,
                    rot=Vector((0, 0, 1)).rotation_difference(t).to_euler(), seg=24, rseg=8)
        self.parts.append((tie, 'head'))
        # combed back from the hairline to the tie
        for k, a in enumerate((0, 28, -28, 60, -60, 100, -100)):
            self.parts.append((self.lock(f"{n}_block{k}", self.combed(a, 34), ml, r=(0.028, 0.02)), 'head'))
        # a headband over the top, ear to ear, just behind the hairline
        if s.get('headband', True):
            pts = []
            for i in range(19):
                ph = math.radians(8 + 164 * i / 18)
                d = Vector((math.cos(ph), -math.sin(ph) * 0.42, math.sin(ph) * 0.91))
                pts.append(self.onto(Vector((0, 0, 1.25)) + d, 0.016, objs=[self.hair, self.head]))
            self.parts.append((tube(f"{n}_headband", pts, [0.028] * len(pts), 10, bm), 'head'))

    def build_headwear(self):
        n = self.name; s = self.spec
        hw = s.get('head', 'cap')
        hc = s.get('hat_col', (196, 52, 40))
        top = 1.48
        if hw in ('cap', 'tallcap'):
            top = self.CAP_TOP
            m = mat(f"hat_{n}", hc, rough=0.9, sheen=0.15, bump=0.35, bscale=90, vary=0.08, vscale=3)
            tall = 1.0 if hw == 'cap' else 1.35
            bend = s.get('cap_bend', 0.5)
            pts, rad = [], []
            N = 18
            for i in range(N + 1):
                t = i / N
                ang = bend * t * t * 1.8
                y = 0.06 + bend * 0.55 * t * t * tall
                z = top + 0.02 + t * 0.95 * tall - bend * 0.35 * t ** 3 * tall
                pts.append((0, y, z))
                rad.append(0.385 * (1 - t) ** 0.85 + 0.012)
            hat = tube(f"{n}_hat", pts, rad, 36, m)
            md = hat.modifiers.new("d", 'DISPLACE'); tex = bpy.data.textures.new(n + "hatt", 'CLOUDS'); tex.noise_scale = 0.3
            md.texture = tex; md.strength = 0.03; md.texture_coords = 'LOCAL'
            brim = torus(f"{n}_hatbrim", self.CAP_BRIM_R, self.CAP_BRIM_W, (0, 0.06, top + 0.03), m,
                         rot=(self.CAP_BRIM_TILT, 0, 0), scale=(1.0, 1.0, 1.0))
            self.parts += [(hat, 'head'), (brim, 'head')]
            if s.get('patch'):
                p = rbox(f"{n}_patch", (0.13, 0.04, 0.11), (0.18, -0.2, top + 0.2), mat("patchcloth", (120, 96, 60), rough=0.9, bump=0.4, bscale=150), bevel=0.01, rot=(0.6, 0, -0.5))
                self.parts.append((p, 'head'))
        elif hw == 'helmet':
            m = mat(f"helm_{n}", hc, rough=0.35, coat=0.5, bump=0.08, bscale=20, vary=0.06)
            # hard, smooth shapes: built at game density and kept whole by
            # the web export (rk_keep), since cutting a dome turns it to a cone
            dome = uvsphere(f"{n}_helm", 0.41, (0, 0.02, top - 0.03), m, seg=32, rings=10, theta=(0, math.pi * 0.52), scale=(1, 1.05, 1.0))
            sol = dome.modifiers.new("sol", 'SOLIDIFY'); sol.thickness = 0.03
            rim = torus(f"{n}_helmrim", 0.42, 0.035, (0, 0.0, top - 0.05), m, scale=(1, 1.1, 1), seg=40, rseg=8)
            dome['rk_keep'] = rim['rk_keep'] = True
            ridge = tube(f"{n}_ridge", [(0, -0.37, top + 0.05), (0, -0.2, top + 0.3), (0, 0.1, top + 0.37), (0, 0.38, top + 0.18)], [0.03] * 4, 12, m)
            lamp = cyl(f"{n}_lamp", 0.09, 0.1, (0, -0.42, top + 0.1), mat("lampbody", (60, 60, 64), rough=0.3, metal=0.8), rot=(math.pi / 2, 0, 0), bevel=0.01)
            lens = cyl(f"{n}_lens", 0.07, 0.02, (0, -0.475, top + 0.1), mat("lampglass", (255, 236, 190), emit=(255, 226, 170), estr=12), rot=(math.pi / 2, 0, 0))
            self.parts += [(dome, 'head'), (rim, 'head'), (ridge, 'head'), (lamp, 'head'), (lens, 'head')]
        elif hw == 'beanie':
            # worn back on the head so the big eyes stay clear: the cuff sits
            # just above the eyes and is sized to the skull at that height
            m = mat(f"bean_{n}", hc, rough=0.95, sheen=0.6, bump=0.6, bscale=10, stretch=(4, 4, 0.4), vary=0.06)
            eye_top = max(e['c'].z + e['r'] for e in self.eyes.values())
            zc = eye_top + 0.075
            rx = self.radius_at(self.head, zc, 'x'); ry = self.radius_at(self.head, zc, 'y')
            cuff = torus(f"{n}_cuff", 1.0, 0.065, (0, 0.0, zc), m, scale=(rx + 0.03, ry + 0.03, 1.0), seg=40, rseg=8)
            dome = uvsphere(f"{n}_beanie", 1.0, (0, 0.0, zc), m, seg=32, rings=10, theta=(0, math.pi * 0.5),
                            scale=(rx + 0.04, ry + 0.04, 0.34))
            dome['rk_keep'] = cuff['rk_keep'] = True
            pom = blob(f"{n}_pom", [dict(t='ball', co=(0, 0.02, zc + 0.4), r=0.11)], res=0.012, true_size=True,
                       mat_=mat(f"pom_{n}", s.get('pom_col', (240, 236, 226)), rough=0.95, sheen=0.8, bump=1.0, bscale=200),
                       disp=dict(type='STUCCI', scale=0.03, strength=0.03))
            self.parts += [(dome, 'head'), (cuff, 'head'), (pom, 'head')]
        elif hw == 'mohawk':
            m = mat(f"hawk_{n}", s.get('hair_col', (30, 26, 26)), rough=0.7, sheen=0.4, bump=0.5, bscale=80, stretch=(1, 1, 0.3),
                    blush=[((0, 0.0, 1.95), 0.32, s.get('hair_tip', (200, 60, 30)))])
            # The crest grows out of the skull: each tuft's root is found on
            # the head and sunk into it, so no gap shows between hair and scalp.
            el = []
            for i in range(7):
                t = i / 6
                y = -0.26 + 0.52 * t
                h = 0.2 + 0.09 * math.sin(math.pi * t)
                root = self.onto((0, y, 2.0), 0.0)
                el.append(dict(t='ell', co=(0, root.y, root.z + 0.55 * h), size=(0.085, 0.08, h), r=1.0,
                               rot=(-0.35 + 0.7 * t, 0, 0)))
            hawk = blob(f"{n}_hawk", el, res=0.012, mat_=m, true_size=True, disp=dict(type='STUCCI', scale=0.04, strength=0.03))
            # shaved sides: a thin layer of stubble that follows the scalp
            stub = uvsphere(f"{n}_stub", 0.376, (0, 0, 1.25), mat(f"stub_{n}", s.get('hair_col', (30, 26, 26)), rough=0.9, bump=0.8, bscale=300), seg=32, rings=8, theta=(0, math.pi * 0.36))
            stub['rk_keep'] = True
            sw = stub.modifiers.new("fit", 'SHRINKWRAP'); sw.target = self.head; sw.wrap_method = 'NEAREST_SURFACEPOINT'; sw.offset = 0.004
            self.parts += [(hawk, 'head'), (stub, 'head')]
        elif hw == 'bandana':
            m = mat(f"band_{n}", hc, rough=0.85, sheen=0.4, bump=0.3, bscale=100, vary=0.08)
            dome = uvsphere(f"{n}_band", 0.39, (0, 0.0, 1.27), m, seg=32, rings=10, theta=(0, math.pi * 0.42), scale=(1.03, 1.03, 1.03))
            dome['rk_keep'] = True
            sw = dome.modifiers.new("fit", 'SHRINKWRAP'); sw.target = self.head; sw.wrap_method = 'NEAREST_SURFACEPOINT'; sw.offset = 0.02
            knot = blob(f"{n}_knot", [dict(t='ell', co=(0.0, 0.4, 1.45), size=(0.08, 0.06, 0.06), r=0.9),
                                      cap_between((0.0, 0.42, 1.43), (0.12, 0.55, 1.22), 0.05),
                                      cap_between((0.0, 0.42, 1.43), (-0.08, 0.56, 1.2), 0.045)], res=0.012, mat_=m)
            # wild hair poking out
            hm = mat(f"hair_{n}", s.get('hair_col', (210, 200, 190)), rough=0.8, sheen=0.5, bump=0.6, bscale=60)
            # frizzy hair escaping under the bandana: a thick puff round the
            # sides and back that grows from the scalp, with short singed
            # tufts sticking out of it
            rnd = random.Random(7)
            hel = []
            for i in range(13):
                a = math.radians(70 + 220 * i / 12)          # from one temple, round the back, to the other
                d = Vector((math.sin(a), -math.cos(a), 0))
                root = self.onto((d.x, d.y, 1.3 + rnd.uniform(-0.03, 0.03)), 0.0)
                hel.append(dict(t='ell', co=tuple(root), size=(0.1, 0.1, 0.085), r=1.0))
                if i % 2 == 0:
                    tip = root + d * rnd.uniform(0.09, 0.13) + Vector((0, 0, rnd.uniform(-0.03, 0.07)))
                    hel.append(cap_between(tuple(root), tuple(tip), rnd.uniform(0.028, 0.036)))
            hair = blob(f"{n}_hair", hel, res=0.013, mat_=hm, true_size=True, disp=dict(type="STUCCI", scale=0.035, strength=0.035))
            self.parts += [(dome, 'head'), (knot, 'head'), (hair, 'head')]
        elif hw == 'tophat':
            m = mat(f"top_{n}", hc, rough=0.7, sheen=0.3, bump=0.15, bscale=60)
            crown = cyl(f"{n}_crown", 0.27, 0.42, (0, 0.04, top + 0.22), m, r2=0.3, bevel=0.02)
            brim = cyl(f"{n}_tbrim", 0.46, 0.025, (0, 0.04, top + 0.02), m, bevel=0.01)
            band = cyl(f"{n}_tband", 0.276, 0.07, (0, 0.04, top + 0.07), mat("hatband", (140, 40, 34), rough=0.5, sheen=0.3))
            self.parts += [(crown, 'head'), (brim, 'head'), (band, 'head')]

    def build_extras(self):
        n = self.name; s = self.spec
        ex = s.get('extras', [])
        top = 1.5
        if 'goggles_up' in ex or 'goggles' in ex:
            up = 'goggles_up' in ex
            zc = top - 0.02 if up else 1.33
            yc = -0.34 if up else -0.37
            rim = mat("gogrim", (186, 140, 70), rough=0.3, metal=1.0)
            glass = mat("goglass", (120, 170, 160), rough=0.05, trans=0.6, coat=1.0)
            for sx in (1, -1):
                r = torus(f"{n}_gog{sx}", 0.075, 0.025, (0.14 * sx, yc, zc), rim, rot=(math.pi / 2 + (0.5 if up else 0), 0, 0))
                g = cyl(f"{n}_gl{sx}", 0.072, 0.02, (0.14 * sx, yc - 0.005, zc), glass, rot=(math.pi / 2 + (0.5 if up else 0), 0, 0))
                self.parts += [(r, 'head'), (g, 'head')]
            # the strap runs from one rim round the back of the head to the
            # other, laid on the head (and over the bandana when there is one)
            lift = 0.04 if s.get('head') == 'bandana' else 0.02
            pts = []
            for i in range(25):
                a = math.radians(28 + 304 * i / 24)
                z = zc - 0.02 - 0.07 * (1 - math.cos(a)) / 2 * (1 if up else 0)
                rr = math.sqrt(max(0.37 ** 2 - (z - 1.25) ** 2, 0.01))   # aim at that height on the skull
                pts.append(tuple(self.onto((rr * math.sin(a), -rr * math.cos(a), z), lift)))
            strap = tube(f"{n}_strap", pts, [0.02] * len(pts), 10, mat("strap", (60, 44, 34), rough=0.6))
            self.parts.append((strap, 'head'))
        if 'shades' in ex:
            # round smoked glasses: a rim and a lens just in front of each eye,
            # a bridge over the nose and temples that run back along the head
            dark = mat("shadeglass", (40, 46, 54), rough=0.05, coat=1.0, metal=0.3)
            fr = mat("shadeframe", (30, 30, 32), rough=0.3)
            fronts = {}
            for sx in (1, -1):
                e = self.eyes[sx]; er = e['r']
                fc = Vector((e['c'].x, e['c'].y - er - 0.025, e['c'].z))
                fronts[sx] = fc
                rim = torus(f"{n}_shaderim{sx}", er * 1.08, 0.012, tuple(fc), fr, rot=(math.pi / 2, 0, 0), seg=24, rseg=6)
                lens = cyl(f"{n}_shade{sx}", er * 1.06, 0.008, tuple(fc + Vector((0, 0.004, 0))), dark, rot=(math.pi / 2, 0, 0), seg=24)
                self.parts += [(rim, 'head'), (lens, 'head')]
            a, b = fronts[-1], fronts[1]
            mid = self.onto((0, -0.6, (a.z + b.z) / 2 + 0.03), 0.012)
            br = tube(f"{n}_bridge", [tuple(a + Vector((self.eyes[-1]['r'] * 1.05, 0, 0.01))), tuple(mid),
                                      tuple(b + Vector((-self.eyes[1]['r'] * 1.05, 0, 0.01)))], [0.011] * 3, 8, fr)
            self.parts.append((br, 'head'))
            for sx in (1, -1):
                f = fronts[sx]; er = self.eyes[sx]['r']
                pts = [tuple(f + Vector((sx * er * 1.06, 0, 0.0)))]
                for x, y in ((0.27, -0.2), (0.33, -0.08), (0.35, 0.04)):
                    pts.append(tuple(self.onto((sx * x, y, f.z), 0.012)))
                self.parts.append((tube(f"{n}_temple{sx}", pts, [0.011] * len(pts), 8, fr), 'head'))
        if 'specs' in ex:
            # round wire spectacles: a thin brass rim round each eye with no
            # glass (the game copy has no see-through parts), a bridge resting
            # on the nose and temples laid along the head to the ears
            fr = self.m_brass
            fronts = {}
            for sx in (1, -1):
                e = self.eyes[sx]; er = e['r']
                fc = Vector((e['c'].x, e['c'].y - er * 0.72, e['c'].z))
                fronts[sx] = fc
                rim = torus(f"{n}_specrim{sx}", er * 1.12, 0.013, tuple(fc), fr, rot=(math.pi / 2, 0, 0), seg=28, rseg=6)
                self.parts.append((rim, 'head'))
            a, b = fronts[-1], fronts[1]
            mid = self.onto((0, -0.6, (a.z + b.z) / 2 + 0.05), 0.01)  # an arch over the top of the nose
            br = tube(f"{n}_specbridge", [tuple(a + Vector((self.eyes[-1]['r'] * 1.12, 0, 0.012))), tuple(mid),
                                          tuple(b + Vector((-self.eyes[1]['r'] * 1.12, 0, 0.012)))], [0.012] * 3, 8, fr)
            self.parts.append((br, 'head'))
            for sx in (1, -1):
                f = fronts[sx]; er = self.eyes[sx]['r']
                pts = [tuple(f + Vector((sx * er * 1.12, 0, 0.0)))]
                for x, y in ((0.27, -0.2), (0.33, -0.08), (0.35, 0.04)):
                    pts.append(tuple(self.onto((sx * x, y, f.z), 0.012)))
                self.parts.append((tube(f"{n}_spectemple{sx}", pts, [0.011] * len(pts), 8, fr), 'head'))
        if 'eyepatch' in ex:
            # a leather patch over the right eye, held by a strap that lies on
            # the skull from the patch, over the brow and round behind the ear
            pm = mat("patchleather", (26, 22, 22), rough=0.5, coat=0.2)
            e = self.eyes[-1]; er = e['r']
            pc = Vector((e['c'].x, e['c'].y - er * 0.55, e['c'].z))
            p = blob(f"{n}_eyepatch", [dict(t='ell', co=tuple(pc), size=(er * 1.25, er * 0.55, er * 1.1), r=1.0)],
                     res=0.008, mat_=pm, true_size=True)
            path = [(-0.22, -0.3, 1.4), (-0.12, -0.25, 1.53), (0.05, -0.18, 1.6), (0.22, -0.08, 1.55),
                    (0.33, 0.04, 1.42), (0.34, 0.14, 1.3)]
            pts = [tuple(pc + Vector((-er * 0.9, 0.01, er * 0.6)))] + [tuple(self.onto(q, 0.014)) for q in path]
            strap = tube(f"{n}_pstrap", pts, [0.016] * len(pts), 8, pm)
            self.parts += [(p, 'head'), (strap, 'head')]
            for o in [e['ball']] + list(e['piv'].children):
                o.hide_render = True
        if 'scar' in ex:
            # a healed scar on the skin beside the left eye, brow to cheek
            path = [(0.25, -0.3, 1.48), (0.27, -0.3, 1.38), (0.275, -0.3, 1.28), (0.26, -0.3, 1.2)]
            pts = [tuple(self.onto(q, 0.003)) for q in path]
            sc = tube(f"{n}_scar", pts, [0.006, 0.01, 0.01, 0.006], 6, mat("scar", (190, 120, 110), rough=0.4))
            self.parts.append((sc, 'head'))
        if 'scarf' in ex:
            m = mat(f"scarf_{n}", s.get('scarf_col', (200, 90, 110)), rough=0.95, sheen=0.6, bump=0.6, bscale=12, stretch=(4, 4, 0.5))
            r1 = self.radius_at(self.coat, 0.88, 'x'); r2 = self.radius_at(self.coat, 0.88, 'y')
            sc = torus(f"{n}_scarf", 1.0, 0.06, (0, 0.0, 0.9), m, scale=(r1 + 0.03, r2 + 0.03, 1.0))
            tail = blob(f"{n}_scarftail", [cap_between((0.16, -r2 - 0.02, 0.86), (0.22, -r2 - 0.05, 0.6), 0.055)], res=0.012, mat_=m)
            self.parts += [(sc, 'spine'), (tail, 'spine')]
        if 'bandana_neck' in ex:
            m = mat(f"nband_{n}", s.get('scarf_col', (140, 36, 30)), rough=0.85, sheen=0.4, bump=0.3, bscale=100)
            r1 = self.radius_at(self.coat, 0.88, 'x'); r2 = self.radius_at(self.coat, 0.88, 'y')
            sc = torus(f"{n}_nband", 1.0, 0.05, (0, 0.0, 0.9), m, scale=(r1 + 0.025, r2 + 0.025, 1.0))
            tri = blob(f"{n}_ntri", [dict(t='ell', co=(0, -0.24, 0.8), size=(0.13, 0.05, 0.1), r=0.9)], res=0.01, mat_=m)
            self.parts += [(sc, 'spine'), (tri, 'spine')]
        if 'vest' in ex:
            m = mat(f"vest_{n}", s.get('vest_col', (110, 72, 42)), rough=0.5, coat=0.3, bump=0.2, bscale=40, vary=0.1)
            v = blob(f"{n}_vest", [dict(t='ell', co=(0.17, 0.02, 0.66), size=(0.2, 0.31, 0.27), r=0.95),
                                   dict(t='ell', co=(-0.17, 0.02, 0.66), size=(0.2, 0.31, 0.27), r=0.95),
                                   dict(t='ell', co=(0, 0.1, 0.66), size=(0.33, 0.25, 0.27), r=0.95)], res=0.016, mat_=m)
            self.parts.append((v, 'spine'))
        if 'satchel' in ex:
            parts = satchel(f"{n}_sat", (0.0, 0.36 * s.get('girth', 1.0), 0.62), worn=True)
            # lay the strap on the coat instead of a fixed ring, so it hugs any girth
            old = parts.pop()
            dark = old.active_material
            bpy.data.objects.remove(old)
            tilt = Matrix.Rotation(0.75, 3, 'Y')
            C = Vector((0, 0, 0.7))
            loop = [self.onto(C + tilt @ Vector((0.4 * math.cos(t), 0.4 * math.sin(t), 0)), 0.014,
                              objs=[self.coat], centre=tuple(C))
                    for t in (2 * math.pi * i / 32 for i in range(32))]
            parts.append(ring_tube(f"{n}_sat_strap", loop, [0.02] * len(loop), 6, dark,
                                   normal=tuple(tilt @ Vector((0, 0, 1)))))
            self.parts += [(o, 'spine') for o in parts]
        if 'hem' in ex:
            # a scalloped ruffle round the hem of the coat, like a petticoat edge
            m = mat(f"hem_{n}", s.get('hem_col', (236, 226, 204)), rough=0.85, sheen=0.5, bump=0.4, bscale=80)
            zh = 0.17
            rx = self.radius_at(self.coat, zh, 'x'); ry = self.radius_at(self.coat, zh, 'y')
            pts, rad = [], []
            for i in range(96):
                a = 2 * math.pi * i / 96
                w = math.cos(18 * a)
                pts.append((math.sin(a) * (rx + 0.012), -math.cos(a) * (ry + 0.012), zh + 0.012 * w))
                rad.append(0.03 + 0.008 * w)
            self.parts.append((ring_tube(f"{n}_hem", pts, rad, 8, m, normal=(0, 0, 1)), 'spine'))
        if 'apron' in ex:
            # a work apron laid on the front of the coat: a bib above the
            # belt and a wider skirt below it, tucked under the belt
            m = mat(f"apron_{n}", s.get('apron_col', (232, 222, 198)), rough=0.85, sheen=0.3, bump=0.3, bscale=90, vary=0.05)
            cols, rows = 14, 18
            z0, z1 = 0.24, 0.8
            V, F = [], []
            for j in range(rows + 1):
                z = z0 + (z1 - z0) * j / rows
                hw = 0.12 if z > 0.6 else 0.12 + (0.6 - z) * 0.36
                for i in range(cols + 1):
                    x = -hw + 2 * hw * i / cols
                    y = self.surface_y(x, z, [self.coat])
                    V.append(Vector((x, (y if y is not None else -0.3) - 0.014, z)))
            for j in range(rows):
                for i in range(cols):
                    a = j * (cols + 1) + i
                    F.append((a, a + 1, a + cols + 2, a + cols + 1))
            ap = build_mesh(f"{n}_apron", V, F, m)
            sol = ap.modifiers.new("sol", 'SOLIDIFY'); sol.thickness = 0.012; sol.offset = 1.0
            pk = rbox(f"{n}_pocket", (0.16, 0.02, 0.1), (0.07, self.surface_y(0.07, 0.34, [self.coat]) - 0.028, 0.34),
                      mat(f"apron2_{n}", tuple(int(c * 0.9) for c in s.get('apron_col', (232, 222, 198))), rough=0.85), bevel=0.012)
            self.parts += [(ap, 'spine'), (pk, 'spine')]
        if 'whistle' in ex:
            # the shift whistle on a cord round the neck
            cord = mat("whistlecord", (60, 44, 34), rough=0.6)
            r1 = self.radius_at(self.coat, 0.88, 'x'); r2 = self.radius_at(self.coat, 0.88, 'y')
            ring = torus(f"{n}_cord", 1.0, 0.012, (0, 0.0, 0.89), cord, scale=(r1 + 0.012, r2 + 0.012, 1.0), seg=40, rseg=6)
            wy = self.surface_y(0, 0.7, [self.coat]) - 0.035
            w = Vector((0, wy, 0.7))
            for sx in (1, -1):
                top = Vector((0.11 * sx, (self.surface_y(0.11 * sx, 0.87, [self.coat]) or -0.25) - 0.012, 0.87))
                mid = (top + w) / 2 + Vector((0, -0.015, 0))
                self.parts.append((tube(f"{n}_cordv{sx}", [top, mid, w + Vector((0.012 * sx, 0, 0.02))], [0.011] * 3, 6, cord), 'spine'))
            body = cyl(f"{n}_whistle", 0.024, 0.085, tuple(w + Vector((0.02, -0.005, 0))), self.m_brass, rot=(0, math.pi / 2, 0), seg=12, bevel=0.004)
            mouth = rbox(f"{n}_whistlem", (0.05, 0.03, 0.022), tuple(w + Vector((-0.04, -0.005, 0.004))), self.m_brass, bevel=0.006)
            self.parts += [(ring, 'spine'), (body, 'spine'), (mouth, 'spine')]
        if 'pickaxe' in ex:
            self.pick = pickaxe(f"{n}_pick")
            hx, hy, hz = self.arm_pts[-1][2]
            for o in self.pick:
                o.rotation_euler = (0.25, -0.2, 0)
                o.location = (hx - 0.02, hy - 0.08, hz - 0.12)
            self.parts += [(o, 'hand.R') for o in self.pick]

    # -------------------------------------------------------------- rig
    BONES = {
        'root': ((0, 0, 0), (0, 0, 0.2), None),
        'spine': ((0, 0, 0.25), (0, 0, 0.9), 'root'),
        'head': ((0, 0, 0.92), (0, 0, 1.45), 'spine'),
        'foot.L': ((0.17, 0, 0.25), (0.17, -0.15, 0.08), 'root'),
        'foot.R': ((-0.17, 0, 0.25), (-0.17, -0.15, 0.08), 'root'),
    }

    def build_rig(self):
        n = self.name
        ad = bpy.data.armatures.new(f"{n}_rigdata")
        arm = bpy.data.objects.new(f"{n}_rig", ad)
        link(arm)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode='EDIT')
        eb = ad.edit_bones
        bones = dict(self.BONES)
        for sx, side in ((1, 'L'), (-1, 'R')):
            sh, el_, wr = self.arm_pts[sx]
            hand_end = Vector(wr) + Vector((0.03 * sx, -0.04, -0.2))
            bones[f'arm_up.{side}'] = (sh, el_, 'spine')
            bones[f'arm_lo.{side}'] = (el_, wr, f'arm_up.{side}')
            bones[f'hand.{side}'] = (wr, tuple(hand_end), f'arm_lo.{side}')
        for name, (h, t, par) in bones.items():
            b = eb.new(name); b.head = h; b.tail = t
            if par:
                b.parent = eb[par]
                if name.startswith('arm_lo') or name.startswith('hand'):
                    b.use_connect = True
        bpy.ops.object.mode_set(mode='OBJECT')
        self.rig = arm
        self.bone_defs = bones
        # skin the coat with distance-based weights
        coat = self.coat
        for bn in bones:
            coat.vertex_groups.new(name=bn)
        segs = {bn: (Vector(h), Vector(t)) for bn, (h, t, _) in bones.items()}
        use = ['spine', 'arm_up.L', 'arm_lo.L', 'arm_up.R', 'arm_lo.R', 'hand.L', 'hand.R']
        for v in coat.data.vertices:
            p = v.co
            ws = []
            for bn in use:
                a, b = segs[bn]
                ab = b - a
                t = max(0, min(1, (p - a).dot(ab) / ab.length_squared))
                d = (a + ab * t - p).length
                sigma = 0.09 if bn != 'spine' else 0.16
                ws.append((math.exp(-(d / sigma) ** 2), bn))
            # spine dominates the trunk
            if abs(p.x) < 0.25:
                ws = [(w * (0.15 if bn != 'spine' else 1.0), bn) for w, bn in ws]
            ws.sort(reverse=True)
            ws = ws[:2]
            tot = sum(w for w, _ in ws) or 1.0
            for w, bn in ws:
                coat.vertex_groups[bn].add([v.index], w / tot, 'REPLACE')
        md = coat.modifiers.new("rig", 'ARMATURE'); md.object = arm
        coat.parent = arm
        # parts that bend between head and chest (long plaits): weights blend
        # from the head bone to the spine down their length
        for ob, fn in self.soft:
            gh = ob.vertex_groups.new(name='head'); gs = ob.vertex_groups.new(name='spine')
            for v in ob.data.vertices:
                w = fn(v.co)
                if w > 0:
                    gh.add([v.index], w, 'REPLACE')
                if w < 1:
                    gs.add([v.index], 1 - w, 'REPLACE')
            md = ob.modifiers.new("rig", 'ARMATURE'); md.object = arm
            ob.parent = arm
        # rigid parts parented to bones (BONE parenting uses the bone tail)
        bpy.context.view_layer.update()
        for ob, bn in self.parts:
            if ob.parent is not None and ob.parent.type == 'EMPTY' and ob.parent not in [o for o, _ in self.parts]:
                pass
            if ob.parent is not None and ob.parent is not arm and ob.type != 'EMPTY' and ob.parent.type == 'EMPTY':
                continue
            mw = ob.matrix_world.copy()
            ob.parent = arm; ob.parent_type = 'BONE'; ob.parent_bone = bn
            bone = ad.bones[bn]
            pm = arm.matrix_world @ bone.matrix_local @ Matrix.Translation((0, bone.length, 0))
            ob.matrix_parent_inverse = pm.inverted()
            ob.matrix_world = mw
        # IK targets for arms
        self.ik = {}
        for sx, side in ((1, 'L'), (-1, 'R')):
            tgt = bpy.data.objects.new(f"{n}_ik{side}", None); link(tgt)
            tgt.location = self.arm_pts[sx][2]
            pole = bpy.data.objects.new(f"{n}_pole{side}", None); link(pole)
            pole.location = (0.6 * sx, 0.5, 0.6)
            pb = arm.pose.bones[f'arm_lo.{side}']
            c = pb.constraints.new('IK'); c.target = tgt; c.chain_count = 2
            c.pole_target = pole; c.pole_angle = math.radians(-90 if sx > 0 else -90)
            tgt.parent = arm; pole.parent = arm
            self.ik[sx] = (tgt, pole, c)
        arm.location = self.loc
        arm.rotation_euler = (0, 0, self.face_dir)
        self.set_ik(False)

    def set_ik(self, on):
        for sx in self.ik:
            self.ik[sx][2].mute = not on

    # -------------------------------------------------------------- expressions & poses
    def express(self, mouth='neutral', brow=None, lids=(0.0, 0.0), look=(0, 0), teeth=False, lid_tilt=0.0,
                squash=1.0, blush=None):
        # mouth shape key
        kb = self.mouth.data.shape_keys.key_blocks
        for k in kb:
            if k.name != 'Basis':
                k.value = 0.0
        if mouth != 'neutral':
            kb[mouth].value = 1.0
        if getattr(self, 'lips', None) is not None:  # the lips follow the mouth
            for k in self.lips.data.shape_keys.key_blocks:
                k.value = 1.0 if k.name == mouth else 0.0
        for sx, ob in self.brows.items():
            kbb = ob.data.shape_keys.key_blocks
            for k in kbb:
                if k.name != 'Basis':
                    k.value = 0.0
            if brow:
                for nm, v in (brow.items() if isinstance(brow, dict) else [(brow, 1.0)]):
                    kbb[nm].value = v
        up, lo = lids
        for sx, e in self.eyes.items():
            tilt = lid_tilt * sx
            # upper lid: 0 open (-55deg back) .. 1 closed
            e['lu'].rotation_euler = (math.radians(-62 + 95 * up), math.radians(tilt), 0)
            e['ll'].rotation_euler = (math.radians(58 - 80 * lo), math.radians(-tilt * 0.5), 0)
            e['piv'].rotation_euler = (math.radians(look[1]), 0, math.radians(look[0]))
        self.teeth.hide_render = not teeth
        if teeth:
            c = self.mouth_c
            if mouth == 'grimace':
                self.teeth.scale = (0.72, 1, 1.2); self.teeth.location = (c.x, c.y + 0.002, c.z - 0.006)
            elif mouth == 'laugh':
                self.teeth.scale = (0.7, 1, 0.55); self.teeth.location = (c.x, c.y + 0.002, c.z + 0.008)
            elif mouth == 'smirk':
                self.teeth.scale = (0.35, 1, 0.5); self.teeth.location = (c.x + 0.03, c.y + 0.0, c.z + 0.004)
            else:
                self.teeth.scale = (0.6, 1, 0.5); self.teeth.location = (c.x, c.y + 0.002, c.z + 0.0)

    def pose(self, kind='idle', head=(0, 0, 0), lean=(0, 0, 0)):
        """Pose via IK hand targets (rig-local coords) plus head and spine rotations."""
        arm = self.rig
        H = {
            'idle': {1: (0.44, -0.1, 0.36), -1: (-0.44, -0.1, 0.36)},
            'cheer': {1: (0.42, -0.05, 1.55), -1: (-0.42, -0.05, 1.55)},
            'wave': {1: (0.5, -0.1, 1.45), -1: (-0.55, -0.08, 0.42)},
            'fists': {1: (0.36, -0.38, 0.95), -1: (-0.36, -0.38, 0.95)},
            'crossed': {1: (-0.12, -0.42, 0.62), -1: (0.12, -0.44, 0.68)},
            'hips': {1: (0.42, -0.05, 0.56), -1: (-0.42, -0.05, 0.56)},
            'giggle': {1: (0.1, -0.55, 1.0), -1: (-0.1, -0.55, 0.98)},
            'shrug': {1: (0.62, -0.25, 0.75), -1: (-0.62, -0.25, 0.75)},
            'cover': {1: (0.2, -0.5, 1.25), -1: (-0.2, -0.5, 1.25)},
            'shoulder': {1: (0.55, -0.08, 0.42), -1: (-0.36, -0.2, 0.98)},
            'run': {1: (0.45, -0.35, 0.62), -1: (-0.45, 0.3, 0.55)},
            'drink': {1: (0.55, -0.08, 0.42), -1: (-0.12, -0.5, 1.08)},
            'hold': {1: (0.2, -0.45, 0.72), -1: (-0.2, -0.45, 0.72)},
        }[kind]
        self.set_ik(kind != 'rest')
        for sx, p in H.items():
            self.ik[sx][0].location = p
        pb = arm.pose.bones
        for b in pb:
            b.rotation_mode = 'XYZ'
        pb['head'].rotation_euler = tuple(math.radians(a) for a in head)
        pb['spine'].rotation_euler = tuple(math.radians(a) for a in lean)
        bpy.context.view_layer.update()


# ------------------------------------------------------------------ props

def pickaxe(name):
    wood = mat("pickwood", (120, 78, 44), rough=0.6, bump=0.4, bscale=40, stretch=(1, 1, 0.1), vary=0.12)
    iron = mat("pickiron", (96, 98, 104), rough=0.35, metal=1.0, bump=0.2, bscale=60)
    handle = tube(name + "_h", [(0, 0, -0.25), (0, 0, 0.3), (0, 0, 0.75)], [0.03, 0.032, 0.034], 12, wood)
    head = tube(name + "_x", [(-0.36, 0, 0.62), (-0.15, 0, 0.75), (0, 0, 0.78), (0.15, 0, 0.75), (0.36, 0, 0.62)],
                [0.008, 0.035, 0.045, 0.035, 0.008], 12, iron)
    return [handle, head]


def satchel(name, loc, worn=False, scale=1.0):
    leather = mat("satleather", (122, 78, 46), rough=0.5, coat=0.25, bump=0.3, bscale=50, vary=0.12)
    dark = mat("satdark", (74, 46, 28), rough=0.5, coat=0.2, bump=0.2, bscale=50)
    s = scale
    x, y, z = loc
    body = rbox(name + "_b", (0.34 * s, 0.16 * s, 0.26 * s), (x, y, z), leather, bevel=0.05 * s)
    flap = rbox(name + "_f", (0.36 * s, 0.17 * s, 0.12 * s), (x, y + (0.012 if worn else -0.012) * s, z + 0.1 * s), dark, bevel=0.04 * s)
    buckle = rbox(name + "_k", (0.06 * s, 0.03 * s, 0.05 * s), (x, y + (0.095 if worn else -0.095) * s, z + 0.04 * s), mat("brass", (206, 160, 80), rough=0.3, metal=1.0), bevel=0.008)
    parts = [body, flap, buckle]
    # powder sticks poking out with red wraps and fuses
    stick = mat("powderstick", (186, 60, 44), rough=0.6, bump=0.2, bscale=80)
    fuse = mat("fusecord", (170, 140, 96), rough=0.9, bump=0.6, bscale=200)
    for i, dx in enumerate((-0.08, 0.0, 0.08)):
        c = cyl(name + f"_s{i}", 0.035 * s, 0.18 * s, (x + dx * s, y, z + 0.2 * s), stick, rot=(0, 0.12 * (i - 1), 0))
        f = tube(name + f"_fz{i}", [(x + dx * s, y, z + 0.29 * s), (x + (dx + 0.02) * s, y - 0.02 * s, z + 0.36 * s), (x + (dx + 0.05) * s, y, z + 0.4 * s)], [0.008 * s] * 3, 6, fuse)
        parts += [c, f]
    if worn:
        strap = torus(name + "_strap", 0.36, 0.02, (0, 0.0, 0.7), dark, rot=(0, 0.75, 0), scale=(1.0, 1.0, 1.0))
        parts.append(strap)
    return parts


# ------------------------------------------------------------------ Redknock items (canon: guild stores of the Knockers)

def knock_charge(name, loc=(0, 0, 0), s=1.0, spark=(255, 170, 60), lit=True, glow=1.0):
    """Red-band knock charge: three kraft-wrapped powder sticks bound by the guild's red band, fuse with an ember."""
    paper = mat("chargepaper", (204, 170, 120), rough=0.8, bump=0.25, bscale=90, vary=0.1, vscale=8)
    band = mat("redband", (176, 26, 22), rough=0.55, sheen=0.3, coat=0.2, bump=0.1, bscale=60)
    cord = mat("fusecord", (170, 140, 96), rough=0.9, bump=0.6, bscale=200)
    x, y, z = loc
    parts = []
    for i, (dx, dy) in enumerate(((-0.075, 0.03), (0.075, 0.03), (0.0, -0.06))):
        parts.append(cyl(name + f"_st{i}", 0.08 * s, 0.42 * s, (x + dx * s, y + dy * s, z + 0.21 * s), paper, seg=24, bevel=0.012 * s))
    for zz in (0.12, 0.3):
        parts.append(torus(name + f"_band{zz}", 0.135 * s, 0.03 * s, (x, y, z + zz * s), band, scale=(1.0, 0.95, 1.4)))
    # knot of the band
    parts.append(blob(name + "_knot", [dict(t='ell', co=(x, y - 0.15 * s, z + 0.3 * s), size=(0.05 * s, 0.03 * s, 0.04 * s), r=1.2)], res=0.01 * s, mat_=band))
    fz = [(x, y - 0.06 * s, z + 0.42 * s), (x + 0.02 * s, y - 0.08 * s, z + 0.52 * s), (x + 0.07 * s, y - 0.05 * s, z + 0.58 * s), (x + 0.1 * s, y - 0.03 * s, z + 0.6 * s)]
    parts.append(tube(name + "_fuse", fz, [0.013 * s] * 4, 8, cord))
    if lit:
        em = mat(f"ember_{spark}", spark, emit=spark, estr=40 * glow, rough=0.5)
        parts.append(uvsphere(name + "_ember", 0.03 * s, fz[-1], em, seg=12, rings=8))
        core = mat("embercore", (255, 250, 220), emit=(255, 246, 210), estr=60 * glow)
        parts.append(uvsphere(name + "_core", 0.016 * s, fz[-1], core, seg=10, rings=6))
        rnd = random.Random(hash(name) & 0xffff)
        for k in range(7):
            d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.2, 1.2))).normalized()
            a = Vector(fz[-1]) + d * 0.04 * s
            b = a + d * rnd.uniform(0.05, 0.11) * s
            parts.append(tube(name + f"_sp{k}", [a, (a + b) / 2, b], [0.005 * s, 0.004 * s, 0.001 * s], 5, em))
    return parts


def powder_horn(name, loc=(0, 0, 0), s=1.0):
    horn = mat("hornmat", (226, 206, 168), rough=0.35, coat=0.6, bump=0.15, bscale=30, vary=0.15, vscale=3,
               blush=[((0.0, 0.0, 0.0), 0.12, (90, 60, 40))])
    brass = mat("brass", (206, 160, 80), rough=0.3, metal=1.0)
    x, y, z = loc
    pts, rad = [], []
    for i in range(14):
        t = i / 13
        a = math.pi * 0.85 * t
        pts.append((x + (0.3 * math.cos(a) - 0.3) * s, y, z + (0.18 + 0.26 * math.sin(a)) * s))
        rad.append((0.11 * (1 - t) + 0.02) * s)
    h = tube(name + "_h", pts, rad, 24, horn)
    cap = cyl(name + "_cap", 0.12 * s, 0.05 * s, pts[0], brass, rot=(0, math.pi / 2, 0), bevel=0.01)
    tip = uvsphere(name + "_tip", 0.03 * s, pts[-1], brass, seg=12, rings=8)
    strap = tube(name + "_strap", [pts[0], (x - 0.1 * s, y + 0.02, z + 0.55 * s), pts[-2]], [0.012 * s] * 3, 8, mat("strap", (60, 44, 34), rough=0.6))
    return [h, cap, tip, strap]


def iron_boots(name, loc=(0, 0, 0), s=1.0):
    leather = mat("bootleather", (96, 60, 36), rough=0.45, coat=0.3, bump=0.2, bscale=50, vary=0.1)
    iron = mat("toeiron", (110, 112, 118), rough=0.3, metal=1.0, bump=0.15, bscale=40)
    x, y, z = loc
    parts = []
    for sx in (1, -1):
        bx = x + 0.17 * sx * s
        parts.append(blob(name + f"_b{sx}", [dict(t='ell', co=(bx, y - 0.04 * s, z + 0.1 * s), size=(0.15 * s, 0.25 * s, 0.11 * s), r=1.15),
                                             dict(t='ell', co=(bx, y + 0.04 * s, z + 0.26 * s), size=(0.13 * s, 0.13 * s, 0.2 * s), r=1.15)], res=0.014 * s, mat_=leather))
        parts.append(uvsphere(name + f"_toe{sx}", 0.13 * s, (bx, y - 0.2 * s, z + 0.08 * s), iron, seg=24, rings=10, theta=(0, math.pi * 0.55), scale=(1.0, 1.05, 0.85)))
        for k in range(3):
            parts.append(uvsphere(name + f"_rv{sx}{k}", 0.014 * s, (bx + (k - 1) * 0.06 * s, y - 0.31 * s, z + 0.1 * s), iron, seg=8, rings=6))
    return parts


def geode(name, loc=(0, 0, 0), s=1.0, glow=(150, 120, 255)):
    rock = mat("geoderock", (104, 96, 92), rough=0.85, bump=0.6, bscale=12, vary=0.15, vscale=3)
    crys = mat(f"geodecrys", glow, rough=0.05, trans=0.4, coat=1.0, emit=glow, estr=3.0)
    x, y, z = loc
    shell = blob(name + "_shell", [dict(t='ell', co=(x, y, z + 0.18 * s), size=(0.3 * s, 0.28 * s, 0.22 * s), r=1.2),
                                   dict(t='ball', co=(x, y - 0.32 * s, z + 0.32 * s), r=0.3 * s, neg=True)],
                 res=0.02 * s, mat_=rock, disp=dict(type='STUCCI', scale=0.1, strength=0.05 * s))
    parts = [shell]
    rnd = random.Random(5)
    for k in range(16):
        a = rnd.uniform(0, 2 * math.pi); r = rnd.uniform(0.04, 0.17) * s
        base = Vector((x + r * math.cos(a), y - 0.1 * s + r * math.sin(a) * 0.4, z + 0.2 * s + rnd.uniform(-0.05, 0.08) * s))
        d = (Vector((0, -1, 0.6)) + Vector((rnd.uniform(-.4, .4), rnd.uniform(-.2, .2), rnd.uniform(-.2, .3)))).normalized()
        L = rnd.uniform(0.06, 0.13) * s
        parts.append(cyl(name + f"_c{k}", 0.025 * s, L, base + d * L / 2, crys, seg=6, r2=0.003 * s,
                         rot=Vector((0, 0, 1)).rotation_difference(d).to_euler()))
    return parts


def brew_jar(name, loc=(0, 0, 0), s=1.0):
    glass = mat("jarglass", (230, 240, 236), rough=0.04, trans=1.0, coat=1.0, ior=1.45)
    brew = mat("fizzbrew", (120, 210, 90), rough=0.1, trans=0.5, emit=(130, 230, 90), estr=4.0)
    capm = mat("fizzcap", (196, 46, 40), rough=0.6, sheen=0.3, bump=0.2, bscale=20)
    dots = mat("capdots", (246, 238, 220), rough=0.6)
    x, y, z = loc
    jar = cyl(name + "_jar", 0.15 * s, 0.32 * s, (x, y, z + 0.16 * s), glass, seg=36, bevel=0.03 * s)
    liq = cyl(name + "_liq", 0.13 * s, 0.24 * s, (x, y, z + 0.13 * s), brew, seg=32)
    cap = uvsphere(name + "_cap", 0.2 * s, (x, y, z + 0.32 * s), capm, seg=36, rings=12, theta=(0, math.pi * 0.5), scale=(1, 1, 0.6))
    parts = [jar, liq, cap]
    rnd = random.Random(3)
    for k in range(6):
        a = rnd.uniform(0, 6.28); r = rnd.uniform(0.06, 0.15) * s
        parts.append(uvsphere(name + f"_dot{k}", 0.028 * s, (x + r * math.cos(a), y + r * math.sin(a), z + 0.32 * s + math.sqrt(max(0.0, 0.04 * s * s - r * r)) * 0.6 + 0.004), dots, seg=10, rings=6, scale=(1, 1, 0.4)))
    for k in range(10):
        parts.append(uvsphere(name + f"_bub{k}", rnd.uniform(0.008, 0.02) * s, (x + rnd.uniform(-.1, .1) * s, y + rnd.uniform(-.1, .1) * s, z + rnd.uniform(0.03, 0.24) * s),
                              mat("bubble", (220, 255, 200), emit=(200, 255, 180), estr=2.0, rough=0.1), seg=8, rings=6))
    return parts


def ale_mug(name, loc=(0, 0, 0), s=1.0):
    wood = mat("mugwood", (150, 98, 54), rough=0.6, bump=0.4, bscale=30, stretch=(1, 1, 0.12), vary=0.15, vscale=6, coat=0.2)
    iron = mat("mughoop", (70, 70, 74), rough=0.35, metal=1.0)
    foam = mat("foam", (250, 244, 228), rough=0.7, sss=0.4, bump=0.8, bscale=40)
    x, y, z = loc
    body = cyl(name + "_b", 0.14 * s, 0.3 * s, (x, y, z + 0.15 * s), wood, seg=20, r2=0.13 * s, bevel=0.01 * s)
    parts = [body]
    for zz in (0.06, 0.24):
        parts.append(torus(name + f"_hp{zz}", 0.142 * s, 0.012 * s, (x, y, z + zz * s), iron, seg=40, rseg=8))
    parts.append(tube(name + "_hdl", [(x + 0.13 * s, y, z + 0.24 * s), (x + 0.24 * s, y, z + 0.22 * s), (x + 0.25 * s, y, z + 0.1 * s), (x + 0.13 * s, y, z + 0.08 * s)], [0.028 * s] * 4, 10, wood))
    fel = [dict(t='ball', co=(x, y, z + 0.31 * s), r=0.14 * s)]
    rnd = random.Random(9)
    for k in range(7):
        a = rnd.uniform(0, 6.28)
        fel.append(dict(t='ball', co=(x + 0.1 * s * math.cos(a), y + 0.1 * s * math.sin(a), z + 0.32 * s + rnd.uniform(0, .04) * s), r=0.07 * s))
    fel.append(dict(t='ell', co=(x - 0.12 * s, y - 0.05 * s, z + 0.22 * s), size=(0.04 * s, 0.04 * s, 0.09 * s), r=1.0))  # drip
    parts.append(blob(name + "_foam", fel, res=0.012 * s, mat_=foam, disp=dict(type='STUCCI', scale=0.03, strength=0.01 * s)))
    return parts
