import sys, os
from PIL import Image, ImageDraw, ImageFont
src, dst, title = sys.argv[1], sys.argv[2], sys.argv[3]
labels = sys.argv[4].split("|")
bubbles = dict(x.split("=",1) for x in sys.argv[5].split("|") if x) if len(sys.argv)>5 else {}
F="/usr/share/fonts/opentype/inter/"
im = Image.open(src).convert("RGB"); W,H = im.size
pad = 70
out = Image.new("RGB",(W,H+pad),(52,42,36)); out.paste(im,(0,pad))
d = ImageDraw.Draw(out)
ft = ImageFont.truetype(F+"Inter-SemiBold.otf",34); fl = ImageFont.truetype(F+"Inter-Medium.otf",26); fb = ImageFont.truetype(F+"Inter-Bold.otf",24)
d.text((30,18),title,font=ft,fill=(236,226,210))
cols,rows=4,2; cw,ch=W/cols,H/rows
# label rows and bubble rows in source pixels, for a sheet framed wider (SHEET_ORTHO)
RY=[float(v) for v in os.environ.get('ROW_Y','530,1100').split(',')]
BY=[float(v) for v in os.environ.get('BUBBLE_Y','40,610').split(',')]
CS=7.2/float(os.environ.get('SHEET_ORTHO','7.2'))  # columns draw closer in a wider frame
BDX=float(os.environ.get('BUBBLE_DX','60'))
for i,lab in enumerate(labels):
    c,r=i%cols,i//cols; cx=W/2+(W*(0.175+0.2156*c)-W/2)*CS; y=pad+RY[r]*H/1300
    tw=d.textlength(lab,font=fl); d.text((cx-tw/2,y),lab,font=fl,fill=(236,226,210))
    if str(i) in bubbles:
        b=bubbles[str(i)]; bw=d.textlength(b,font=fb)+28; bx=cx+BDX; by=pad+BY[r]*H/1300
        d.rounded_rectangle((bx,by,bx+bw,by+44),radius=18,fill=(250,244,230),outline=(40,30,25),width=3)
        d.polygon([(bx+18,by+42),(bx+34,by+42),(bx+8,by+62)],fill=(250,244,230))
        d.text((bx+14,by+9),b,font=fb,fill=(150,30,24))
out.save(dst)
