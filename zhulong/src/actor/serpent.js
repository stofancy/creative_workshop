import { Vector3 as V, Quaternion, Matrix4 } from 'three';

const { sin, cos, sqrt, min, max, abs, exp, PI } = Math;
const sat = x => min(1, max(0, x));
const ease = x => (x = sat(x), x * x * (3 - 2 * x));
const ramp = (a, b, t) => ease((t - a) / (b - a));
const pulse = x => abs(x) < 1 ? .5 + .5 * cos(PI * x) : 0;
const chain = n => Array.from({ length: n }, () => new V());
const Y = new V(0, 1, 0), sun = new V(.42, .17, -.89).normalize();
const duration = { ring: 20, escort: 20, sleep: 12, nightmare: 8, wake: 9, gaze: 7, swim: 18, strike: 4.8, sweep: 5, breathe: 7, stagger: 3.6, present: 5, ascend: 20 };
const coiled = name => name === 'sleep' || name === 'nightmare';
const BEND = 3.4, SOFT = 1, HARD = 3e3; // 弯曲半径往当地身子半径的几倍上收；平时那点柔顺和最硬能硬到多少（单位是节长的四次方）
const girth = s => (15 + 7 * ease(s / 340)) * (1 - .97 * ease((s - 1400) / 600));

// 只把头和前几节当作主动关节。其余各节的参照系是上一步留下的空间曲线，
// 不是相隔固定时间的历史帧：减速、悬停、后坐时仍可传力，也不会挤短身体。
export class Serpent {
  constructor({ N = 201, seg = 10, radius = girth, peak = y => 170 - .13 * y, obstacles = [] } = {}) {
    this.N = N; this.seg = seg; this.radius = Float64Array.from({ length: N }, (_, i) => radius(max(100, i * seg))); // 颅后鼓起来的那截不算，头另有让位
    this.bulk = this.radius.map((r, i) => r + 13 * (1 - ease((i * seg - 60) / 110))); // 算弯曲用的粗细：颅后和颈根更粗，脖子要绕个大弯才转得过去
    this.peak = peak;
    this.rocks = obstacles.filter(o => o.x || o.z); this.near = [];
    this.pos = new Float32Array(3 * N); this.up = new Float32Array(3 * N);
    this.head = { pos: new V(), quat: new Quaternion(), vel: new V() };
    this.events = []; this.gazeRate = .23; // rad/s
    this.p = chain(N); this.guide = chain(N); this.fair = Array.from({ length: 11 }, () => new Float64Array(N)); this.coil = chain(N);
    this.tmp = chain(12); this.basis = new Matrix4(); this.q = new Quaternion();
    this.dir = new V(); this.look = new V(); this.goal = new V(); this.anchor = new V(); this.entry = new V();
    this.target = new V(0, 190, 850); this.lock = new V(); this.axis = new V(); this.side = new V();
    this.time = this.travel = this.surge = this.swimSpeed = 0;
    this.roll = -.19; this.pose = new V(); this.poseK = 0; // 导演指定的脸朝向，盖过动作自带的
    this.ringC = new V(); this.ringR = 430; this.ringV = 40; this.ringW = 0; this.ringS = 1; this.ringY = 400; this.droop = this.drop = 0; this.along = 0; this.tv = new V(); this.tp = new V(); // 目标的速度，陪飞用 // 盘：圆心、半径、绕行速度、方向、高度、垂头
    this.state = 'sleep'; this.age = this.home = 0; this._wrap(0);
    for (let i = 0; i < N; i++) this.p[i].copy(this.coil[i]);
    this.head.pos.copy(this.p[0]); this.dir.subVectors(this.p[0], this.p[3]).normalize();
    this.dir.y -= .22; this.dir.z += .26; this.dir.normalize();
    this._frames(0); this.go('sleep');
  }

  // 回到最初盘在山上睡着的样子。只在黑场里用：下一段分镜从同一个姿势起步，机位才对得上
  nest() {
    this.state = 'sleep'; this.time = this.age = this.home = this.travel = this.surge = this.swimSpeed = 0; this._wrap(0);
    for (let i = 0; i < this.N; i++) this.p[i].copy(this.coil[i]);
    this.head.pos.copy(this.p[0]); this.head.vel.set(0, 0, 0); this.dir.subVectors(this.p[0], this.p[3]).normalize();
    this.dir.y -= .22; this.dir.z += .26; this.dir.normalize(); this._frames(0); this.go('sleep');
  }

  go(name, arg) {
    // 挨打之前就盘着的，挨完还在原处，不用从尾巴重新缠一遍
    const wound = this.state === 'stagger' ? this.wound : coiled(this.state) && this.home < 1;
    if (name === 'stagger') this.wound = wound;
    if (!coiled(name)) this.home = 0;
    else if (!coiled(this.state) && !wound) this.home = this.N - 1;
    this.state = name; this.arg = arg; this.age = this.phase = 0; this.events.length = 0;
    this.anchor.copy(this.head.pos); this.entry.copy(this.head.vel);
    this.launch = false; this.hit = false; this.started = false;
    this.nearest = Infinity; this.detour = 0; this.apex = .5;
    this.swimSpeed = min(140, this.entry.length());
    this.orbit = Math.atan2(this.anchor.x, this.anchor.z);
    this.turn = 0; this.poseK = 0;
    if (name === 'ring') { this.ringC.copy(arg ?? this.target); this.ringC.y = 0; const dx = this.head.pos.x - this.ringC.x, dz = this.head.pos.z - this.ringC.z; const o = this.p[30]; this.ringS = dz * (this.head.pos.x - o.x) - dx * (this.head.pos.z - o.z) >= 0 ? 1 : -1; /* 顺着身子现在的绕向 */ this.ringW = min(60, this.entry.length()); }
    this.pain = name === 'stagger' ? (arg ?? 1) : 0;
    if (arg?.isVector3) this.target.copy(arg);
  }

