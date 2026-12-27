"""建筑材质。RG 为切空间斜率，B 为明度与遮蔽，A 为磨损、鎏金或苔。"""
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from PIL import Image, ImageDraw, ImageFilter, ImageFont

out = Path(__file__).resolve().parents[1] / 'assets'
rng = np.random.default_rng(762)
W = 512
y, x = np.mgrid[0:W, 0:W] / W

def noise(nx, ny=None):
    a = rng.standard_normal((ny or nx, nx))
    return nd.map_coordinates(a, [y * a.shape[0], x * nx], order=2, mode='grid-wrap')

def fract(x): return x - np.floor(x)
def clamp(x): return np.clip(x, 0., 1.)
def ridge(x): return 2 * abs(fract(x + .5) - .5)

def save(name, *channels):
    a = (clamp(np.stack(channels, axis=-1)) * 255 + .5).astype('uint8')
    Image.fromarray(a).save(out / ('arch-' + name + '.png'), compress_level=6)

def surface(name, h, b, a):
    def diff(axis): return .5 + (np.roll(h, 1, axis) - np.roll(h, -1, axis)) * .25
    save(name, diff(1), diff(0), b, a)

stone = noise(6) + noise(13) * .7 + noise(27) * .55 + noise(62) * .4 + noise(143) * .35
sand = noise(330)
lichen = clamp((noise(4) + noise(17) * .6 + noise(93) * .5 + sand * .32 - 1.) * 1.9)
edge = np.maximum(ridge(y * 4), ridge(x * 2 + .5 * np.floor(y * 4)))
seam = clamp((edge - .91 + .021 * stone) * 12)
surface('stone', .62 * stone + .26 * sand - seam * 3, .6 + .085 * stone + sand * .09 - seam * .36, lichen)

warp = noise(5, 3) * .006 + noise(24, 5) * .001
knots = np.hypot(ridge(x - .25), ridge(y - .25) * .6)
warp += .02 * np.exp(-knots ** 2 * 47)
f = x + warp
fibre = np.sin(f * 218 * np.pi + noise(64, 10)) * .36 + noise(169, 8) * .83 + noise(18, 3) * .4
crack = clamp((noise(35, 5) + noise(99, 9) * .46 - 1.45) * 2) * clamp((1 - ridge(f * 39)) * 2 - 1)
wear = clamp((noise(16, 6) + .34 * stone + .55 * fibre + sand * .26 - 1.1) * 1.75)
surface('wood', .19 * fibre + .11 * sand - crack * 2.4, .58 + .1 * fibre + .043 * stone + .052 * sand - crack * .53, wear)

# 一垄板瓦套筒瓦，错缝，釉面磨损。整图八垄六叠。
f = x * 8
r = ridge(f)
roll = np.sqrt(clamp(1 - (r / .42) ** 2))
row = y * 6 + (r > .42) * .48 + .012 * stone
overlap = fract(row)
chips = clamp((stone - 1.2) * 2) * clamp((ridge(row) - .69) * 4)
gray = rng.random((6, 8))[np.floor(row).astype(int) % 6, np.floor(f + .5).astype(int) % 8]
surface('tile', 10 * roll + 5 * (1 - r) ** 2 + 2.8 * overlap + .14 * sand - chips,
        .44 + .2 * roll + gray * .26 - .26 * clamp(1 - overlap * 10) - .13 * chips + stone * .034,
        lichen * (.95 - .65 * roll))

# 大钟：夔龙兽面、雷纹地、变形莲瓣。每扇独立一对金眼。
S = 1024
relief = Image.new('L', (S, S), 0)
gold = Image.new('L', (S, S), 0)
d = ImageDraw.Draw(relief)
g = ImageDraw.Draw(gold)

def line(points, w=8, high=145, gilt=False):
    d.line(points, high, w, joint='curve')
    g.line(points, 230 if gilt else 12, w, joint='curve')

def coin(cx, cy, r, high, gilt):
    a = (cx-r, cy-r, cx+r, cy+r)
    d.ellipse(a, fill=high)
    g.ellipse(a, fill=240 if gilt else 8)

for i in range(16):
    for j in range(16):
        line([(i*64+a, j*64+b) for a,b in [(4,60),(4,4),(59,4),(59,59),(17,59),(17,18),(46,18),(46,44),(30,44),(30,30)]], 5, 40)
for a,b in [(8,96),(928,1016)]:
    for t in [a,b]: line([(0,t),(S,t)], 12, 180, True)
    for i in range(8):
        line([(i*128+u,a+v) for u,v in [(0,44),(42,12),(92,12),(92,61),(63,61),(63,35),(81,35)]],9,148,True)
        line([(i*128+u,a+v) for u,v in [(128,44),(86,76),(36,76),(36,27),(52,27)]],9,148)
