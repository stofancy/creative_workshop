// 截图：tools/run.sh 浏览器端口 node tools/shot.mjs 名字 "查询串" [步骤JSON] ；步骤 = [{js:"...", n:帧数, shot:"名", crop:[x,y,w,h], w:输出宽}]
import { chrome } from './chrome.mjs'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const [name = 'a', q = '', plan] = process.argv.slice(2), W = +process.env.W || 1600, H = +process.env.H || 900;
const steps = plan ? JSON.parse(plan.startsWith('@') ? fs.readFileSync(plan.slice(1), 'utf8') : plan) : [{ n: 40, shot: name }];
const b = await chrome(), p = await b.newPage(); let bad = 0;
p.on('console', m => { const t = m.text(); if (m.type() === 'error' || /shader|WebGL|THREE|LOG/.test(t)) { if (bad++ < 14) console.log('[' + m.type() + ']', t.slice(0, 1500)); } });
p.on('pageerror', e => console.log('[页面错误]', String(e.stack || e).slice(0, 900)));
await p.setViewport({ width: W, height: H });
const t0 = Date.now(); await p.goto(`http://127.0.0.1:${process.env.PORT || 5400}/?dev&${q}`, { waitUntil: 'domcontentloaded' });
try { await p.waitForFunction('window.G&&G.ready', { timeout: 120000 }); } catch { console.log('没有准备好'); await b.disconnect(); process.exit(1); }
console.log('载入', Date.now() - t0, 'ms');
for (const s of steps) {
  if (s.js) { const r = await p.evaluate(s.js); if (r !== undefined && r !== null) console.log(typeof r === 'string' ? r : JSON.stringify(r)); }
  if (s.n) await p.evaluate(n => G.run(n), s.n);
  if (s.shot) {
    const o = { path: `shots/${s.shot}.png`, type: 'png' }; if (s.crop) o.clip = { x: s.crop[0], y: s.crop[1], width: s.crop[2], height: s.crop[3] };
    await p.screenshot(o); const w = s.w || 1200;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `shots/${s.shot}.png`, '-vf', `scale='min(${w},iw)':-2:flags=lanczos`, '-q:v', '3', `shots/${s.shot}.jpg`]); fs.unlinkSync(`shots/${s.shot}.png`);
  }
}
await p.close(); await b.disconnect(); process.exit(0);