  update(dt, t, target) {
    this.events.length = 0;
    if (target) this.target.copy(target);
    if (this.arg?.isVector3) this.target.copy(this.arg);
    if (typeof this.arg === 'function') this.target.copy(this.arg(t));
    const active = this.state === 'strike' || this.state === 'sweep';
    const steps = Math.ceil(dt * (active ? 120 : 60));
    for (let i = 0; i < steps; i++) {
      this._nearby();
      this._step(dt / steps);
    }
  }

  _emit(type, p = this.head.pos) { this.events.push({ type, p: p.clone() }); }

  // 按弧长积分，绕山角速度随锥度而变。颈根拱起，第二圈收在第一圈下方。
  _wrap(k) {
    const { coil, seg, time: t, age } = this;
    const beat = age % 8, toss = pulse((beat - 2.25) / .61) - .5 * pulse((beat - 3) / .65);
    let angle = -.13, prevR;
    for (let i = 0; i < coil.length; i++) {
      const s = i * seg, n = 1 - ease(s / 215), wave = t * .53 - s * .004;
      const arch = pulse((s - (beat - 3.6) * 290) / 235) * ramp(3.5, 4.4, beat) * ramp(7.95, 7.1, beat);
      const y = 391 + 181 * ease(s / 345) - .271 * s + 28 * sin(s * .008) + 6 * sin(wave)
        + k * (n * 27 * toss + 65 * arch + 10 * sin(2 * wave));
      const r = this.peak(y) + 36 + 56 * n + 31 * n * (1 - s / 215) + 3 * cos(wave) + 5 * sin(s * .012) + k * (19 * arch + 6 * sin(t * 1.9 - s * .006) + 18 * n * toss);
      if (i) {
        const dy = y - coil[i - 1].y, dr = r - prevR;
        angle += 2 * Math.asin(.5 * sqrt(max(0, (seg * seg - dy * dy - dr * dr) / (prevR * r))));
      }
      coil[i].set(sin(angle) * r, y, cos(angle) * r); prevR = r;
    }
  }

