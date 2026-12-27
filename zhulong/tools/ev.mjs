// 在页面里算一段：tools/run.sh 浏览器端口 node tools/ev.mjs "网址参数" "JS"。默认不渲染，DRAW=1 才画
import { chrome } from './chrome.mjs'; const b = await chrome(), p = await b.newPage(); p.on('pageerror', e => console.log('[页面错误]', String(e.stack || e).slice(0, 600)));
await p.setViewport({ width: 640, height: 360 }); await p.goto('http://127.0.0.1:' + (process.env.PORT || 5400) + '/?dev&' + process.argv[2], { waitUntil: 'domcontentloaded' }); await p.waitForFunction('window.G&&G.ready', { timeout: 180000 }); if (!process.env.DRAW) await p.evaluate(() => { W.E.render = () => {}; });
const r = await p.evaluate(process.argv[3]); console.log(typeof r === 'string' ? r : JSON.stringify(r, null, 1)); await p.close(); process.exit(0);
