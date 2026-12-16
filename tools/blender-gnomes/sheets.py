import sys, time, math; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import scene, gnomes as G, cast, bpy
from mathutils import Vector
which = sys.argv[-1]
OUT='out/'
EXPR = [  # name, mouth, brow, lids, teeth, pose, head, look
 ('rejoice','laugh','raised',(0.0,0.35),True,'cheer',(-12,0,0),(0,8)),
 ('giggle','smile',{'worried':0.6,'raised':0.3},(0.6,0.45),True,'giggle',(0,0,8),(0,0)),
 ('dang it!','grimace','angry',(0.25,0.15),True,'fists',(8,0,0),(0,0)),
 ('grim','frown','low',(0.4,0.1),False,'crossed',(4,0,0),(0,-4)),
 ('flinch','oh',{'worried':0.8,'raised':0.5},(0.0,0.0),False,'cover',(10,0,-6),(10,6)),
 ('dizzy','oh','worried',(0.45,0.0),False,'shrug',(0,14,0),(-14,10)),
 ('sulk','frown','worried',(0.5,0.0),False,'hips',(14,0,-10),(-6,-12)),
 ('smug','smirk',{'low':0.5,'raised':0.0},(0.45,0.05),True,'hips',(-6,-8,0),(8,0)),
]
def expression_sheet(key):
    sc = scene.reset(); scene.world()
    for i,(nm,m,b,lids,te,pose,head,look) in enumerate(EXPR):
        col, row = i%4, i//4
        g = G.Gnome(cast.CAST[key], loc=((col-1.5)*1.55, 0, (1-row)*2.55))
        g.express(m, brow=b, lids=lids, teeth=te, look=look)
        g.pose(pose, head=head)
    scene.area("key", (-4,-7,8), 2600, 6, (1,0.9,0.78), (0,0,1.5))
    scene.area("fill", (7,-6,3), 700, 6, (0.75,0.82,1.0), (0,0,1.5))
    scene.area("rim", (2,6,7), 1600, 6, (1,0.72,0.5), (0,0,1.5))
    bd = G.mat("backdrop", (60,52,46), rough=0.95, vary=0.06, vscale=0.4)
    G.rbox("bd", (30,0.2,30), (0,3,0), bd, bevel=0)
    # a tall cap needs a wider frame: SHEET_ORTHO=7.9 for Hazel, then label.py with ROW_Y
    cam = scene.camera((0,-20,2.0),(0,0,2.0),lens=50, ortho=float(__import__('os').environ.get('SHEET_ORTHO', 7.2)))
    scene.render(OUT+f'expr_{key}.png', 1600, 1300, samples=48)

def turnaround():
    sc = scene.reset(); scene.world()
    for r,key in enumerate(('bramble','ash')):
        for c,ang in enumerate((0,45,90,180)):
            g = G.Gnome(cast.CAST[key], loc=((c-1.5)*1.6, 0, (0.5-r)*2.7), face_dir=math.radians(ang))
            g.express('neutral', lids=(0.15,0)); g.pose('idle')
    scene.area("key", (-4,-7,8), 2600, 6, (1,0.9,0.78), (0,0,1.5))
    scene.area("fill", (7,-6,3), 700, 6, (0.75,0.82,1.0), (0,0,1.5))
    scene.area("rim", (2,6,7), 1600, 6, (1,0.72,0.5), (0,0,1.5))
    bd = G.mat("backdrop", (60,52,46), rough=0.95)
    G.rbox("bd", (30,0.2,30), (0,3,0), bd, bevel=0)
    scene.camera((0,-20,1.2),(0,0,1.2),lens=50, ortho=7.0)
    scene.render(OUT+'turnaround.png', 1600, 1200, samples=48)