  _step(dt) {
    const { state, head, target, anchor, axis, side, look, goal, dir, tmp } = this;
    const [a, b] = tmp;
    const t = this.age += dt, u = this.time += dt, prev = t - dt;
    this.phase = t + 1e-8 >= duration[state] ? 1 : t / duration[state];
    if (!this.started) {
      this.started = true; this.lock.copy(target);
      axis.subVectors(target, anchor).normalize(); if (!axis.lengthSq()) axis.copy(dir);
      side.crossVectors(Y, axis).normalize(); if (!side.lengthSq()) side.set(1, 0, 0);
      this.distance = anchor.distanceTo(target);
      this.dwell = max(3, this.distance / 179);
      if (state === 'sweep') this._planSweep();
      if (state === 'present') {
        // 目标贴着山时沿亮相圆寻找空位，而不是把脸压在石头里。
        axis.y = 0; axis.normalize(); if (!axis.lengthSq()) axis.set(0, 0, 1);
        for (let i = 0; i <= 12; i++) {
          a.copy(axis).applyAxisAngle(Y, Math.ceil(i / 2) * (i % 2 ? 1 : -1) * PI / 6);
          b.copy(target).addScaledVector(a, -120); this._avoid(b, 71, this.rocks);
          if (b.sub(target).addScaledVector(a, 120).lengthSq() < .01) { axis.copy(a); break; }
        }
      }
    }
    let rate = .85, bank = 0, track = 5, speed = 210;
    goal.copy(anchor); look.copy(dir);
    const idle = sin(u * .65), breathing = sin(u * .94 + .6);
    if (coiled(state)) {
      this._wrap(state === 'nightmare' && !this.home ? ease(t) : 0);
      goal.copy(this.coil[0]); look.subVectors(goal, this.coil[3]).normalize();
      look.y -= .22; look.z += .26;
      bank = -.19 + .055 * idle;
      if (this.home) {
        // 重新睡去不能把整条龙插值穿过主峰；先入尾端的切线，再由头重新缠上去。
        const n = Math.floor(this.home), f = this.home - n;
        goal.copy(this.coil[n]).lerp(this.coil[min(n + 1, this.N - 1)], f);
        a.subVectors(goal, head.pos);
        const gap = a.length();
        if (gap < 97) this.home = max(0, this.home - dt * min(15, 1.3 + this.home) * ramp(97, 36, gap));
        if (gap > 97) {
          look.copy(a).normalize(); this._steer(look);
          goal.copy(head.pos).addScaledVector(look, gap);
        } else look.subVectors(this.coil[max(n - 5, 0)], this.coil[n + 1 < this.N ? n + 1 : n]).normalize();
        bank = -.23; track = 5.8; this.phase = 1 - this.home / (this.N - 1);
      } else if (state === 'nightmare') {
        const spasm = pulse((t % 8 - 2.24) / .53);
        look.y += .66 * spasm; look.z += .67 * spasm; bank -= .32 * spasm; rate = 1.7; track = 11;
      }
    } else if (state === 'wake') {
      // 先压低，肩胛提起后甩出；最高点比最后的视线高一截。
      const crouch = ramp(0, 1.8, t), reach = ramp(1.5, 6.9, t), rise = ramp(2.4, 6.3, t), fall = ramp(6, 9, t);
      goal.x += 38 * crouch - 243 * reach + 96 * fall;
      goal.y += -68 * crouch + (678 - anchor.y) * rise - 103 * fall;
      goal.z += -16 * crouch + 243 * reach + 41 * fall;
      look.set(-.82 + reach, -.67 + .8 * ramp(1.3, 3.9, t), .47 + .38 * reach).normalize();
      look.lerp(a.subVectors(target, head.pos).normalize(), ramp(5.1, 8.55, t));
      bank = -.3 * sin(t * .78); rate = 1.04;
    } else if (state === 'gaze') {
      const distance = target.distanceTo(head.pos), gap = distance - 684;
      a.subVectors(target, head.pos).normalize();
      b.copy(a);
      if (gap > 138) this._steer(b);
      goal.copy(head.pos).addScaledVector(b, Math.sign(gap) * max(0, abs(gap) - 63) * .35);
      goal.addScaledVector(side, (12 * cos(t * .48) + 6 * sin(t * .97)) * .35);
      goal.y += (.28 * (min(600, max(235, target.y + 185)) - head.pos.y) + 14 * idle) * .35;
      look.copy(a).addScaledVector(side, .105 * sin(1.02 * t) + .032 * sin(.47 * t)); look.y += .048 * breathing;
      rate = this.gazeRate; track = 2.7; speed = 124; bank = .12 * idle;
    } else if (state === 'ring') {
      // 绕着人盘：头走圆，脸朝里，后面的身子把人围在中间。ringV 近 0 就是停下来歇着
      const C = this.ringC; a.copy(target); a.y = 0; a.sub(C); C.addScaledVector(a, 1 - exp(-dt * .28));
      a.subVectors(head.pos, C); a.y = 0; const R = a.length() || 1; a.divideScalar(R); b.crossVectors(Y, a).multiplyScalar(this.ringS);
      this.ringW += (this.ringV - this.ringW) * (1 - exp(-dt * .8)); this.ringY += (min(395, max(235, target.y + 110)) - this.ringY) * (1 - exp(-dt * .5)); this.drop += (this.droop - this.drop) * (1 - exp(-dt * 1.1));
      const inward = max(-110, min(70, (this.ringR - R) * .45));
      goal.copy(head.pos).addScaledVector(b, this.ringW * .48).addScaledVector(a, inward * .48); goal.y += (max(-60, min(60, (this.ringY - 70 * this.drop - head.pos.y) * .5)) + 9 * idle) * .48;
      look.subVectors(target, head.pos).normalize().addScaledVector(b, .1 * sin(.7 * t) + .0035 * this.ringW); look.y += .05 * breathing - .55 * this.drop;
      rate = .5; track = 2.7; speed = 170; bank = .1 * idle - this.ringS * .0022 * this.ringW;
    } else if (state === 'escort') {
      // 陪飞：游在人侧前方，和人一个方向，快慢跟着人
      if (dt) { a.subVectors(target, this.tp).divideScalar(dt); if (a.lengthSq() < 9e4) this.tv.lerp(a, 1 - exp(-dt * 1.1)); } this.tp.copy(target);
      const v = this.tv.length(); b.copy(v > 12 ? this.tv : dir).setY(this.tv.y * .5).normalize(); side.crossVectors(Y, b).normalize().multiplyScalar(this.ringS);
      const K = this.along, mix = (x, y) => x + (y - x) * K; /* along：从远远陪着，收到伸手够得着的并排飞 */ goal.copy(target).addScaledVector(b, mix(360, 92)).addScaledVector(side, mix(215 + 45 * sin(.43 * t), 74 + 7 * sin(.43 * t))); goal.y += mix(62 + 40 * sin(.57 * t), -36 + 9 * sin(.57 * t)); goal.y = min(goal.y, 620);
      look.subVectors(goal, head.pos); const gap = look.length() || 1; look.divideScalar(gap).lerp(b, .75 * sat(1.25 - gap / 240)); look.addScaledVector(side, .16 * sin(.8 * t)); look.y += .10 * sin(1.05 * t); a.subVectors(head.pos, target); { const l = a.length() || 1; const R = mix(300, 80); if (l < R) look.addScaledVector(a, 1.7 * (1 - l / R) / l); } /* 别蹭着人 */
      this._steer(look.normalize());
      a.subVectors(goal, head.pos); this.swimSpeed += (min(255, max(mix(34, 16), v * mix(.9, 1) + mix((gap - 60) * .42 * max(-.2, a.dot(dir) / gap), a.dot(b) * .8))) - this.swimSpeed) * (1 - exp(-dt * mix(1.6, 2.4)));
      rate = mix(.95, 1.25); track = 2; bank = -.2 * sin(.8 * t);
    } else if (state === 'swim') {
      this.orbit += dt * .096;
      if (typeof this.arg === 'function' || this.arg?.isVector3) a.copy(target);
      else a.set(1110 * sin(this.orbit + .8), 154 + 279 * sin(.38 * t + .8), 1060 * cos(this.orbit + .8));
      a.sub(head.pos).normalize();
      b.crossVectors(Y, a).normalize();
      look.copy(a).addScaledVector(b, .33 * sin(.86 * t));
      if (!this.arg) look.y = (123 - head.pos.y) * .0036 - 1.17 * sin(.32 * t) + .19 * sin(.79 * t);
      else look.y += .32 * sin(.62 * t - .5);
      this._steer(look.normalize());
      this.swimSpeed += (103 + 24 * sin(.58 * t) - 11 * cos(1.26 * t) - this.swimSpeed) * (1 - exp(-dt * 1.4));
      rate = .56; bank = -.25 * sin(.86 * t);
    } else if (state === 'strike') {
      const load = ramp(0, 1.19, t);
      if (!this.launch && t >= 1.2) {
        this.launch = true; this.lock.copy(target); this.distance = anchor.distanceTo(target);
        axis.subVectors(target, anchor).normalize();
        if (!axis.lengthSq()) axis.copy(dir);
        this._planStrike(); this._emit('strikeLaunch');
      }
      if (!this.launch) this.lock.copy(target);
      const span = .85 + this.distance / 1060, fly = ramp(1.2, 1.2 + span, t), recoil = ramp(1.2 + span, 2.85 + span, t);
      goal.addScaledVector(axis, -91 * load + (this.distance + 313) * fly - 204 * recoil);
      const wind = load * ramp(.65, 0, fly);
      const along = (fly * (this.distance + 313) - 91) / max(1, this.distance);
      const bend = this.detour * ramp(-.05, this.apex, along) * ramp(1, this.apex, along);
      goal.addScaledVector(side, bend + 27 * wind + 219 * recoil); goal.y += 56 * wind + 137 * recoil;
      this.phase = sat(t / (3.13 + span));
      look.subVectors(this.lock, head.pos).normalize().lerp(axis, ramp(1, 1.65, t));
      if (this.detour) look.addScaledVector(side, Math.sign(this.detour) * (1.3 * pulse((along - .04) / .3) - .83 * pulse((along - this.apex - .21) / .33)));
      look.lerp(a.copy(side).addScaledVector(axis, -1.35).normalize(), ramp(1 + span, 2.65 + span, t));
      rate = 1.85; track = 24; speed = 1800; bank = -.23 * load + .51 * recoil;
    } else if (state === 'sweep') {
      // 头领到远侧，胸腹横过目标。不能直接把中间一节钉在目标上，会产生折返。
      const cast = ramp(.16, 3, t), pass = ramp(2.27, 4.53, t);
      goal.lerp(this.lock, cast).addScaledVector(axis, 293 * cast + 94 * pass).addScaledVector(side, -188 * ramp(0, 1.99, t) + 496 * pass);
      goal.y += 158 * sin(PI * cast) + 67 * pass;
      look.copy(axis).addScaledVector(side, -.86 * (1 - cast) + .55 * sin(PI * pass)); look.y += .18 * idle;
      rate = 1.2; track = 8; speed = 890; bank = -.48 * sin(1.34 * t);
    } else if (state === 'breathe') {
      const inhale = ramp(0, 1.37, t), blow = ramp(1.38, 2.22, t);
      goal.addScaledVector(axis, -65 * inhale + 98 * blow); goal.y += 96 * inhale - 105 * blow + 8 * breathing;
      look.subVectors(target, head.pos).normalize(); look.y += 1.34 * inhale * (1 - blow);
      rate = 1.53; bank = .14 * sin(2 * t);
      if (prev < 2.2 && t >= 2.2) this._emit('breathStart');
      if (prev < 7 - 1e-8 && t >= 7 - 1e-8) this._emit('breathEnd');
    } else if (state === 'stagger') {
      const hit = this.pain * (ramp(0, .35, t) - 1.2 * ramp(.32, 1.49, t) + .2 * ramp(1.5, 3, t));
      goal.addScaledVector(side, -65 * hit).addScaledVector(axis, -43 * hit); goal.y += 34 * hit;
      look.copy(axis).addScaledVector(side, -1.53 * hit); look.y += .5 * hit;
      bank = .6 * hit; rate = 2.85; track = 13; speed = 410;
    } else if (state === 'present') {
      goal.copy(target).addScaledVector(axis, -120); goal.y += 4 * idle;
      goal.lerp(anchor, 1 - ramp(0, this.dwell, t)); goal.y += 58 * sin(PI * sat(t / this.dwell));
      look.subVectors(target, head.pos).normalize(); look.y -= .44 * ramp(.4, this.dwell, t);
      speed = 275; rate = .76; this.phase = sat(t / this.dwell);
    } else if (state === 'ascend') {
      const lift = ramp(0, 6, t);
      look.copy(sun); look.y += 1.35 * (1 - ramp(4, 13, t)) + .32 * sin(.47 * t);
      look.addScaledVector(side, .34 * sin(.53 * t));
      this.swimSpeed = (128 + 17 * sin(.68 * t)) * lift; rate = .54; bank = -.16 * sin(t * .53);
    }
    // 旋转走最短球面弧；在目标横穿视野时也限制视线追赶速度。
    look.normalize(); if (this.poseK > 0) look.lerp(this.pose, this.poseK).normalize();
    const theta = dir.angleTo(look);
    this.turn += (rate - this.turn) * (1 - exp(-dt * track * 1.45));
    if (theta > 1e-7) {
      a.crossVectors(dir, look); if (a.lengthSq() < 1e-10) a.copy(Y);
      dir.applyAxisAngle(a.normalize(), min(theta * (1 - exp(-dt * track)), this.turn * dt));
    }
    this.roll += (bank - this.roll) * (1 - exp(-dt * 3.5));
    if (state === 'swim' || state === 'ascend' || state === 'escort') {
      goal.copy(head.pos).addScaledVector(dir, dt * this.swimSpeed);
    } else {
      a.subVectors(goal, head.pos).multiplyScalar(1 - exp(-dt * track)).clampLength(0, speed * dt);
      if (t < .67) a.lerp(b.copy(this.entry).multiplyScalar(dt), (1 - ease(t / .67)) * exp(-track * t));
      goal.copy(head.pos).add(a);
    }
    this._avoid(goal, this.home ? 53 : 66);
    head.vel.subVectors(goal, head.pos).multiplyScalar(1 / dt); head.pos.copy(goal);
    if (state === 'strike' && !this.hit && this.launch && head.vel.dot(axis) > 0 && a.subVectors(head.pos, this.lock).dot(axis) >= 0) {
      this.hit = true;
      b.copy(head.pos).addScaledVector(head.vel, -min(dt, a.dot(axis) / head.vel.dot(axis)));
      this._emit('strikeHit', b);
    }
    this._body(dt);
    this._frames(dt);
  }

