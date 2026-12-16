import sys, time, math, random; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import scene, gnomes as G, cast, bpy
from mathutils import Vector
sc = scene.reset()
scene.world(col=(0.012,0.011,0.01), top=(0.03,0.026,0.022), strength=1.0)
W,H = 13,11
rnd = random.Random(4)
floor = G.mat("tile", (120,104,86), rough=0.8, bump=0.4, bscale=4, vary=0.18, vscale=1.5)
floor2 = G.mat("tile2", (104,90,76), rough=0.85, bump=0.4, bscale=4, vary=0.18, vscale=1.5)
rock = G.mat("pillar", (92,86,82), rough=0.85, bump=0.8, bscale=3, vary=0.2, vscale=1.2)
rubble = G.mat("rubble", (130,112,92), rough=0.9, bump=0.9, bscale=5, vary=0.2, vscale=2)
ore = G.mat("emberstone", (255,90,40), emit=(255,80,30), estr=3, rough=0.4)
wood = G.mat("barrelwood", (140,92,52), rough=0.6, bump=0.4, bscale=20, stretch=(1,1,0.15), vary=0.15, vscale=5)
hoop = G.mat("hoop", (70,70,74), rough=0.35, metal=1.0)
def cell(x,y): return Vector((x-(W-1)/2, y-(H-1)/2, 0))
occupied=set()
for x in range(W):
    for y in range(H):
        c=cell(x,y)
        G.rbox(f"t{x}_{y}", (0.97,0.97,0.12), (c.x,c.y,-0.06), floor if (x+y)%2 else floor2, bevel=0.03)
# ring wall
for x in range(-1,W+1):
    for y in (-1,H):
        c=cell(x,y); G.rbox(f"w{x}_{y}", (1,1,1.1), (c.x,c.y,0.45), rock, bevel=0.12)
for y in range(0,H):
    for x in (-1,W):
        c=cell(x,y); G.rbox(f"w{x}_{y}", (1,1,1.1), (c.x,c.y,0.45), rock, bevel=0.12)
# pillars
for x in range(1,W,2):
    for y in range(1,H,2):
        c=cell(x,y); occupied.add((x,y))
        G.blob(f"p{x}_{y}", [dict(t='ell',co=(c.x,c.y,0.4),size=(0.42,0.42,0.45),r=1.1),dict(t='ball',co=(c.x+0.05,c.y-0.05,0.75),r=0.32)], res=0.05, mat_=rock, disp=dict(type='STUCCI',scale=0.3,strength=0.08))
spawns=[(0,0),(W-1,0),(0,H-1),(W-1,H-1)]
safe=set()
for sx,sy in spawns:
    for dx,dy in ((0,0),(1,0),(0,1),(-1,0),(0,-1)): safe.add((sx+dx,sy+dy))
blast=set([(4,4),(5,4),(6,4),(3,4),(4,5),(4,3),(4,6)])
GN=[(2,6),(8,4),(6,8),(10,6)]
CH=[(2,7),(8,5),(7,8)]
for p in GN+CH+[(9,5)]: safe.add(p)
crates=[]
for x in range(W):
    for y in range(H):
        if (x,y) in occupied or (x,y) in safe or (x,y) in blast: continue
        if rnd.random()<0.55:
            c=cell(x,y); occupied.add((x,y))
            if rnd.random()<0.6:
                G.blob(f"r{x}_{y}", [dict(t='ball',co=(c.x+rnd.uniform(-.1,.1),c.y+rnd.uniform(-.1,.1),0.2),r=0.38),dict(t='ball',co=(c.x+0.15,c.y-0.1,0.35),r=0.28),dict(t='ball',co=(c.x-0.15,c.y+0.12,0.3),r=0.26)], res=0.05, mat_=rubble, disp=dict(type='STUCCI',scale=0.25,strength=0.07))
                if rnd.random()<0.3:
                    for k in range(2):
                        G.blob(f"o{x}_{y}_{k}", [dict(t='ball',co=(c.x+rnd.uniform(-.2,.2), c.y+rnd.uniform(-.2,.1), 0.45+0.05*k),r=0.13)], res=0.03, mat_=ore, disp=dict(type='STUCCI',scale=0.1,strength=0.04))
            else:
                G.cyl(f"b{x}_{y}", 0.33, 0.62, (c.x,c.y,0.31), wood, seg=24, bevel=0.03)
                for zz in (0.12,0.5): G.torus(f"h{x}_{y}{zz}", 0.335, 0.02, (c.x,c.y,zz), hoop, seg=32, rseg=6)
