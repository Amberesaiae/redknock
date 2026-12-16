import bpy, math, addon_utils, sys
from mathutils import Vector
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import gnomes; gnomes._MATS.clear()
    addon_utils.enable("cycles", default_set=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.samples = 48
    sc.cycles.max_bounces = 6
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.render.film_transparent = False
    return sc

def world(col=(0.05,0.045,0.04), strength=1.0, top=(0.25,0.22,0.2)):
    w = bpy.data.worlds.new("w"); bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree; N = nt.nodes; L = nt.links
    bg = N['Background']
    tc = N.new('ShaderNodeTexCoord'); sep = N.new('ShaderNodeSeparateXYZ')
    L.new(tc.outputs['Generated'], sep.inputs['Vector'])
    ramp = N.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*col, 1); ramp.color_ramp.elements[1].color = (*top, 1)
    mr = N.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.45; mr.inputs['From Max'].default_value = 0.8
    L.new(sep.outputs['Z'], mr.inputs['Value']); L.new(mr.outputs['Result'], ramp.inputs['Fac'])
    L.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = strength

def area(name, loc, energy, size, color=(1,0.92,0.82), target=(0,0,1)):
    ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.size = size; ld.color = color
    ob = bpy.data.objects.new(name, ld); bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    d = Vector(target) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return ob

def point(name, loc, energy, color=(1,0.7,0.4), radius=0.05):
    ld = bpy.data.lights.new(name, 'POINT'); ld.energy = energy; ld.color = color; ld.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, ld); bpy.context.scene.collection.objects.link(ob); ob.location = loc
    return ob

def camera(loc, target, lens=50, ortho=None):
    cd = bpy.data.cameras.new("cam"); cd.lens = lens
    if ortho:
        cd.type = 'ORTHO'; cd.ortho_scale = ortho
    cam = bpy.data.objects.new("cam", cd); bpy.context.scene.collection.objects.link(cam)
    cam.location = loc
    d = Vector(target) - Vector(loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = cam
    return cam

def studio_lights(scale=1.0, warm=True):
    area("key", (-2.2*scale, -3.0*scale, 3.0*scale), 420*scale*scale, 2.2*scale, (1, 0.9, 0.78))
    area("fill", (3.0*scale, -2.2*scale, 1.6*scale), 120*scale*scale, 3.0*scale, (0.75, 0.82, 1.0))
    area("rim", (1.2*scale, 3.0*scale, 3.2*scale), 380*scale*scale, 1.5*scale, (1.0, 0.75, 0.5))

def floor(col=(52,44,38), size=30):
    import gnomes
    m = gnomes.mat("floor", col, rough=0.9, bump=0.2, bscale=6, vary=0.1, vscale=0.5)
    bpy.ops.mesh.primitive_plane_add(size=size)
    p = bpy.context.active_object; p.data.materials.append(m)
    return p

def render(path, w, h, samples=None):
    sc = bpy.context.scene
    sc.render.resolution_x = w; sc.render.resolution_y = h; sc.render.resolution_percentage = 100
    if samples: sc.cycles.samples = samples
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
