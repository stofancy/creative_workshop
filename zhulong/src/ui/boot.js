// 载入画面：黑里一只闭着的竖眼，缝里漏出一线光。一引入就挂上，不等任何请求。
// 所有动静都是 CSS 的 transform/opacity，跑在合成线程；主线程被占住时呼吸、墨气、轮换的字照样走。
import { FONT, NEAR, WIDE } from './boot-data.js';
const LINES = ['西北海之外，赤水之北，有章尾山。', '有神，人面蛇身而赤，直目正乘。', '其瞑乃晦，其视乃明。', '不食不寝不息，风雨是谒。'];
// 进不去时说的话：第一行说怎么了，第二行说怎么办
const FAILS = {
  gl: '这里画不出山和龙：浏览器没有打开 WebGL2。\n请在设置里开启「硬件加速」，或换新版的 Chrome、Edge。',
  net: '有些东西没有取到，山还缺着一角。\n请看看网络是否通畅，再试一次。',
  err: '路上出了岔子，没能进山。\n再试一次多半就好；还不行，请重启浏览器。',
}, AGAIN = '按任意键重试', SLOW = '第一次进来要多等一会儿，还在准备。';
const N = LINES.length, SEC = 4.6, P = 100 / N, css = `@font-face{font-family:zlboot;src:url(${FONT}) format('woff2');font-display:block}
#zlb{position:fixed;inset:0;z-index:99;overflow:hidden;background:#000;contain:strict;cursor:none}#zlb *{position:absolute}#zlb div,#zlb img,#zlb p{will-change:transform,opacity}
#zlb .eye{left:50%;top:44%;width:0;height:0}#zlb img{width:30.9vh;height:57.6vh;left:-15.45vh;top:-28.8vh;opacity:0;transition:opacity 1.8s cubic-bezier(.3,.1,.3,1)}
#zlb .br{inset:0;animation:zlbr 5.2s ease-in-out infinite alternate}#zlb .cr{inset:0;animation:zlcr 16s cubic-bezier(.12,.6,.3,1) both}
#zlb .sl{left:-.5vh;top:-23vh;width:1vh;height:46vh;transform:scale(.7,.1);transition:transform 1.8s cubic-bezier(.3,.1,.3,1);background:radial-gradient(closest-side,#fffdf2 0,#fff0c4 34%,rgba(255,190,88,.85) 58%,rgba(255,128,28,.24) 82%,transparent)}
#zlb .gl{left:-17vh;top:-27vh;width:34vh;height:54vh;opacity:.12;transform:scale(.35,.2);transition:transform 2s cubic-bezier(.3,.1,.3,1),opacity 2s;background:radial-gradient(closest-side,rgba(255,170,72,.42),rgba(255,132,40,.17) 34%,rgba(255,110,30,.045) 66%,transparent)}
#zlb .pt{left:-7vh;top:-7vh;width:14vh;height:14vh;opacity:0;background:radial-gradient(closest-side,#fff8e2 0,#ffdc96 5%,rgba(255,170,70,.36) 13%,rgba(255,130,40,.09) 42%,transparent)}
#zlb .line{top:76%;width:min(38vh,68vw);height:max(1px,.14vh);left:50%;translate:-50%;background:linear-gradient(90deg,transparent,#b38e595c 6%,#ad87535c 94%,transparent)}
#zlb .gold{inset:0;transform:scaleX(.02);transition:transform 9s linear(0,.62 4%,.8 11%,.94 44%,1);background:linear-gradient(90deg,#ffda90,#bf894b 40%,#bf894b 60%,#ffda90)}
#zlb .gold:before,#zlb .gold:after{content:"";position:absolute;top:-1vh;left:-2.5vh;width:5vh;height:2.1vh;background:radial-gradient(closest-side,#fff6d5 0,#ffc465bd 10%,#f89e4222 40%,transparent)}
#zlb .gold:after{left:auto;right:-2.5vh}
#zlb .gleam{left:38%;width:24%;top:-.42vh;height:1vh;background:radial-gradient(closest-side,#fff9d6,#ffb85755 31%,transparent);animation:glide 1.85s ease-in-out infinite alternate}
@keyframes glide{from{transform:translateX(-154%);opacity:.4}50%{opacity:1}to{transform:translateX(154%);opacity:.4}}
#zlb .sl:before{content:"";position:absolute;inset:35% -180%;background:radial-gradient(closest-side,#fffce9,#ffcb7655 30%,transparent);animation:glint 2.4s ease-in-out infinite alternate}
@keyframes glint{from{transform:translateY(-85%);opacity:.4}50%{opacity:.95}to{transform:translateY(85%);opacity:.4}}
#zlb .mi{left:-25%;top:-25%;width:150%;height:150%;background-size:100% 100%;opacity:.42;animation:zlm1 34s ease-in-out infinite alternate}#zlb .m2{opacity:.34;animation:zlm2 27s ease-in-out infinite alternate}
#zlb .gr{inset:0;opacity:.9}#zlb p{left:0;right:0;top:82.5%;margin:0;text-align:center;font:400 2.15vh/1.6 zlboot,'Noto Serif SC',serif;letter-spacing:.44em;text-indent:.44em;color:#e6d6b0;white-space:pre;opacity:0;animation:zltx ${N * SEC}s linear infinite both}#zlb .tx{inset:0;transition:opacity .45s}#zlb .tx .wt{top:89%;font-size:1.75vh;color:#bcae8e;animation:none;transition:opacity 1.2s}
#zlb .fl{left:50%;top:74.5%;width:max-content;max-width:88vw;translate:-50%;opacity:0;transition:opacity 1.1s .5s;user-select:text}#zlb .fl p{position:static;opacity:1;animation:none;white-space:normal;letter-spacing:.2em;text-indent:.2em;font-size:2.9vh}#zlb .fl p+p{margin-top:1.5vh;font-size:2.2vh;color:#c4b793;letter-spacing:.14em;text-indent:.14em}#zlb .fl .ag{margin-top:4.4vh;font-size:1.95vh;color:#e9c37a;letter-spacing:.4em;text-indent:.4em;animation:zlag 2.6s ease-in-out infinite alternate}@keyframes zlag{0%{opacity:.35}100%{opacity:1}}
@keyframes zlbr{0%{opacity:.76;transform:scale(1,.985)}55%{opacity:.93}100%{opacity:1;transform:scale(1.03,1)}}@keyframes zlcr{0%{transform:scale(1,.8);opacity:.75}100%{transform:none;opacity:1}}
@keyframes zlm1{0%{transform:translate(-7%,3%) scale(1)}100%{transform:translate(8%,-4%) scale(1.12)}}@keyframes zlm2{0%{transform:translate(8%,-2%) scale(-1.1,1.05)}100%{transform:translate(-7%,5%) scale(-1.22,1.1)}}
@keyframes zltx{0%{opacity:0;transform:translateY(.7vh)}${P * .2}%{opacity:.86;transform:none}${P * .8}%{opacity:.86;transform:none}${P}%{opacity:0;transform:translateY(-.5vh)}100%{opacity:0}}`;
// 墨气：低清噪声放大；宣纸：小块噪点加几根纤维，平铺
function mist() { const c = document.createElement('canvas'), w = c.width = 96, h = c.height = 54, g = c.getContext('2d'), d = g.createImageData(w, h), G = Array.from({ length: 700 }, Math.random), v = (x, y, n) => { const i = x | 0, j = y | 0, s = (t => t * t * (3 - 2 * t)), a = s(x - i), b = s(y - j), q = (i, j) => G[(i * 7 + j * 31 + n * 131) % 700]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; };
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) { let s = 0, a = .55, f = 6 / w; for (let o = 0; o < 4; o++) { s += a * v(x * f, y * f * 1.3, o); a *= .5; f *= 2; } const e = Math.min(x, w - 1 - x, (y + .01) * 1.6, (h - 1 - y) * 1.6) / 14; d.data[k] = 122; d.data[k + 1] = 132; d.data[k + 2] = 158; d.data[k + 3] = Math.max(0, s - .5) ** 1.35 * 210 * Math.min(1, e); } g.putImageData(d, 0, 0); return `url(${c.toDataURL()})`; }
function paper() { const c = document.createElement('canvas'), S = c.width = c.height = 256, g = c.getContext('2d'), d = g.createImageData(S, S); for (let k = 0; k < d.data.length; k += 4) { d.data[k] = 226; d.data[k + 1] = 216; d.data[k + 2] = 196; d.data[k + 3] = Math.random() ** 3 * 26; } g.putImageData(d, 0, 0); g.strokeStyle = 'rgba(226,216,196,.05)'; g.lineWidth = .7; for (let i = 0; i < 26; i++) { const x = 20 + Math.random() * 216, y = 20 + Math.random() * 216, a = Math.random() * 6.3, l = 6 + Math.random() * 14; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + .7) * l * 1.3, y + Math.sin(a + .7) * l * 1.3); g.stroke(); } return `url(${c.toDataURL()})`; }
const st = document.createElement('style'), el = document.createElement('div'); st.textContent = css; el.id = 'zlb'; document.head.append(st);
el.innerHTML = `<div class="mi"></div><div class="mi m2"></div><div class="eye"><div class="cr"><div class="br"><img class="n" src="${NEAR}"><img class="w" src="${WIDE}"><div class="gl"></div></div></div><div class="cr"><div class="sl"></div></div><div class="pt"></div></div><div class="gr"></div><div class="tx"><div class="line"><div class="gold"><div class="gleam"></div></div></div>${LINES.map((t, i) => `<p style="animation-delay:${(i * SEC + .5).toFixed(1)}s">${t}</p>`).join('')}<p class="wt">${SLOW}</p></div><div class="fl"></div>`;
const $ = s => el.querySelector(s), m = mist(); $('.mi').style.backgroundImage = $('.m2').style.backgroundImage = m; $('.gr').style.backgroundImage = paper();
document.body.append(el);
export function createBoot() {
  let top = 0, off = null, last = performance.now(), err = null, dead = false;
  // 长度只认已做完的工作；驱动在等最慢的一个程序时，线里的流光和眼缝仍在合成线程上走。
  const prog = k => { if (off || dead || k <= top) return; last = performance.now(); top = k; $('.gold').style.transform = `scaleX(${k})`; const e = 1 - (1 - k) ** 1.5; $('.sl').style.transform = `scale(${.7 + .3 * k},${.1 + .84 * e})`; $('.gl').style.transform = `scale(${.35 + .65 * k},${.2 + .8 * e})`; $('.gl').style.opacity = .12 + .78 * k; $('.n').style.opacity = .35 + .4 * k; $('.w').style.opacity = .04 + .72 * k * k; };
  requestAnimationFrame(() => prog(.02));
  // 进不去：眼闭上，说清楚怎么了。why 是 gl/net/err，或者直接给一句话（换行分两行）
  const fail = (why = 'err') => {
    if (dead || off) return; dead = true; stop(); const [a, ...b] = (FAILS[why] || String(why)).split('\n'); $('.fl').append(...[a, ...b, AGAIN].map((t, i) => { const p = document.createElement('p'); p.textContent = t; if (i > b.length) p.className = 'ag'; return p; }));
    $('.tx').style.opacity = 0; $('.fl').style.opacity = 1; $('.sl').style.transform = 'scale(.8,.62)'; $('.sl').style.opacity = .5; $('.gl').style.opacity = .16; $('.n').style.opacity = .42; $('.w').style.opacity = 0; el.style.cursor = 'auto'; setTimeout(() => { for (const n of ['keydown', 'pointerdown']) addEventListener(n, e => { if (n === 'keydown' ? !/^(F\d+|Alt|Control|Meta|Shift|Tab)$/.test(e.key) : !getSelection().toString()) location.reload(); }); }, 900);
  };
  // 载入时没人接住的错：两秒半没有进展就当进不去。很久没进展又没报错，先安抚一句
  const note = e => { err = e.reason || e.error || e.message || e; }, tick = setInterval(() => { const w = performance.now() - last; $('.wt').style.opacity = w > 9000 ? .9 : 0; if (err && w > 2500) { const m = String(err?.message || err); fail(!document.createElement('canvas').getContext('webgl2') || /webgl|context/i.test(m) ? 'gl' : /fetch|network|load|json|decod|unexpected token|image/i.test(m) ? 'net' : 'err'); } }, 500), stop = () => { clearInterval(tick); removeEventListener('error', note); removeEventListener('unhandledrejection', note); }; addEventListener('error', note); addEventListener('unhandledrejection', note);
  return {
    prog, fail, el, shown: new Promise(r => requestAnimationFrame(() => setTimeout(r))), // 第一帧交出去之后
    // 光缝收成一点，飘到标题「燭」字那只眼的位置，黑底化开；标题的眼正好在那里睁开
    done() {
      if (off) return off; stop(); const go = (s, k, o) => $(s).animate(k, { fill: 'forwards', ...o }), u = Math.min(innerHeight / 1080, innerWidth / 1720), dx = -118 * u, dy = .325 * innerHeight - 166 * u - .44 * innerHeight, E = 'cubic-bezier(.5,0,.2,1)';
      $('.gold').style.transition = 'transform .18s ease-out';
      go('.tx', [{ opacity: 0 }], { duration: 350, delay: 120 }); go('.sl', [{ transform: 'scale(.9,.012)', opacity: 1, offset: .85 }, { transform: 'scale(.9,.012)', opacity: 0 }], { duration: 640, easing: 'cubic-bezier(.6,0,.3,1)' }); for (const s of ['.n', '.w', '.gl']) go(s, [{ opacity: 0 }], { duration: 520, easing: 'ease-in' });
      go('.pt', [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1)', offset: .32 }, { opacity: 1, transform: `translate(${dx}px,${dy}px) scale(.8)`, offset: .72, easing: 'ease-in' }, { opacity: 0, transform: `translate(${dx}px,${dy}px) scale(.8,1.6)` }], { delay: 300, duration: 1700, easing: E });
      const bg = document.createElement('div'); bg.style.cssText = 'inset:0;background:#000'; el.prepend(bg); el.style.background = 'none'; el.style.pointerEvents = 'none'; for (const a of [bg, $('.mi'), $('.m2'), $('.gr')]) a.animate([{ opacity: 0 }], { delay: 700, duration: 1200, fill: 'forwards', easing: 'ease-in-out' });
      return off = new Promise(r => setTimeout(() => { el.remove(); st.remove(); r(); }, 2050));
    },
  };
}
