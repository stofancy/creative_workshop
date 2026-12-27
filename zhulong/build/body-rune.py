# 身上八根钉的碑文：四面各五字，R 刻痕 G 晕。字体 Yuji Boku（OFL），和龙额那根同一手笔
import os; from PIL import Image, ImageDraw, ImageFont, ImageFilter
H = os.path.dirname(os.path.abspath(__file__)); TEXT = ('敕鎮燭龍脊', '八釘貫其骨', '永不得復明', '拔者同其滅'); S = 4; CW, CH, G = 256, 166, 150
ft = ImageFont.truetype(f'{H}/fonts/yujiboku/YujiBoku.ttf', 160 * S); out = Image.new('L', (CW * 4, CH * 5 + 2))
for i, t in enumerate(TEXT):
    for j, ch in enumerate(t):
        g = Image.new('L', (240 * S, 240 * S)); ImageDraw.Draw(g).text((40 * S, 20 * S), ch, font=ft, fill=255, stroke_width=S, stroke_fill=255); b = g.getbbox(); g = g.crop(b); k = G / max(g.size[0], g.size[1]); g = g.resize((max(1, round(g.size[0] * k)), max(1, round(g.size[1] * k))), Image.LANCZOS)
        out.paste(g, (i * CW + (CW - g.size[0]) // 2, j * CH + (CH - g.size[1]) // 2))
# 贴到钉上时左右、上下都是反的：每一竖条转半圈
o = Image.new('L', out.size)
for i in range(4): o.paste(out.crop((i * CW, 0, (i + 1) * CW, out.size[1])).rotate(180), (i * CW, 0))
glow = o.filter(ImageFilter.GaussianBlur(13)).point(lambda v: min(255, int(v * 1.5)))
Image.merge('RGB', (o, glow, Image.new('L', o.size))).save(f'{H}/../assets/body-rune.png', optimize=True); print(o.size, os.path.getsize(f'{H}/../assets/body-rune.png'))
