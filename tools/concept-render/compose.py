"""Compose concept renders into final concept images with HUD and labels.

Preview-only tool. Usage: python3 compose.py <rawdir> <outdir>
"""
import json, os, sys, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
FD = '/usr/share/fonts/opentype/inter/'
def F(size, w='Bold'):
    return ImageFont.truetype(FD + f'Inter-{w}.otf', size)

COATS = [(58, 104, 160), (86, 140, 70), (196, 158, 58), (222, 214, 196)]
CAP = (204, 52, 40)
INK = (32, 24, 18)
PAPER = (246, 238, 222)

def load(name):
    return Image.open(os.path.join(RAW, f'{name}_raw.png')).convert('RGBA')

def pts(name):
    with open(os.path.join(RAW, f'{name}_pts.json')) as f:
        return json.load(f)

def overlay(img):
    return Image.new('RGBA', img.size, (0, 0, 0, 0))

def rr(d, box, r, fill, outline=None, width=1):
    d.rounded_rectangle(box, r, fill=fill, outline=outline, width=width)

def text_c(d, xy, s, font, fill):
    d.text(xy, s, font=font, fill=fill, anchor='mm')

def cap_icon(d, cx, cy, s, coat):
    # tiny gnome head: coat dot, face, red cap triangle
    d.ellipse((cx - s, cy - s * 0.2, cx + s, cy + s * 1.4), fill=coat)
    d.ellipse((cx - s * 0.55, cy - s * 0.35, cx + s * 0.55, cy + s * 0.65), fill=(238, 196, 160))
    d.polygon([(cx - s * 0.75, cy - s * 0.15), (cx + s * 0.75, cy - s * 0.15), (cx + s * 0.15, cy - s * 1.7)], fill=CAP)

def knock_icon(d, cx, cy, s):
    d.ellipse((cx - s, cy - s, cx + s, cy + s), fill=(30, 28, 30))
    d.ellipse((cx - s * 0.5, cy - s * 0.6, cx - s * 0.1, cy - s * 0.2), fill=(120, 120, 128))
    d.line((cx + s * 0.5, cy - s * 0.8, cx + s * 0.9, cy - s * 1.3), fill=(150, 120, 80), width=max(2, int(s * 0.2)))
    d.ellipse((cx + s * 0.75, cy - s * 1.55, cx + s * 1.15, cy - s * 1.15), fill=(255, 196, 90))

def reach_icon(d, cx, cy, s):
    c = (255, 170, 60)
    d.rectangle((cx - s * 1.1, cy - s * 0.25, cx + s * 1.1, cy + s * 0.25), fill=c)
    d.rectangle((cx - s * 0.25, cy - s * 1.1, cx + s * 0.25, cy + s * 1.1), fill=c)
    d.ellipse((cx - s * 0.45, cy - s * 0.45, cx + s * 0.45, cy + s * 0.45), fill=(255, 236, 180))

def kick_icon(d, cx, cy, s):
    c = (110, 74, 48)
    d.rounded_rectangle((cx - s, cy - s * 0.1, cx + s * 0.7, cy + s * 0.8), int(s * 0.35), fill=c)
    d.rectangle((cx - s, cy - s * 0.9, cx - s * 0.2, cy + s * 0.2), fill=c)
    for i in range(3):
        y = cy - s * 0.6 + i * s * 0.45
        d.line((cx + s * 0.9, y, cx + s * 1.4, y), fill=(236, 226, 206), width=max(2, int(s * 0.15)))

def tag(img, s='Concept preview render'):
    d = ImageDraw.Draw(img)
    f = F(16, 'SemiBold')
    w = d.textlength(s, font=f)
    W, H = img.size
    rr(d, (W - w - 34, H - 40, W - 14, H - 12), 8, (20, 16, 12, 170))
    d.text((W - w - 24, H - 26), s, font=f, fill=(236, 226, 206, 230), anchor='lm')

