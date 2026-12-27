// 宣传片：分镜表 trailer.json 一段一段录（只录音效），再按配乐 trailer-music.json 的小节剪到一起。
// 一条命令出高清成片：PORT=54xx W=1920 H=1080 tools/run.sh 98xx node tools/trailer.mjs all 成片.mp4
// 分开跑：… trailer.mjs rec [段名,…]   录（W/H/CRF/PRESET 传给 film.mjs；已经录好的同尺寸段加 KEEP=1 跳过）
//         node tools/trailer.mjs cut 成片.mp4   剪（不开浏览器）       node tools/trailer.mjs sheet 拼图.jpg 成片.mp4   每秒一帧拼图
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
const D = process.env.DIR || 'shots/tr', PRE = .6, POST = 1.2, read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8')); fs.mkdirSync(D, { recursive: true });
// 分镜表每段：n 名字，q 网址参数，t 秒，seed 随机种子，p 开录前先跑几秒（默认 .6；要正好从某一刻开录就写 .05），vol 音效音量，fin/fout 淡入淡出，
// ui：1 全要（按键提示永远不出现），line 只留字幕，title 只留片名，不写就什么都没有。js 里的手边工具：skip 快进几帧，until 快进到条件成立，at 开录后第几秒做什么，cam 自己架机位，hold 剧情停在这儿，say 打一句字幕
export const PRE_ = s => s.p ?? PRE, code = s => { const p = PRE_(s), css = { 1: '', line: '#ui *{visibility:hidden!important}#ui .lines,#ui .lines *{visibility:visible!important}', title: '#ui .t-go,#ui .card{display:none!important}' }[s.ui] ?? '#ui{visibility:hidden!important}';
  return `(()=>{document.head.insertAdjacentHTML('beforeend','<style>#ui .hint{display:none!important}${css}</style>');const R=W.E.render,V=THREE.Vector3,S=W.story,P=W.player,D=W.dragon,C=W.combat,H=W.serpent.head,A=W.audio,play=A.play,line=W.ui.line.bind(W.ui);A.play=()=>{};W.ui.line=()=>{};
const run=(n,f)=>{W.E.render=()=>{};let i=0;while(i<n&&!f?.()){W.frame(1/60);i++;}W.E.render=R;W.E.cut=true;if(f&&i>=n)console.error('等不到',f+'');return i;},skip=n=>run(n),until=(f,m=9000)=>run(m,f);
const Q=[],at=(t,f)=>Q.push([t,f]),say=(t,s,d)=>at(t,()=>line(s,d)),cam=(f,o={})=>W.rig.play({dur:1e9,hard:true,at:(t,k)=>f(t-${p},k),...o}),hold=()=>{S.gen={next:()=>({value:()=>false,done:false})};S.w=()=>false;S.wt=0;},ss=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x);},mix=(a,b,k)=>a+(b-a)*k;
${s.js}
;A.play=play;let T=-${p};const F=W.frame;W.frame=dt=>{for(let i=Q.length;i--;)if(T>=Q[i][0]-1e-6)Q.splice(i,1)[0][1]();F(dt);T+=dt;};})()`; };
const SEG = read('./trailer.json').filter(s => !s.skip), BED = read('./trailer-music.json'), [cmd, arg, arg2] = process.argv.slice(2), ff = (...a) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...a], { encoding: 'utf8', maxBuffer: 1e9 }); if (r.status) { console.error(String(r.stderr || r.error).replace(/\[\d+:a\][^\n]{300,}/g, "…").slice(-2500)); process.exit(1); } return r.stderr; };
function rec(only) {
  const t0 = Date.now(), size = `${process.env.W || 1920}x${process.env.H || 1080}`; let bad = 0;
  for (const s of SEG) { const out = `${D}/${s.n}.mp4`; if (only && !only.split(',').includes(s.n)) continue; if (process.env.KEEP && fs.existsSync(out) && spawnSync('ffmpeg', ['-i', out], { encoding: 'utf8' }).stderr.includes(size)) { console.log(s.n, '有了'); continue; }
    let ok = false; for (let i = 0; i < 3 && !ok; i++) { const t = Date.now(), r = spawnSync('node', ['tools/film.mjs', out, s.q, String(s.t), code(s)], { stdio: 'inherit', env: { ...process.env, SEED: String(s.seed || 7), MUSIC: '0', KEEPWAV: '1', PRE: PRE_(s), POST } }); ok = !r.status; console.log(s.n, s.t + ' 秒', ok ? '好了' : '失败', ((Date.now() - t) / 1000 | 0) + ' 秒'); if (!ok) spawnSync('sleep', ['12']); } bad += !ok; }
  console.log(bad ? bad + ' 段没录成' : '全部录好', '用时', ((Date.now() - t0) / 6e4).toFixed(1), '分'); if (bad) process.exit(1);
}
function cut(out) {
  const at = []; let T = 0; for (const s of SEG) { at.push(T); T += s.t; }
  // 声音：音效每段各带前后一截，切点上互相叠过去；配乐按表排，音效响的时候让一让
  const args = [], f = [], X = .09; SEG.forEach(s => args.push('-i', `${D}/${s.n}.mp4.wav`)); BED.forEach(m => args.push('-i', `assets/audio-${m.f}.ogg`)); const n = SEG.length;
  SEG.forEach((s, i) => { const pr = PRE_(s), a = Math.min(X, pr, at[i]), z = i === n - 1 ? 0 : Math.min(s.post ?? .25, POST), L = a + s.t + z; f.push(`[${i}:a]aresample=48000,atrim=${pr - a}:${pr - a + L},asetpts=PTS-STARTPTS,volume=${s.vol ?? 1},afade=in:0:d=${Math.max(a, .02)},afade=out:st=${L - z - .02}:d=${z + .02},adelay=${Math.round((at[i] - a) * 48000)}S:all=1[a${i}]`); });
  f.push(SEG.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${n}:normalize=0:duration=longest,volume=${process.env.SFX || 3.2},alimiter=limit=.7:attack=4:release=90:level=0,apad,atrim=0:${T},asplit[s1][key]`);
  BED.forEach((m, i) => f.push(`[${n + i}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=${.25 + (m.from || 0)}:${.25 + (m.from || 0) + m.len},asetpts=PTS-STARTPTS,volume=${m.vol ?? 1},afade=in:0:d=${m.in ?? .02},afade=out:st=${m.len - (m.out ?? .3)}:d=${m.out ?? .3},adelay=${Math.round(m.at * 48000)}S:all=1[m${i}]`));
  f.push(BED.map((_, i) => `[m${i}]`).join('') + `amix=inputs=${BED.length}:normalize=0:duration=longest,apad,atrim=0:${T}[mus]`, `[mus][key]sidechaincompress=threshold=.16:ratio=2.6:attack=12:release=260:knee=5[m]`, `[s1][m]amix=inputs=2:normalize=0:duration=first,afade=in:0:d=0.05,afade=out:st=${T - 1.4}:d=1.4[a]`);
  const raw = `${D}/mix.wav`, fin = `${D}/fin.wav`, lufs = p => { const r = ff('-i', p, '-af', 'ebur128=peak=true', '-f', 'null', '-'), g = k => +[...r.matchAll(k)].pop()[1]; return { I: g(/I:\s+(-?[\d.]+) LUFS/g), P: g(/Peak:\s+(-?[\d.]+) dBFS/g) }; };
  ff(...args, '-filter_complex', f.join(';'), '-map', '[a]', '-c:a', 'pcm_f32le', raw); let g = -14 - lufs(raw).I, m; for (let i = 0; i < 5; i++) { ff('-i', raw, '-af', `volume=${g}dB,aresample=192000,alimiter=limit=.832:attack=3:release=70:level=0,aresample=48000`, '-c:a', 'pcm_s24le', fin); m = lufs(fin); if (Math.abs(m.I + 14) < .15) break; g += -14 - m.I; } // 压到 -14 LUFS，真峰值 -1.5 dB 上下
  // 画面：全部硬切，逐段数帧，切点一帧不差
  const v = SEG.flatMap(s => ['-i', `${D}/${s.n}.mp4`]), vf = SEG.map((s, i) => { const k = Math.round((at[i] + s.t) * 60) - Math.round(at[i] * 60); return `[${i}:v]trim=end_frame=${k},setpts=N/60/TB,settb=1/60,setsar=1,format=yuv420p${s.fin ? `,fade=in:0:${Math.round(s.fin * 60)}:c=${s.finc || 'black'}` : ''}${s.fout ? `,fade=out:${k - Math.round(s.fout * 60)}:${Math.round(s.fout * 60)}:c=${s.foutc || 'black'}` : ''}[v${i}]`; }).join(';') + ';' + SEG.map((_, i) => `[v${i}]`).join('') + `concat=n=${n}:v=1:a=0,fps=60[v]`;
  ff(...v, '-i', fin, '-filter_complex', vf, '-map', '[v]', '-map', n + ':a', '-c:v', 'libx264', '-preset', process.env.PRESET || 'slow', '-crf', process.env.CRF || '17', '-g', '120', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', out);
  const e = lufs(out); console.log('成片', out, T.toFixed(2) + ' 秒', `${e.I} LUFS 真峰值 ${e.P} dB`, (fs.statSync(out).size / 1e6).toFixed(0) + ' MB'); console.log(at.map((t, i) => SEG[i].n + '@' + t.toFixed(3)).join(' '));
}
if (cmd === 'rec') rec(arg); else if (cmd === 'cut') cut(arg || 'shots/宣传片.mp4'); else if (cmd === 'all') { rec(); cut(arg || 'shots/宣传片.mp4'); } else if (cmd === 'sheet') ff('-i', arg2, '-vf', `fps=1:round=down,scale=320:-2,tile=${process.env.COLS || 10}x${process.env.ROWS || 12}`, '-frames:v', '1', '-q:v', '3', arg);
