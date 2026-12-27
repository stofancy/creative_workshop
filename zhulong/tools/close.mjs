// 关掉某个端口上自己开的 Chrome：node tools/close.mjs 9801 9802
import puppeteer from 'puppeteer-core';
for (const P of process.argv.slice(2)) try { const b = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + P, defaultViewport: null }); await b.close(); console.log(P, '已关'); } catch (e) { console.log(P, '没开或关不掉', String(e.message).slice(0, 80)); }
process.exit(0);