for hand in [-1,1]:
    def mirror(p): return [(512+hand*u,v) for u,v in p]
    def stroke(p, w=40, gilt=False):
        line(mirror(p), w, 140, gilt)
        line(mirror(p), w//3, 192, gilt)
    stroke([(0,134),(158,219),(230,220),(176,179),(337,127),(470,144),(354,267),(235,267),(278,208),(346,200)],23,True)
    stroke([(10,410),(143,308),(365,301),(474,232),(382,372),(301,369),(215,359),(99,380),(51,463)],42)
    stroke([(20,392),(144,299),(350,295),(453,246)],9,True)
    stroke([(98,466),(140,400),(343,405),(270,484),(177,500),(98,466)],24,True)
    for r,h,au in [(59,175,False),(45,212,True),(27,48,False),(14,254,True)]: coin(512+hand*198,444,r,h,au)
    stroke([(364,415),(465,337),(467,481),(344,553),(343,499),(405,458),(414,427)],30)
    stroke([(28,473),(111,542),(258,531),(334,607),(460,549),(457,646),(340,676),(279,591),(118,590),(135,641),(194,645),(217,617)],27,True)
    stroke([(25,564),(78,639),(40,695),(113,711),(232,670),(284,722),(375,737),(468,703)],28)
    stroke([(11,730),(140,784),(191,748),(267,795),(381,795),(461,764),(357,868),(170,873),(125,838)],22,True)
    stroke([(35,300),(88,263),(26,214)],23)
    stroke([(4,901),(85,798),(124,893)],17)
line([(512,186),(512,704)],36,180,True)
for cy in [253,483,626]:
    coin(512,cy,30,90,False); coin(512,cy,21,230,True)
h = np.asarray(relief.filter(ImageFilter.GaussianBlur(3))) / 255
a = np.asarray(gold.filter(ImageFilter.GaussianBlur(1.5))) / 255
surface('bronze', h * 19, .51 + .45 * h, a)

# 钟肩以《山海经》两则记述间隔排布，每则各八列。
verse = ('鐘山之神名曰燭陰視為晝瞑為夜吹為冬呼為夏不飲不食不息息為風身長千里在無啟之東其為物人面蛇身赤色居鐘山下'.ljust(64) +
         '西北海之外赤水之北有章尾山有神人面蛇身而赤直目正乘其瞑乃晦其視乃明不食不寢不息風雨是謁是燭九陰是謂燭龍'.ljust(64))
script = Image.new('L', (2048, 512))
pen = ImageDraw.Draw(script)
font = ImageFont.truetype('NotoSerifSC-VF.ttf', 58)
for i in range(32):
    for j in range(8):
        c = verse[(8*i+j) % len(verse)]
        pen.text((2015-i*64, 32+j*64),c,font=font,fill=255,stroke_width=1,anchor='mm')
r = np.asarray(script.filter(ImageFilter.GaussianBlur(.8))) / 255
surface('script',r*3,.68+.31*r,r)

plaque = Image.new('L',(768,256))
pen = ImageDraw.Draw(plaque)
font = ImageFont.truetype('simkai.ttf',218)
pen.text((384,129),'門天望',font=font,fill=255,anchor='mm',stroke_width=2)
pen.rectangle((9,10,758,245),outline=215,width=4)
pen.rectangle((18,19,749,236),outline=215,width=2)
r = np.asarray(plaque.filter(ImageFilter.GaussianBlur(1.25))) / 255
surface('plaque',r*4,.76+.22*r,r)

# 隔窗的人影，手持灯盏。三列不同剪影与空白列。
shadow = Image.new('L', (1024,512), 0)
d = ImageDraw.Draw(shadow)
for i in range(3):
    ox, oy = 133+256*i, [0,40,-18][i]
    def shape(p): d.polygon([(ox+u, oy+v) for u,v in p],205)
    def disk(x,y,rx,ry): d.ellipse((ox+x-rx,oy+y-ry,ox+x+rx,oy+y+ry),205)
    disk(0,199,23,31); disk(-6,171,13,16)
    shape([(15,192),(25,207),(16,211),(9,218),(10,238),(41,253),(50,327),(44,398),(68,536),(-61,536),(-45,337),(-53,281),(-39,251),(-11,236),(-12,215)])
    if i==1: shape([(-23,187),(-36,289),(-3,262),(-14,201)])
    else: shape([(24,250),(61,306),(93,260),(102,267),(74,372),(33,351)])
shadow.filter(ImageFilter.GaussianBlur(5.7)).save(out / 'arch-shadow.png')