def lineup():
    sc = scene.reset(); scene.world(col=(0.04,0.035,0.03), top=(0.14,0.12,0.1))
    keys=['bramble','flint','grum','ash','pip','tumble']
    moods=[('smile','raised',True,'hips',(0,0,10)),('smirk',{'low':0.6},False,'crossed',(0,-6,0)),('frown','angry',False,'crossed',(5,0,0)),
           ('grimace',{'angry':0.7},True,'hips',(-4,0,-8)),('smile','worried',False,'giggle',(0,8,0)),('laugh','raised',True,'cheer',(-10,0,0))]
    for i,k in enumerate(keys):
        g = G.Gnome(cast.CAST[k], loc=((i-2.5)*1.3,0,0))
        m,b,te,p,h=moods[i]
        g.express(m, brow=b, lids=(0.15 if k!='flint' else 0.4,0.05), teeth=te)
        g.pose(p, head=h)
    scene.floor((46,40,35))
    scene.area("key", (-4,-7,7), 2400, 6, (1,0.9,0.78), (0,0,1))
    scene.area("fill", (7,-6,3), 600, 6, (0.75,0.82,1.0), (0,0,1))
    scene.area("rim", (0,6,6), 2000, 8, (1,0.72,0.5), (0,0,1))
    scene.camera((0,-12.5,2.5),(0,0,1.05),lens=50)
    scene.render(OUT+'lineup.png', 1800, 760, samples=64)

def lineup9():
    sc = scene.reset(); scene.world(col=(0.04,0.035,0.03), top=(0.14,0.12,0.1))
    keys=['bramble','hazel','flint','nell','grum','wren','ash','pip','tumble']
    moods={'bramble':('smile','raised',True,'hips',(0,0,10)),'flint':('smirk',{'low':0.6},False,'crossed',(0,-6,0)),
           'grum':('frown','angry',False,'crossed',(5,0,0)),'ash':('grimace',{'angry':0.7},True,'hips',(-4,0,-8)),
           'pip':('smile','worried',False,'giggle',(0,8,0)),'tumble':('laugh','raised',True,'cheer',(-10,0,0)),
           'hazel':('smile',{'low':0.3},False,'hips',(-4,6,0)),'nell':('smirk',{'raised':0.4},False,'giggle',(0,-8,6)),
           'wren':('laugh','raised',True,'cheer',(-8,0,-6))}
    for i,k in enumerate(keys):
        g = G.Gnome(cast.CAST[k], loc=((i-4)*1.25,0.35*abs(i-4)**0.5,0))
        m,b,te,p,h=moods[k]
        g.express(m, brow=b, lids=(0.15 if k!='flint' else 0.4,0.05), teeth=te)
        g.pose(p, head=h)
    scene.floor((46,40,35))
    scene.area("key", (-4,-7,7), 2600, 7, (1,0.9,0.78), (0,0,1))
    scene.area("fill", (7,-6,3), 700, 7, (0.75,0.82,1.0), (0,0,1))
    scene.area("rim", (0,6,6), 2200, 9, (1,0.72,0.5), (0,0,1))
    scene.camera((0,-15.5,2.6),(0,0,1.0),lens=50)
    scene.render(OUT+'lineup9.png', 2200, 760, samples=64)