def hud(img, timer='1:42', scores=(1240, 860, 2150, 410), timer_col=PAPER, held=(2, 3, True), zone='Lantern Galleries'):
    W, H = img.size
    ov = overlay(img)
    d = ImageDraw.Draw(ov)
    # top strip
    for y in range(0, 92):
        a = int(150 * (1 - y / 92) ** 1.3)
        d.line((0, y, W, y), fill=(18, 13, 9, a))
    # gnome chips: two left, two right of the timer
    xs = [70, 250, W - 520, W - 340]
    fsc = F(24, 'Bold')
    for i, (x, sc) in enumerate(zip(xs, scores)):
        me = i == 0
        rr(d, (x - 44, 18, x + 128, 66), 24, (30, 22, 16, 200), outline=(255, 214, 140, 255) if me else (255, 255, 255, 40), width=3 if me else 1)
        cap_icon(d, x - 14, 42, 13, COATS[i])
        d.text((x + 14, 42), f'{sc:,}', font=fsc, fill=PAPER, anchor='lm')
    # timer pill
    rr(d, (W / 2 - 74, 12, W / 2 + 74, 72), 30, (30, 22, 16, 220), outline=(255, 255, 255, 50))
    text_c(d, (W / 2, 42), timer, F(36, 'ExtraBold'), timer_col)
    # held items, top right corner
    bx = W - 160
    rr(d, (bx - 6, 18, W - 16, 66), 24, (30, 22, 16, 200), outline=(255, 255, 255, 40))
    knock_icon(d, bx + 22, 44, 11)
    d.text((bx + 38, 43), f'{held[0]}', font=F(20), fill=PAPER, anchor='lm')
    reach_icon(d, bx + 76, 42, 11)
    d.text((bx + 92, 43), f'{held[1]}', font=F(20), fill=PAPER, anchor='lm')
    if held[2]:
        kick_icon(d, bx + 120, 42, 10)
    # zone label bottom-left
    if zone:
        f = F(18, 'SemiBold')
        w = d.textlength(zone, font=f)
        rr(d, (14, H - 40, 40 + w, H - 12), 8, (20, 16, 12, 170))
        d.text((27, H - 26), zone, font=f, fill=(236, 226, 206, 230), anchor='lm')
    return Image.alpha_composite(img, ov)

def callout(img, xy, label, sub=None, dx=40, dy=-60, col=(255, 214, 140)):
    ov = overlay(img)
    d = ImageDraw.Draw(ov)
    x, y = xy
    tx, ty = x + dx, y + dy
    d.line((x, y, tx, ty), fill=col + (230,), width=3)
    d.ellipse((x - 6, y - 6, x + 6, y + 6), fill=col + (255,))
    f1, f2 = F(22, 'Bold'), F(17, 'Medium')
    w = max(d.textlength(label, font=f1), d.textlength(sub or '', font=f2))
    h = 40 if not sub else 66
    bx0 = tx if dx >= 0 else tx - w - 28
    rr(d, (bx0, ty - h / 2, bx0 + w + 28, ty + h / 2), 12, (24, 18, 12, 225), outline=col + (200,), width=2)
    d.text((bx0 + 14, ty - (12 if sub else 0)), label, font=f1, fill=PAPER, anchor='lm')
    if sub:
        d.text((bx0 + 14, ty + 16), sub, font=f2, fill=(220, 206, 184), anchor='lm')
    return Image.alpha_composite(img, ov)

def save(img, name):
    img.convert('RGB').save(os.path.join(OUT, name), optimize=True)
    print('saved', name)

# 1. Arena in play
img = load('arena')
img = hud(img)
tag(img)
save(img, '01-arena-in-play.png')

# 2. Gnome close-up with emotes
img = load('closeup')
ov = overlay(img)
d = ImageDraw.Draw(ov)
gx = [112, 318, 538, 748, 925, 1148]
cap_tip_y = [150, 140, 155, 170, 255, 195]
poses = [('Cheer', 'Yay!'), ('Giggle', 'hehe'), ('Wave', 'hi!'), ('Shiver', 'brr'), ('Bow', 'thank you'), ('Sulk', 'hmph')]
fb = F(26, 'ExtraBold')
fl = F(22, 'Bold')
for x, ty, (pose, word) in zip(gx, cap_tip_y, poses):
    w = d.textlength(word, font=fb)
    bx, by = x + 18, ty - 70
    rr(d, (bx - w / 2 - 18, by - 26, bx + w / 2 + 18, by + 26), 24, PAPER + (240,), outline=INK + (255,), width=3)
    d.polygon([(bx - 14, by + 24), (bx + 2, by + 24), (bx - 18, by + 46)], fill=PAPER + (240,))
    d.line((bx - 14, by + 25, bx - 18, by + 46, bx + 2, by + 25), fill=INK + (255,), width=3)
    text_c(d, (bx, by), word, fb, INK)
    # pose label under feet
    w2 = d.textlength(pose, font=fl)
    rr(d, (x - w2 / 2 - 14, 548, x + w2 / 2 + 14, 584), 18, (24, 18, 12, 210))
    text_c(d, (x, 566), pose, fl, PAPER)
