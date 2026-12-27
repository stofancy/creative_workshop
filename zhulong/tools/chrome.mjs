// Windows 端无头 Chrome，走真显卡；常驻一个，反复用。
import { spawn } from 'node:child_process'; import puppeteer from 'puppeteer-core';
const WIN = '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe', PORT = +process.env.CPORT || 9777;
// Windows 上无头 Chrome 的鼠标锁定是真的：会把用户的光标扣在屏幕一角。测试一律换成网页里的假锁定，游戏照样以为锁住了，系统光标碰不到
const FAKE_LOCK = () => {
  let el = null; const changed = () => queueMicrotask(() => document.dispatchEvent(new Event('pointerlockchange')));
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => el });
  Element.prototype.requestPointerLock = function () { el = this; changed(); return Promise.resolve(); };
  Document.prototype.exitPointerLock = function () { if (el) { el = null; changed(); } };
};
export async function chrome() {
  const go = async () => {
    const b = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + PORT, protocolTimeout: 600000, defaultViewport: null }), open = b.newPage.bind(b);
    b.newPage = async (...a) => { const p = await open(...a); await p.evaluateOnNewDocument(FAKE_LOCK); return p; };
    const s = await b.target().createCDPSession(); await s.send('Browser.setPermission', { permission: { name: 'pointer-lock' }, setting: 'denied' }).catch(() => {}); await s.detach().catch(() => {}); // 第二道：浏览器层面也拒绝
    return b;
  };
  try { return await go(); } catch { /* 还没开 */ }
  spawn(WIN, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=C:\\Windows\\Temp\\zhulong-' + PORT, '--ignore-gpu-blocklist', '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--force-device-scale-factor=1', '--window-size=1920,1080', '--disable-gpu-vsync', '--disable-frame-rate-limit', 'about:blank'], { stdio: 'ignore', detached: true }).unref();
  for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 250)); try { return await go(); } catch { /* 等 */ } }
  throw Error('Chrome 没起来');
}
