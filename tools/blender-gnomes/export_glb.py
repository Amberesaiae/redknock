"""Exports the Knockers for the game as small glTF binaries.

    python export_glb.py bramble,flint ../../assets/gnomes

The sheets render the full build (about 56,000 triangles in some 35 parts and
16 materials a gnome). The game needs far less: four gnomes on a 13 by 11
board, seen from above, on phones too. So the export makes each gnome two
meshes that share one material:

- body: every visible part, joined, cut down to about BODY_TRIS triangles,
  coloured per vertex from each part's material, and skinned. Parts that the
  build hangs rigidly on a bone (head, hat, hands, boots, eyes) are skinned
  100% to that bone, so they move exactly as before.
- face: the brows and the mouth, kept whole because their shape keys are what
  the game moves (angry, worried, raised, low; smile, laugh, frown, grimace,
  oh, smirk), skinned to the head.

Bone names and shape key names do not change: they are the interface the
client reads (CLAUDE.md here). What the web copy gives up, and the sheets
keep: noise in the cloth, bump, sheen, glow on the eye glints and lamp
lenses, and the moving eyelids (the game never moved them).
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scene, gnomes as G, cast, bpy
from mathutils import Vector

BODY_TRIS = 12000  # whole body, all parts together (eyes included)
KEEP_UNDER = 300   # parts this small are left as they are (and any marked rk_keep)
FLOOR = 160        # no part is cut below this many triangles, so small hard
                   # parts (helmet, brim, lamp) keep their shape
HEAD_WEIGHT = 4.0  # parts on the head bone keep this many times more detail
                   # (a part's own rk_weight, set in gnomes.py, wins over this)
HAIR_TRIS = 1500   # extra for a look with long hair (plaits, bun, ponytail):
                   # the hair is that gnome's outline, as the beard is for others
ROUGHNESS = 0.7


def tris(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def is_skinned(ob):
    return any(m.type == 'ARMATURE' for m in ob.modifiers)


def owner_bone(ob, arm):
    """The bone a rigid part hangs on, walking up through eye and lid pivots."""
    o = ob
    while o.parent is not None:
        if o.parent == arm:
            return o.parent_bone if o.parent_type == 'BONE' and o.parent_bone else 'spine'
        o = o.parent
    return None


def protected(ob):
    """Eyes, irises, pupils, glints and lids hang on pivot empties. They are
    small and the face reads by them, so they are never cut down."""
    return ob.parent is not None and ob.parent.type == 'EMPTY'


def vertex_colours(me, mats):
    """Writes each corner's colour: the material's base colour, with its blush
    spots mixed in by distance as the shader does (object space)."""
    att = me.color_attributes.new("Col", 'FLOAT_COLOR', 'CORNER')
    for p in me.polygons:
        m = mats[p.material_index] if p.material_index < len(mats) else None
        base = list(m['rk_col']) if m is not None and 'rk_col' in m else [0.5, 0.5, 0.5]
        blush = [list(b) for b in m['rk_blush']] if m is not None and 'rk_blush' in m else []
        for li in p.loop_indices:
            c = list(base)
            if blush:
                co = me.vertices[me.loops[li].vertex_index].co
                for b in blush:
                    f = max(0.0, 1.0 - (co - Vector(b[0:3])).length / b[3])
                    c = [c[k] * (1 - f) + b[4 + k] * f for k in range(3)]
            att.data[li].color = (c[0], c[1], c[2], 1.0)
    me.color_attributes.active_color = att
    me.color_attributes.render_color_index = me.color_attributes.active_color_index


def shared_material():
    m = bpy.data.materials.new("gnome")
    m.use_nodes = True
    N = m.node_tree.nodes
    b = N['Principled BSDF']
    b.inputs['Roughness'].default_value = ROUGHNESS
    ca = N.new('ShaderNodeVertexColor'); ca.layer_name = "Col"
    m.node_tree.links.new(ca.outputs['Color'], b.inputs['Base Color'])
    return m


def bake_part(ob, arm, ratio, mat):
    """A world-space, rest-pose copy of one part with colours, one material
    and its bone weights; the original is left alone."""
    keyed = ob.data.shape_keys is not None
    mats = [s.material for s in ob.material_slots]
    if keyed:
        me = ob.data.copy()  # face parts: keys must survive, so no decimation
    else:
        dec = None
        if ratio < 1.0:
            dec = ob.modifiers.new("web_dec", 'DECIMATE'); dec.ratio = ratio
            # cut the surface before solidify thickens it: a thin shell cut
            # after solidify collapses its two sides into each other and
            # vanishes (the helmet and beanie did)
            ob.modifiers.move(len(ob.modifiers) - 1, 0)
        arms = [m for m in ob.modifiers if m.type == 'ARMATURE']
        for m in arms:
            m.show_viewport = False
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        for m in arms:
            m.show_viewport = True
        if dec is not None:
            ob.modifiers.remove(dec)
    vertex_colours(me, mats)
    me.transform(ob.matrix_world, shape_keys=True)
    me.materials.clear()
    me.materials.append(mat)
    for p in me.polygons:
        p.material_index = 0
    cp = bpy.data.objects.new(ob.name + "_web", me)
    bpy.context.scene.collection.objects.link(cp)
    if is_skinned(ob):
        for vg in ob.vertex_groups:
            cp.vertex_groups.new(name=vg.name)
    else:
        bone = 'head' if keyed else (owner_bone(ob, arm) or 'spine')
        vg = cp.vertex_groups.new(name=bone)
        vg.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
    return cp


def join(objs, name):
    head = objs[0]
    with bpy.context.temp_override(active_object=head, selected_objects=objs,
                                   selected_editable_objects=objs, object=head):
        bpy.ops.object.join()
    head.name = name
    head.data.name = name
    return head


def web_gnome(g):
    arm = g.rig
    arm.data.pose_position = 'REST'
    bpy.context.view_layer.update()
    parts = [o for o in bpy.context.scene.objects
             if o.type == 'MESH' and not o.hide_render and len(o.material_slots) > 0
             and (owner_bone(o, arm) is not None or is_skinned(o))]
    face = [o for o in parts if o.data.shape_keys is not None]
    body = [o for o in parts if o.data.shape_keys is None]
    dg = bpy.context.evaluated_depsgraph_get()
    size = {o.name: tris(o.evaluated_get(dg).data) for o in body}  # after solidify etc.
    def keep(o):
        return size[o.name] <= KEEP_UNDER or protected(o) or bool(o.get('rk_keep'))
    def weight(o):
        if 'rk_weight' in o:
            return float(o['rk_weight'])
        return HEAD_WEIGHT if owner_bone(o, arm) == 'head' else 1.0
    cut = [o for o in body if not keep(o)]
    fixed = sum(size[o.name] for o in body if keep(o))
    def share(o, r):  # the fraction of a part that survives at ratio r
        n = size[o.name]
        return min(1.0, max(r * weight(o), FLOOR / n))
    def total(r):
        return fixed + sum(size[o.name] * share(o, r) for o in cut)
    budget = BODY_TRIS + (HAIR_TRIS if g.spec.get('hair') else 0)
    lo, hi = 0.02, 1.0  # find the ratio that lands on the budget
    for _ in range(30):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if total(mid) < budget else (lo, mid)
    r = lo
    def ratio(o):
        if keep(o):
            return 1.0
        return share(o, r)
    mat = shared_material()
    body_web = join([bake_part(o, arm, ratio(o), mat) for o in body], f"{g.name}_body")
    face_web = join([bake_part(o, arm, 1.0, mat) for o in face], f"{g.name}_face")
    for ob in (body_web, face_web):
        for p in ob.data.polygons:
            p.use_smooth = True
        ob.parent = arm
        ob.matrix_parent_inverse = arm.matrix_world.inverted()
        md = ob.modifiers.new("rig", 'ARMATURE'); md.object = arm
    arm.data.pose_position = 'POSE'
    bpy.context.view_layer.update()
    print(f"[export] {g.name}: {len(body)} parts -> body {tris(body_web.data)} tris, "
          f"face {tris(face_web.data)} tris, keys {[k.name for k in face_web.data.shape_keys.key_blocks]}")
    return [arm, body_web, face_web]


def main():
    outd = sys.argv[-1]
    keys = sys.argv[-2].split(",")
    for key in keys:
        scene.reset()
        g = G.Gnome(cast.CAST[key], loc=(0, 0, 0))
        g.express('neutral'); g.pose('idle')
        keep = web_gnome(g)
        for o in bpy.context.scene.objects:
            o.select_set(o in keep)
        path = os.path.join(outd, f"{key}.glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                                  export_apply=False, export_skins=True, export_morph=True,
                                  export_morph_normal=False, export_animations=False,
                                  export_yup=True, export_texcoords=False,
                                  export_vertex_color='MATERIAL', export_all_vertex_colors=False)
        print(f"[export] {key}: {os.path.getsize(path)} bytes")


main()