text_c(d, (640, 640), 'Six poses on keys 1 to 6, each with its own sound', F(24, 'SemiBold'), (236, 226, 206))
img = Image.alpha_composite(img, ov)
tag(img)
save(img, '02-gnome-closeup.png')

# 3. Blast with chain
img = load('blast')
p = pts('blast')
img = callout(img, p['chain'], 'Chain', 'second knock goes off the same tick', dx=60, dy=150)
img = callout(img, (558, 150), 'Barrel breaks', 'the flame stops there', dx=-60, dy=-80 + 160)
img = callout(img, (770, 482), 'Next knock', 'squares it will reach glow first', dx=90, dy=60)
tag(img)
save(img, '03-blast-chain.png')

# 4. Zones grid
zones = [('zone_lantern', 'Lantern Galleries', 'No twist: the classic mine'),
         ('zone_moss', 'Mossy Upper Workings', 'Fewer pillars, mushroom barrels'),
         ('zone_crystal', 'Crystal Hollow', 'Crystal tiles turn kicked knocks'),
         ('zone_frost', 'Frost Shaft', 'Flooded squares: flames cross, gnomes do not')]
grid = Image.new('RGBA', (1920, 1080), (18, 13, 9, 255))
gd = ImageDraw.Draw(grid)
for i, (n, title, twist) in enumerate(zones):
    z = load(n).resize((952, 536), Image.LANCZOS)
    x, y = (i % 2) * 960 + 4, (i // 2) * 540 + 2
    grid.alpha_composite(z, (x, y))
    ov = overlay(grid)
    d = ImageDraw.Draw(ov)
    f1, f2 = F(28, 'ExtraBold'), F(19, 'Medium')
    w = max(d.textlength(title, font=f1), d.textlength(twist, font=f2))
    rr(d, (x + 16, y + 16, x + 48 + w, y + 94), 14, (20, 15, 10, 215))
    d.text((x + 32, y + 40), title, font=f1, fill=PAPER, anchor='lm')
    d.text((x + 32, y + 74), twist, font=f2, fill=(220, 206, 184), anchor='lm')
    grid = Image.alpha_composite(grid, ov)
tag(grid, 'Concept preview renders: Ember Deep not shown')
save(grid, '04-zones.png')

# 5. Cave-in finale
img = load('cavein')
img = hud(img, timer='0:12', timer_col=(255, 110, 80), scores=(3480, 0, 2910, 0), held=(3, 4, True))
ov = overlay(img)
d = ImageDraw.Draw(ov)
W = img.size[0]
rr(d, (W / 2 - 190, 96, W / 2 + 190, 150), 26, (120, 30, 18, 225), outline=(255, 160, 110, 255), width=2)
text_c(d, (W / 2, 123), 'CAVE-IN: get to the middle!', F(24, 'ExtraBold'), PAPER)
img = Image.alpha_composite(img, ov)
img = callout(img, (338, 300), 'Glowing squares', 'rock lands 1 second later', dx=-30, dy=-70)
tag(img)
save(img, '05-cave-in.png')

# 6. Title screen
img = load('title')
ov = overlay(img)
d = ImageDraw.Draw(ov)
W, H = img.size
for y in range(0, 260):
    a = int(170 * (1 - y / 260) ** 1.5)
    d.line((0, y, W, y), fill=(18, 13, 9, a))
ft = F(112, 'Black')
# shadowed title
sh = overlay(img)
sd = ImageDraw.Draw(sh)
text_c(sd, (W / 2 + 4, 96 + 6), 'REDKNOCK', ft, (0, 0, 0, 200))
sh = sh.filter(ImageFilter.GaussianBlur(6))
ov = Image.alpha_composite(sh, ov)
d = ImageDraw.Draw(ov)
text_c(d, (W / 2, 96), 'REDKNOCK', ft, (240, 86, 60))
text_c(d, (W / 2, 168), 'a daily mine for gnomes, on gno.land', F(26, 'SemiBold'), (236, 226, 206))
items = ['Daily Mine', 'Practice', 'Ghost replays', 'How to play']
fm = F(30, 'Bold')
y0 = 512
for i, s in enumerate(items):
    y = y0 + i * 54
    if i == 0:
        rr(d, (W / 2 - 170, y - 24, W / 2 + 170, y + 24), 24, (240, 86, 60, 235))
        text_c(d, (W / 2, y), s, fm, PAPER)
    else:
        rr(d, (W / 2 - 170, y - 24, W / 2 + 170, y + 24), 24, (24, 18, 12, 190))
        text_c(d, (W / 2, y), s, fm, (230, 218, 196))
img = Image.alpha_composite(img, ov)
tag(img)
save(img, '06-title.png')
