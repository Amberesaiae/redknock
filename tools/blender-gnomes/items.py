import sys, time; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import scene, gnomes as G, math, bpy
from mathutils import Vector
t=time.time()
sc = scene.reset(); scene.world(col=(0.03,0.028,0.026), top=(0.12,0.1,0.09))
xs = [-3.0,-2.0,-1.0,0.0,1.0,2.0,3.0]
stone = G.mat("plinth", (96,88,80), rough=0.85, bump=0.5, bscale=8, vary=0.12, vscale=2)
for x in xs:
    G.cyl("pl%d"%x, 0.38, 0.16, (x,0,0.08), stone, seg=40, bevel=0.03)
top=0.16
G.knock_charge("chg", (xs[0],0,top), s=1.15)
for o in G.satchel("sat", (xs[1],0,top+0.15), worn=False, scale=1.2): pass
G.powder_horn("horn", (xs[2]+0.15,0,top-0.17), s=1.15)
G.iron_boots("boots", (xs[3],0.05,top), s=0.95)
G.geode("geo", (xs[4],0,top), s=1.2)
# mid-cycle: a ghost of the mug the geode is 'dreaming', glowing above it
ghost = G.mat("ghost", (170,140,255), emit=(170,140,255), estr=1.5, alpha=1.0, trans=1.0, rough=0.2)
gp = G.ale_mug("ghostmug", (xs[4]-0.05,-0.05,top+0.48), s=0.6)
for o in gp:
    o.data.materials.clear(); o.data.materials.append(ghost)
G.brew_jar("brew", (xs[5],0,top), s=1.1)
G.ale_mug("ale", (xs[6]-0.05,0,top), s=1.15)
scene.floor((44,38,34))
scene.area("key", (-3,-5,5), 900, 4, (1,0.9,0.78), (0,0,0.3))
scene.area("fill", (5,-4,2), 250, 4, (0.75,0.82,1.0), (0,0,0.3))
scene.area("rim", (0,4,4), 600, 6, (1,0.72,0.5), (0,0,0.3))
scene.camera((0,-9.5,3.2),(0,0,0.35),lens=42)
print("build", time.time()-t)
scene.render('out/items.png', 1600, 560, samples=64)
print("total", time.time()-t)
