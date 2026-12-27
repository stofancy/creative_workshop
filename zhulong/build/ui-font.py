# 字体子集，只收源码字符串里真用到的字；改了文案就重跑一次。都是 OFL。
# 正文朱雀仿宋 → font-text；毛笔字马善政（名牌、暂停、结局数字、章名备用）→ font-brush；载入画面的字（连同进不去时说的话） → 内嵌进 src/ui/boot-data.js
import subprocess, os, re, glob, base64
F = os.environ.get('ZLF', 'build/fonts') + '/'; lat = ''.join(map(chr, range(32, 127))) + '·—…「」『』《》（），。！？：；、“”‘’　×／一二三四五六七八九十余魇剑冢瞑'
lit = set()
for f in glob.glob('src/**/*.js', recursive=True):
    if '/dev/' in f or f.endswith('boot-data.js'): continue
    for m in re.findall(r"'(?:[^'\\\n]|\\.)*'|\"(?:[^\"\\\n]|\\.)*\"|`(?:[^`\\]|\\.)*`", open(f).read()): lit |= {c for c in m if c > '\u2e80'}
card = ''.join(re.findall(r"ui\.card\([^,]+,\s*'([^']+)'", open('src/game/story.js').read())); brush = '烛龙歇剑万归一息零二两三四五六七八九十百千分秒整' + card; bj = open('src/ui/boot.js').read(); boot = ''.join(sorted({c for c in ''.join(re.findall(r"'([^'\n]*)'", bj[bj.index('const LINES'):bj.index('const N =')])) if c > ' '})) + ''.join(map(chr, range(32, 127)))
def sub(src, ch, out): open('/tmp/ui-ch.txt', 'w').write(ch); subprocess.run(['.venv/bin/pyftsubset', src, '--text-file=/tmp/ui-ch.txt', '--flavor=woff2', '--output-file=' + out, '--layout-features=*', '--no-hinting', '--desubroutinize'], check=True); print(out, len(set(ch)), '字', os.path.getsize(out) // 1024, 'KB')
T, B = F + 'zhuque/ZhuqueFangsong-Regular.ttf', F + 'mashanzheng/MaShanZheng-Regular.ttf'
sub(T, ''.join(sorted(lit)) + lat, 'assets/font-text.woff2'); sub(B, brush, 'assets/font-brush.woff2'); sub(T, boot, '/tmp/ui-boot.woff2')
b64 = lambda p: base64.b64encode(open(p, 'rb').read()).decode()
with open('src/ui/boot-data.js', 'w') as o:
    o.write('// build/ui-font.py 生成：载入画面用的字和图，内嵌，不等任何请求\n'); o.write(f"export const FONT = 'data:font/woff2;base64,{b64('/tmp/ui-boot.woff2')}';\n")
    for n in ('near', 'wide'): o.write(f"export const {n.upper()} = 'data:image/webp;base64,{b64(f'/tmp/ui-boot-{n}.webp')}';\n")
print('boot-data.js', os.path.getsize('src/ui/boot-data.js') // 1024, 'KB')
with open('assets/font-LICENSE.txt', 'w') as o:
    for n, p in (('朱雀仿宋 Zhuque Fangsong (font-text.woff2)', 'zhuque/LICENSE.txt'), ('马善政毛笔楷书 Ma Shan Zheng (font-brush.woff2, font-ink-*.webp)', 'mashanzheng/OFL.txt'), ('刘建毛草 Liu Jian Mao Cao (font-ink-title.webp, font-ink-num.webp)', 'liujianmaocao/OFL.txt')): o.write(f'===== {n} =====\n' + open(F + p).read() + '\n\n')