def moments():
    sc = scene.reset(); scene.world(col=(0.03,0.028,0.026), top=(0.12,0.1,0.09))
    # 1 frenzy: Bramble mid-dash, cackling
    g = G.Gnome(dict(cast.CAST['bramble'], name='BrambleF'), loc=(-3.0,0,0.18), face_dir=math.radians(-70))
    g.express('laugh', brow='raised', lids=(0.3,0.5), teeth=True); g.pose('run', head=(-6,0,0), lean=(-22,0,0))
    rb = g.rig.pose.bones
    rb['foot.L'].rotation_mode='XYZ'; rb['foot.L'].rotation_euler=(math.radians(40),0,0)
    rb['foot.R'].rotation_mode='XYZ'; rb['foot.R'].rotation_euler=(math.radians(-35),0,0)
    trail = G.mat("trail", (140,255,110), emit=(140,240,100), estr=3.0, rough=0.5)
    for k in range(6):
        y=0.0; z=0.5+0.18*k
        G.tube(f"tr{k}", [(-2.55+0.1*k%2,0.1+0.0*k,z),(-1.6,0.3,z+0.02),(-0.9,0.4,z)], [0.025,0.012,0.002],6,trail)
    dust = G.mat("dust", (170,150,130), rough=1.0)
    for k,(x,s) in enumerate(((-2.2,0.22),(-1.7,0.17),(-1.3,0.12),(-1.0,0.08))):
        G.blob(f"dust{k}", [dict(t='ball',co=(x,0.25,0.12+s*0.5),r=s),dict(t='ball',co=(x+0.1,0.3,0.1+s*0.3),r=s*0.8)], res=0.02, mat_=dust)
    jar = G.brew_jar("ej", (-3.0,-0.6,0.0), s=0.5)
    # 2 gnome ale: Tumble tipsy
    t = G.Gnome(dict(cast.CAST['tumble'], name='TumbleA', skin='tan'), loc=(0.2,0,0.0), face_dir=math.radians(10))
    t.express('smile', brow={'worried':0.5,'raised':0.5}, lids=(0.6,0.1), teeth=False, look=(10,-6))
    t.pose('drink', head=(0,18,8), lean=(0,-10,0))
    mug = G.ale_mug("tmug", (0,0,0), s=0.75)
    hand = t.rig.pose.bones['hand.R']
    import mathutils
    bpy.context.view_layer.update()
    hp = t.rig.matrix_world @ hand.tail
    for o in mug:
        o.location = o.location + hp + Vector((0.05,-0.12,-0.15))
    bub = G.mat("hic", (240,250,255), rough=0.05, trans=0.9, coat=1.0)
    for k,(dx,dz,r) in enumerate(((0.45,1.75,0.09),(0.62,2.0,0.06),(0.75,2.2,0.04))):
        G.uvsphere(f"hic{k}", r, (0.2+dx,-0.3,dz), bub, seg=20, rings=12)
    # 3 geode reveal: Pip, 'uh oh' at a bat-dream
    p = G.Gnome(dict(cast.CAST['pip'], name='PipG'), loc=(3.0,0.2,0), face_dir=math.radians(-15))
    p.express('oh', brow={'worried':1.0}, lids=(0.0,0.0), look=(-12,-14))
    p.pose('cover', head=(10,0,-8), lean=(-6,0,0))
    G.geode("pg", (2.5,-0.75,0), s=0.8)
    ghost = G.mat("ghostbat", (170,140,255), emit=(170,140,255), estr=2.0, trans=1.0, rough=0.2)
    bat = G.blob("bat", [dict(t='ell',co=(2.5,-0.85,0.85),size=(0.07,0.06,0.09),r=1.2),
                         dict(t='ell',co=(2.33,-0.85,0.92),size=(0.16,0.02,0.07),r=1.2,rot=(0,-0.4,0)),
                         dict(t='ell',co=(2.67,-0.85,0.92),size=(0.16,0.02,0.07),r=1.2,rot=(0,0.4,0))], res=0.012, mat_=ghost)
    bat.rotation_euler=(0,math.pi,0); bat.location=(5.0,0,1.77)
    scene.floor((44,38,34))
    scene.area("key", (-4,-7,7), 2200, 6, (1,0.9,0.78), (0,0,1))
    scene.area("fill", (7,-6,3), 600, 6, (0.75,0.82,1.0), (0,0,1))
    scene.area("rim", (0,6,6), 1800, 8, (1,0.72,0.5), (0,0,1))
    scene.point("frenzyglow", (-3.0,-0.7,0.4), 40, (0.5,1,0.4), 0.1)
    scene.camera((0,-11.5,2.6),(0,0,0.95),lens=45)
    scene.render(OUT+'moments.png', 1800, 760, samples=64)

{'expr_bramble':lambda: expression_sheet('bramble'),'expr_ash':lambda: expression_sheet('ash'),
 'expr_hazel':lambda: expression_sheet('hazel'),'expr_nell':lambda: expression_sheet('nell'),'expr_wren':lambda: expression_sheet('wren'),
 'turn':turnaround,'lineup':lineup,'lineup9':lineup9,'moments':moments}[which]()