COL=[(255,120,40),(90,170,255),(120,230,90),(240,90,200)]
keys=['bramble','flint','ash','pip']
pos=GN
S=0.6
for i,k in enumerate(keys):
    c=cell(*pos[i])
    g=G.Gnome(dict(cast.CAST[k], name=k+'A'), loc=(c.x,c.y,0), face_dir=math.radians([20,160,-40,200][i]))
    g.rig.scale=(S,S,S)
    g.express(['laugh','smirk','grimace','oh'][i], brow=['raised',{'low':0.5},'angry','worried'][i], lids=(0.15,0.05), teeth=i in (0,2))
    g.pose(['run','hips','fists','cover'][i])
    # lantern: player-coloured flame, lights a small circle (living light)
    scene.point(f"lan{i}", (c.x+0.25,c.y-0.2,0.6), 90, tuple(v/255 for v in COL[i]), 0.08)
    G.uvsphere(f"flame{i}", 0.05, (c.x+0.25,c.y-0.2,0.45), G.mat(f"fl{i}", COL[i], emit=COL[i], estr=30), seg=10, rings=6)
    G.torus(f"ring{i}", 0.42, 0.02, (c.x,c.y,0.01), G.mat(f"rg{i}", COL[i], emit=COL[i], estr=3), seg=48, rseg=6)
# charges with owner's spark colour
for (x,y),o in zip(CH,(0,1,2)):
    c=cell(x,y); G.knock_charge(f"k{x}{y}", (c.x,c.y,0), s=0.9, spark=COL[o])
    scene.point(f"kl{x}{y}", (c.x+0.08,c.y-0.03,0.5), 12, tuple(v/255 for v in COL[o]), 0.03)
# a knock-blast along grid lines: rock-dust fire
fire=G.mat("blastfire", (255,140,60), emit=(255,110,40), estr=2.2, rough=1.0)
dust=G.mat("blastdust", (190,160,130), rough=1.0)
for (x,y) in blast:
    c=cell(x,y)
    el=[dict(t='ball',co=(c.x+rnd.uniform(-.2,.2),c.y+rnd.uniform(-.2,.2),0.25+rnd.uniform(0,.2)),r=rnd.uniform(0.22,0.32)) for _ in range(3)]
    G.blob(f"bf{x}{y}", el, res=0.05, mat_=fire, disp=dict(type='CLOUDS',scale=0.3,strength=0.12))
    G.blob(f"bd{x}{y}", [dict(t='ball',co=(c.x+rnd.uniform(-.3,.3),c.y+rnd.uniform(-.3,.3),0.55),r=0.36),dict(t='ball',co=(c.x+rnd.uniform(-.3,.3),c.y+rnd.uniform(-.3,.3),0.35),r=0.28)], res=0.05, mat_=dust, disp=dict(type='CLOUDS',scale=0.3,strength=0.1))
c=cell(4,4); scene.point("blastL",(c.x,c.y,1.2),450,(1,0.55,0.25),0.5)
# geode, mid-cycle
c=cell(9,5)
if (9,5) not in occupied:
    G.geode("ag",(c.x,c.y,0),s=0.6); scene.point("geoL",(c.x,c.y-0.2,0.5),25,(0.6,0.5,1),0.1)
# dim cave fill so the board reads, lanterns carry the warmth
scene.area("cavefill",(0,-4,14),420,18,(0.75,0.8,1.0),(0,0,0))
cam_pitch=math.radians(66); fov=33
dist=26.5
cam=scene.camera((0,-dist*math.cos(cam_pitch), dist*math.sin(cam_pitch)),(0,0.2,0),lens=36/(2*math.tan(math.radians(fov)/2)))
scene.render('out/arena.png', 1600, 1100, samples=64)
