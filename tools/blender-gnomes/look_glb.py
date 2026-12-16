"""Renders glTF files side by side, to compare game exports with each other.

    TZ_=1.35 DY=-3.2 CZ=1.5 python look_glb.py -- old.glb new.glb out.jpg

Each file is placed 1.6 m to the right of the one before, turned ROT degrees
about its own upright axis (default 0: facing the camera). The camera sits
at (middle, DY, CZ) and looks at height TZ_ (defaults 0.7, -5.2, 1.4). Cycles
on the CPU, 24 samples: a few seconds a picture. A name ending .jpg saves a
JPEG (quality 86), anything else a PNG.
"""
import bpy, sys, os, math
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index('--') + 1:]
out, files = a[-1], a[:-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
for i, f in enumerate(files):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f)
    for r in [o for o in bpy.data.objects if o not in before and o.parent is None]:
        # the importer leaves roots in quaternion mode, so turn the matrix
        r.matrix_basis = Matrix.Rotation(math.radians(float(os.environ.get("ROT", 0))), 4, 'Z') @ r.matrix_basis
        r.location.x += i * 1.6
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.device = 'CPU'
sc.render.resolution_x = 640 * len(files) // 2 + 320; sc.render.resolution_y = 520
if out.lower().endswith('.jpg'):
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 86
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.5, 0.45, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
sun = bpy.data.lights.new("sun", 'SUN'); sun.energy = 3.5
so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so)
so.rotation_euler = (math.radians(50), 0, math.radians(30))
cam = bpy.data.cameras.new("c"); cam.lens = 50
co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
mid = (len(files) - 1) * 0.8
co.location = (mid, float(os.environ.get("DY", -5.2)), float(os.environ.get("CZ", 1.4)))
co.rotation_euler = (Vector((mid, 0, float(os.environ.get("TZ_", 0.7)))) - co.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
