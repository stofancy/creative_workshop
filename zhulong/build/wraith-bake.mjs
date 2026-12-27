// 烘焙魇：在浏览器里跑 src/actor/wraithCarve.js（刻纹和符字要用 Canvas），打包成 assets/wraith-bake.bin
// 用法：CPORT=9422 node build/wraith-bake.mjs   改了 wraithCarve.js 就要重跑
// 格式（整体 deflate-raw）：u32 头长 | JSON 头 | 逐块数据。u16 流一律存差分，低字节一片、高字节一片。读取端在 wraith.js 的 unpack()
import * as esbuild from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { chrome } from '../tools/chrome.mjs';
const root = path.resolve(import.meta.dirname, '..');
const js = (await esbuild.build({ stdin: { resolveDir: root, contents: `import { carveAll } from './src/actor/wraithCarve.js'; globalThis.pack = ${pack};\nglobalThis.bake = () => pack(carveAll());` }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
function pack({ mesh, tex }) {
  const parts = [], head = { mesh: [], tex: [] }, u16 = (n, get) => { const o = new Uint8Array(n * 2); let l = 0; for (let i = 0; i < n; i++) { const v = get(i) & 65535, d = v - l & 65535; o[i] = d & 255; o[n + i] = d >> 8; l = v; } parts.push(o); }, s16 = x => Math.round(Math.max(-1, Math.min(1, x)) * 32767);
  for (const [name, { pos, nor, pc, ed, idx }] of mesh) {
    const n = pos.length / 3, piece = []; for (let i = 0; i < n; i++) { const c = pc.slice(i * 4, i * 4 + 4), l = piece.at(-1); if (l && l[1] === c[0] && l[2] === c[1] && l[3] === c[2]) l[0]++; else piece.push([1, ...c]); }
    let R = 0; for (const p of pos) R = Math.max(R, Math.abs(p)); head.mesh.push({ name, n, ni: idx.length, R, piece }); for (let a = 0; a < 3; a++) u16(n, i => s16(pos[i * 3 + a] / R));
    const oct = i => { let x = nor[i * 3], y = nor[i * 3 + 1], z = nor[i * 3 + 2]; const s = Math.abs(x) + Math.abs(y) + Math.abs(z); x /= s; y /= s; return z >= 0 ? [x, y] : [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1)]; }; for (let a = 0; a < 2; a++) u16(n, i => s16(oct(i)[a])); parts.push(new Uint8Array(ed)); u16(idx.length, i => idx[i]);
  }
  for (const [name, S, d] of tex) { head.tex.push({ name, S, n: d.length }); parts.push(d); }
  const H = new TextEncoder().encode(JSON.stringify(head)), n = parts.reduce((a, p) => a + p.length, 4 + H.length), o = new Uint8Array(n); new DataView(o.buffer).setUint32(0, H.length, true); o.set(H, 4); let q = 4 + H.length; for (const p of parts) { o.set(p, q); q += p.length; }
  globalThis.packed = o; return n;
}
const b = await chrome(), p = await b.newPage(); await p.evaluate(js); const n = await p.evaluate(() => bake()), out = [];
for (let i = 0; i < n; i += 3e6) out.push(Buffer.from(await p.evaluate(i => { const s = packed.subarray(i, i + 3e6); let t = ''; for (let k = 0; k < s.length; k += 32768) t += String.fromCharCode(...s.subarray(k, k + 32768)); return btoa(t); }, i), 'base64'));
const raw = Buffer.concat(out), z = zlib.deflateRawSync(raw, { level: 9 }); fs.writeFileSync(root + '/assets/wraith-bake.bin', z); console.log(`原始 ${(raw.length / 1e6).toFixed(2)} MB，成品 ${(z.length / 1e6).toFixed(2)} MB`);
await p.close(); await b.disconnect(); process.exit(0);