  // 先试直扫，遇山柱才偏转。肩背、头部经过的是一片扇区，不只是一条射线。
  _planSweep() {
    const { axis, side, lock, tmp } = this, [point, forward, right] = tmp;
    axis.y = 0; axis.normalize();
    if (!axis.lengthSq()) axis.crossVectors(side, Y);
    let score = -Infinity, angle = 0, sign = 1;
    for (let k = 0; k < 5 && score < 103; k++) {
      const yaw = Math.ceil(k / 2) * (k % 2 ? 1 : -1) * .34;
      forward.copy(axis).applyAxisAngle(Y, yaw);
      for (let s = 1; s >= -1; s -= 2) {
        right.crossVectors(Y, forward).multiplyScalar(s);
        let room = Infinity;
        for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) {
          point.copy(lock).addScaledVector(forward, 94 * i).addScaledVector(right, j * 98 - 188);
          const { x, y, z } = point;
          room = min(room, max(y - 760, sqrt(x * x + z * z) - this.peak(y)));
          for (const o of this.rocks) {
            const dx = x - o.x, dz = z - o.z;
            room = min(room, max(y - o.top, sqrt(dx * dx + dz * dz) - o.r));
          }
        }
        const safety = min(143, room) - abs(yaw) * 69;
        if (safety > score) { score = safety; angle = yaw; sign = s; }
      }
    }
    axis.applyAxisAngle(Y, angle);
    side.crossVectors(Y, axis).multiplyScalar(sign);
  }

  _planStrike() {
    const { axis, anchor, side, distance } = this;
    const len = sqrt(axis.x * axis.x + axis.z * axis.z);
    if (len < .01) return;
    side.crossVectors(Y, axis).normalize();
    for (let i = -1; i < this.rocks.length; i++) {
      const rock = this.rocks[i], x = (rock?.x ?? 0) - anchor.x, z = (rock?.z ?? 0) - anchor.z;
      const along = (x * axis.x + z * axis.z) / (len * len);
      if (along < 0 || along >= distance) continue;
      const y = anchor.y + axis.y * along;
      if (y > (rock?.top ?? 760) + 91) continue;
      const across = side.x * x + side.z * z;
      const depth = (rock?.r ?? this.peak(y)) + 105 - abs(across);
      if (depth > abs(this.detour)) {
        this.apex = min(.8, max(.16, along / distance));
        this.detour = (across < 0 ? 1 : -1) * depth;
      }
    }
  }

  // 预看前方一个转弯的长度，留够肩部盘旋的空间，避免贴着岩面原地打滑。
  _steer(look) {
    const p = this.head.pos;
    const len = sqrt(look.x * look.x + look.z * look.z);
    if (len < .01) return;
    const x = look.x / len, z = look.z / len;
    let shift = 0, closest = 390;
    for (let i = -1; i < this.rocks.length; i++) {
      const o = this.rocks[i], dx = (o?.x ?? 0) - p.x, dz = (o?.z ?? 0) - p.z;
      const advance = dx * x + dz * z;
      if (advance < 0 || advance > closest || p.y + look.y * advance / len > (o?.top ?? 760) + 84) continue;
      const lateral = dx * z - dz * x, clearance = (o?.r ?? this.peak(p.y)) + 112;
      if (abs(lateral) >= clearance) continue;
      closest = advance;
      shift = (lateral >= 0 ? -1 : 1) * ramp(390, 95, advance) * min(2, (clearance - abs(lateral)) * .016);
    }
    look.x += shift * z; look.z -= shift * x;
  }

  // 每十六节做一次宽相，端点距最近采样至多 80 米，另留一步运动和碰撞体的余量。
  _nearby() {
    const { p, near, rocks, seg } = this;
    near.length = 0;
    for (const o of rocks) {
      const maxDist = o.r + 185 + 8 * seg;
      for (let i = 0; i < p.length; i += 16) {
        const v = p[i];
        if (v.y < o.top + maxDist && abs(o.x - v.x) < maxDist && abs(o.z - v.z) < maxDist) {
          near.push(o); break;
        }
      }
    }
  }

  _avoid(v, r, rocks = this.near) {
    if (v.y < 760 + r) this._push(v, 0, 0, this.peak(min(760, max(-100, v.y))), 760, r);
    for (const o of rocks) {
      if (v.y < o.top + r && abs(v.x - o.x) < o.r + r && abs(v.z - o.z) < o.r + r) this._push(v, o.x, o.z, o.r, o.top, r);
    }
  }

  _push(v, x, z, width, top, r) {
    const dx = v.x - x, dz = v.z - z, rr = dx * dx + dz * dz;
    if (rr >= (width + r) ** 2) return;
    const len = sqrt(rr), depth = width + r - len;
    if (top + r - v.y < depth) v.y = top + r;
    else if (len > 0) { v.x += dx * depth / len; v.z += dz * depth / len; }
    else v.x += depth;
  }

  _body(dt) {
    const { N, seg, head, state, p, guide: g, dir, side, age: t, time, tmp, radius } = this;
    const [a, b, c] = tmp;
    const asleep = coiled(state) && !this.home, free = state === 'swim' || state === 'ascend' || state === 'escort';
    const offset = Math.floor(this.home);
    const forward = head.vel.dot(dir), adv = max(0, forward) * dt;
    this.travel += adv;
    this.surge += ((free ? 1 : asleep ? 0 : .61) - this.surge) * dt * 1.7;
    const wave = time * .58 + this.travel * .004;
    const tense = state === 'strike' ? ramp(0, .92, t) * ramp(1.68, 1.21, t) : 0;
    const speed = head.vel.length();
    g[0].copy(head.pos);
    for (let i = 1; i < N; i++) {
      const s = i * seg, f = i / (N - 1), v = g[i].copy(p[i]);
      if (asleep || this.home && i + offset < N - 1) {
        a.copy(this.coil[i + offset]);
        if (this.home) a.lerp(this.coil[i + offset + 1], this.home - offset);
        a.sub(v).clampLength(0, state === 'sleep' ? 65 : 42);
        v.addScaledVector(a, 1 - exp(-dt * (state === 'sleep' ? 3 : 9)));
      } else {
        // 躯干自发的行波随游速加快、向尾端放大。力只施在切线的法平面。
        a.subVectors(p[i - 1], p[min(N - 1, i + 1)]).normalize();
        b.crossVectors(Y, a).normalize(); c.crossVectors(a, b);
        const amp = this.surge * (19 + 37 * f * f) * ease(s / 240) * (state === 'ring' ? .3 + .7 * min(1, this.ringW / 60) : 1);
        let lateral = amp * cos(wave - s * .0077 + .5 * sin(s * .004));
        let vertical = amp * .72 * cos(wave * .84 - s * .0088);
        if (state === 'wake') {
          vertical += 63 * pulse((s - 422 + 130 * t) / 170) + 33 * pulse((s - 158 - 145 * (t - 3.1)) / 241);
          lateral += 52 * pulse((s - 112 - 144 * (t - 2.7)) / 209) - 39 * pulse((s - 129 - 103 * (t - 5)) / 206);
        }
        if (state === 'stagger') {
          const q = (s - 593 * t) / 217;
          lateral += 152 * this.pain * (pulse(q) - pulse(q + 1)); vertical += 77 * this.pain * pulse(q - .36);
        }
        v.addScaledVector(b, lateral * dt).addScaledVector(c, vertical * dt);
        if (state === 'gaze') {
          const heave = ease(s / 823) * ease(t / 2);
          const sea = 61 + 162 * cos(wave - .0067 * s);
          v.y += heave * dt * max(-86, min(86, (sea - v.y) * .47));
        }
        if (state === 'ring') {
          const k = ease((s - 60) / 420) * ease(t / 3), dx = v.x - this.ringC.x, dz = v.z - this.ringC.z, h = sqrt(dx * dx + dz * dz) || 1, e = max(-70, min(70, (this.ringR - h) * .5)) * k * dt / h;
          v.x += dx * e; v.z += dz * e; v.y += k * dt * max(-80, min(80, (this.ringY - 30 + 75 * cos(time * .3 - .0074 * s) - v.y) * .5));
        }
        if (tense && s < 470) {
          a.copy(head.pos).addScaledVector(dir, -s * .76).addScaledVector(side, 79 * sin(s * .02) * ease(s / 85));
          a.sub(v).clampLength(0, 112);
          v.addScaledVector(a, tense * dt * 3.9 * ramp(470, 252, s));
        }
        if (state === 'sweep' && s < 795) {
          const swing = ramp(2.27, 4.53, t), weight = ramp(1.36, 2.73, t) * ramp(4.85, 4, t) * ramp(795, 317, s);
          a.copy(head.pos).addScaledVector(this.axis, -s).addScaledVector(side, -68 * sin(PI * swing) * ease(s / 320));
          a.y -= 67 * swing * ease(s / 305);
          a.sub(v).clampLength(0, 106);
          v.addScaledVector(a, weight * dt * 4.13);
          v.addScaledVector(side, dt * weight * head.vel.dot(side) * .69 * ease(s / 268));
        }
      }
      if (!asleep && s < (this.home ? 75 : 270)) {
        const reach = 1 - ease(s / 270);
        v.addScaledVector(head.vel, dt * reach * (1 - sat(forward / 98)));
        a.copy(head.pos).addScaledVector(dir, -s);
        v.lerp(a, (1 - exp(-dt * (4.6 + speed * .016))) * reach * reach * (1 - .76 * tense));
      }
    }
    // 高速翻身时弯曲约束可能重新压入石壁。只对接触帧再松弛，避免反复磨平正常曲线。
    let hit = true;
    for (let pass = 0; pass < 3 && hit; pass++) {
      let contact = false;
      for (let i = 1; i < N; i++) {
        if (pass) g[i].copy(p[i]);
        a.copy(g[i]); this._avoid(g[i], radius[i] + (pass ? 4 : 7));
        if (!pass) {
          for (const o of this.near) {
            const v = g[i], dx = v.x - o.x, dz = v.z - o.z, zone = o.r + radius[i] + 66;
            if (v.y > o.top + 78 || dx * dx + dz * dz > zone * zone) continue;
            const dist = sqrt(dx * dx + dz * dz), dy = o.top + 78 - v.y;
            const push = dt * 109 * ease(min(dy, zone - dist) / 63);
            if (dy < zone - dist) v.y += push;
            else if (dist) { v.x += push * dx / dist; v.z += push * dz / dist; }
          }
        }
        const d = a.distanceTo(g[i]); this.fair[1][i] = 1 + 6 * min(1, d); if (d > .5) contact = true; // 挨着石头的节，抹弯时别拖回石头里
      }
      contact = this._separate(pass) || contact;
      if (!pass) hit = contact; // 碰没碰上只看头一遍，后面遍数固定，免得一帧多一帧少，身子发颤
      this._measure(pass, (speed + 345) * dt);
    }
    if (state === 'sweep' && !this.hit && t > 3) {
      let best = 15;
      for (let i = 16; i < 63; i++) if (p[i].distanceToSquared(this.lock) < p[best].distanceToSquared(this.lock)) best = i;
      const gap = p[best].distanceToSquared(this.lock);
      if (gap < radius[best] ** 2 || gap > this.nearest && t > 3.8) {
        this.hit = true; this._emit('sweepHit', p[best]);
      }
      this.nearest = gap;
    }
  }

  _separate(pass) {
    const { N, guide: g, seg, radius } = this, a = this.tmp[0];
    let contact = false;
    // 沿弧长跳过不可能相交的区间。远端让位，头和前三节不受推挤。
    for (let i = 0; i < N - 6; i++) {
      for (let j = i + 6; j < N;) {
        const length = a.subVectors(g[j], g[i]).length();
        const head = i < 4 && j > 10;
        const gap = radius[i] + radius[j] + (head ? 36 - 7 * i : pass ? 5 : 10);
        if (length < gap && length > 0) {
          if (length < gap - 1) contact = true;
          a.multiplyScalar(min(gap - length, 4) / length);
          g[j].addScaledVector(a, i < 6 ? 1 : .55); if (i >= 6) g[i].addScaledVector(a, -.45);
        }
        j += max(1, Math.floor((length - gap) / (seg * 1.5)));
      }
    }
    return contact;
  }

  // 切镜时把整条身子绕着 c 盘成一圈：头在 h，脸朝里
  wrap(c, R, h, s = 1) {
    const { head, dir, p, seg, N } = this, R0 = Math.hypot(h.x - c.x, h.z - c.z); let w = Math.atan2(h.x - c.x, h.z - c.z);
    head.pos.copy(h); head.vel.set(0, 0, 0); dir.copy(c).sub(h).normalize(); this.home = 0;
    for (let i = 0; i < N; i++) { const l = i * seg, r = R0 + (R - R0) * ease(l / 500); p[i].set(c.x + sin(w) * r, h.y + (75 * cos(this.time * .3 - .0074 * l) - 30) * ease(l / 260), c.z + cos(w) * r); w -= s * seg * .97 / r; }
    this.ringY = h.y; this._frames(0);
  }

  // 白场里直接把整条身子摆直：头在 pos，朝 d
  lay(pos, d, k = 1) { const { head, dir, p, seg, N } = this, s = new V().crossVectors(Y, d).normalize(); dir.copy(d).normalize(); head.pos.copy(pos); head.vel.copy(dir).multiplyScalar(70); this.home = 0; for (let i = 0; i < N; i++) p[i].copy(pos).addScaledVector(dir, -i * seg * .97).addScaledVector(s, k * 34 * sin(i * .045) * ease(i / 30)).y += k * 26 * sin(i * .031) * ease(i / 30); this._frames(0); }

  // 抹死弯：在 g 附近找一条最顺的线（离 g 近 + 弯得匀，一组五对角方程，一遍解完）。哪里弯得比身子粗细还急，哪里就加硬再解，
  // 弯便摊到前后几十米里去。头钉死，出颈那一节借脸前方的一点，脖子总是顺着脸的反方向长出来。
  _unkink(pass) {
    const { N, seg, guide: g, dir, bulk, fair } = this, [k, w, A, B, C, l, m, S, X, Y_, Z] = fair, hx = g[0].x + dir.x * seg, hy = g[0].y + dir.y * seg, hz = g[0].z + dir.z * seg;
    k.fill(pass ? .3 : SOFT); k[N - 1] = 0; w[0] = 1e6;
    for (let it = 0; ; it++) {
      for (let i = 0; i < N; i++) { // 二阶差分平方的正规方程：A 主对角，B、C 上面两条
        const b = k[i], c = i < N - 1 ? k[i + 1] : 0;
        A[i] = w[i] + (i ? k[i - 1] : 0) + 4 * b + c; B[i] = -2 * (b + c); C[i] = c;
      }
      for (let i = 0; i < N; i++) { const v = g[i], u = w[i]; X[i] = u * v.x; Y_[i] = u * v.y; Z[i] = u * v.z; }
      { const h = k[0]; X[0] += 2 * h * hx; Y_[0] += 2 * h * hy; Z[0] += 2 * h * hz; X[1] -= h * hx; Y_[1] -= h * hy; Z[1] -= h * hz; }
      for (let i = 0; i < N; i++) {
        const u = i ? l[i - 1] : 0, v = i > 1 ? m[i - 2] : 0, y = i ? i - 1 : 0, z = i > 1 ? i - 2 : 0;
        A[i] -= u * u * A[y] + v * v * A[z]; l[i] = (B[i] - u * m[y] * A[y]) / A[i]; m[i] = C[i] / A[i];
        X[i] -= u * X[y] + v * X[z]; Y_[i] -= u * Y_[y] + v * Y_[z]; Z[i] -= u * Z[y] + v * Z[z];
      }
      for (let i = N - 1; i >= 0; i--) {
        const u = i < N - 1 ? l[i] : 0, v = i < N - 2 ? m[i] : 0, y = min(i + 1, N - 1), z = min(i + 2, N - 1), a = 1 / A[i];
        X[i] = X[i] * a - u * X[y] - v * X[z]; Y_[i] = Y_[i] * a - u * Y_[y] - v * Y_[z]; Z[i] = Z[i] * a - u * Z[y] - v * Z[z];
      }
      if (it === 3) break;
      let bad = false;
      for (let i = 0; i < N - 1; i++) {
        const ax = i ? X[i - 1] : hx, ay = i ? Y_[i - 1] : hy, az = i ? Z[i - 1] : hz, cx = X[i + 1], cy = Y_[i + 1], cz = Z[i + 1];
        const c = (ax - 2 * X[i] + cx) ** 2 + (ay - 2 * Y_[i] + cy) ** 2 + (az - 2 * Z[i] + cz) ** 2, h = (cx - ax) ** 2 + (cy - ay) ** 2 + (cz - az) ** 2;
        const x = sqrt(c) / max(h / 4, .6 * seg * seg) * bulk[i] * BEND - .75; S[i] = x > 0 ? 3.2 * Math.log(1 + 2 * x * x) : 0; if (x > .05) bad = true;
      }
      if (!bad) break;
      for (let r = 0; r < 3; r++) for (let i = 0, a = S[0]; i < N; i++) { const b = S[i]; S[i] = (a + b + S[min(N - 1, i + 1)]) / 3; a = b; }
      for (let i = 0; i < N - 1; i++) k[i] = min(k[i] * exp(S[i]), HARD);
    }
    for (let i = 1; i < N; i++) g[i].set(X[i], Y_[i], Z[i]);
  }

  _measure(pass, stride) {
    const { N, seg, p, pos, guide: g, dir, bulk } = this;
    const [a, b, c, d, sample, old] = this.tmp;
    // 在空间曲线上重新量尺。弧长游标只前进：大弯时不能倒回上一节追自己的尾巴。
    this._unkink(pass);
    let j = 1, distance = 0;
    p[0].copy(g[0]); sample.copy(p[0]); a.copy(dir).negate();
    for (let i = 1; i < N; i++) {
      const last = p[i - 1];
      distance += seg;
      let l = b.subVectors(g[j], g[j - 1]).length();
      while (distance > l && j < N - 1) {
        distance -= l; j++; l = b.subVectors(g[j], g[j - 1]).length();
      }
      if (l > 1e-6) b.multiplyScalar(1 / l); else b.copy(a);
      c.copy(g[j - 1]).addScaledVector(b, distance);
      b.subVectors(c, sample).normalize(); sample.copy(c);
      distance -= max(-.37 * seg, min(.37 * seg, (d.subVectors(c, last).dot(b) - seg) * .67)); // 切向误差由后续节点的采样位置吸收
      // 被两段身体挤住时，不能一帧弹到接触面的另一头。
      // 本节的运动球与上一节为球心的定长球相交，沿交圆截取最接近的方向。
      old.fromArray(pos, i * 3).sub(last);
      const sq = old.lengthSq(), boundary = (sq + seg * seg - stride * stride) / (2 * seg);
      if (sq > .0001 && b.dot(old) < boundary) {
        const len = sqrt(sq), cap = min(1, boundary / len);
        old.multiplyScalar(1 / len);
        b.addScaledVector(old, -b.dot(old)).normalize().multiplyScalar(sqrt(1 - cap * cap)).addScaledVector(old, cap);
      }
      const dot = b.dot(a);
      const turn = i === 1 ? .2 : seg / max(46, 2.3 * bulk[i]), cap = 1 - .5 * turn * turn;
      if (dot < cap) b.addScaledVector(a, -dot).normalize().multiplyScalar(sqrt(1 - cap * cap)).addScaledVector(a, cap);
      p[i].copy(last).addScaledVector(b, seg); a.copy(b);
    }
  }

  _frames(dt) {
    const { p, dir, N, tmp, head, pos, up } = this;
    const [x, y, z, old, ref] = tmp;
    ref.copy(Y).addScaledVector(dir, -dir.y).normalize().applyAxisAngle(dir, this.roll);
    if (dt) {
      // 平行搬运旧头架再回正。越过天顶时地平线不可靠，不能瞬翻 180 度。
      y.set(0, 1, 0).applyQuaternion(head.quat); y.addScaledVector(dir, -y.dot(dir)).normalize();
      const roll = Math.atan2(x.crossVectors(y, ref).dot(dir), y.dot(ref));
      y.applyAxisAngle(dir, max(-1.4, min(1.4, roll * 8)) * dt * ramp(1, .91, abs(dir.y)));
    } else y.copy(ref);
    x.crossVectors(y, dir); this.q.setFromRotationMatrix(this.basis.makeBasis(x, y, dir));
    if (this.q.dot(head.quat) < 0) this.q.set(-this.q.x, -this.q.y, -this.q.z, -this.q.w);
    head.quat.copy(this.q);
    for (let i = 0; i < N; i++) {
      p[i].toArray(pos, 3 * i);
      z.subVectors(p[max(0, i - 1)], p[min(N - 1, i + 1)]).normalize();
      y.addScaledVector(z, -y.dot(z)).normalize();
      if (dt && i > 0) {
        old.fromArray(up, i * 3); old.addScaledVector(z, -old.dot(z)).normalize();
        ref.copy(Y).addScaledVector(z, -z.y);
        x.crossVectors(y, old.lerp(ref, dt * .68));
        const twist = max(-.054, min(.054, x.dot(z) * .72));
        y.addScaledVector(x.crossVectors(z, y), twist).normalize();
      }
      y.toArray(up, i * 3);
    }
  }
}
