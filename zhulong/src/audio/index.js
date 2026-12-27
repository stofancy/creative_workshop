// 所有循环的前后各留 250 ms 编码保护区。时钟只看音频设备，不随游戏慢动作漂移。
const cues = {
  title: [3.75, 'title'], flight: [2.4, 'flight', 'flight1'],
  body: [3, 'body', 'body1', 'body2', 'body3', 'body4', 'body5', 'body6', 'body7', 'body8'],
  gaze: [2.5, 'gaze'], boss: [1.6, 'winter', 'summer'], dawn: [3.75, 'dawn'], silence: [0]
}
const reach = { bell: 1500, thunder: 960, roar: 800, growl: 540, pain: 620, breath: 440, break: 310, slash: 450,
  cold: 360, fire: 230, draw: 185, lantern: 140, hit: 155, loosen: 210, pounce: 220 }
// 前景提示不和成片的雷火、连击争同一个压缩器。来袭的调用电平只有半幅。
const cue = { pounce: 1.95, wheel: 1.08, boost: 1.18, shatter: 1, break: 1, bell: 1 }
const duck = { bell: .32, roar: .53, pain: .68, break: .54, slash: .47, thunder: .74, fall: .6 }
const interval = { hit: .058, sword: .087, bolt: .065, shatter: .11, fire: .13, slay: .091, lantern: .095,
  pain: .53, roar: 1.5, growl: .9, bell: 2, draw: .24, click: .025, pounce: .18, wheel: .16 }
const clamp = x => Math.max(0, Math.min(1, x))
const asset = name => `assets/audio-${name}`

// Firefox 还没有 cancelAndHoldAtTime。先取当前值，再取消排好的渐变。
function hold(param, time) {
  if (param.cancelAndHoldAtTime) return param.cancelAndHoldAtTime(time)
  const value = param.value
  param.cancelScheduledValues(time)
  param.setValueAtTime(value, time)
}

function gain(ctx, out, value = 1) {
  const node = ctx.createGain()
  node.gain.value = value
  node.connect(out)
  return node
}

function lowpass(ctx, out) {
  const eq = ctx.createBiquadFilter()
  eq.type = 'lowpass'
  eq.frequency.value = Math.min(ctx.sampleRate / 2, 20000)
  eq.Q.value = -3
  eq.connect(out)
  return eq
}

function output(ctx, audioMonitor) {
  // 清掉龙吟、钟和雷叠在一起的次声，给编钟和弦乐让出低中频。限幅后留重采样余量。
  const clip = ctx.createWaveShaper()
  clip.curve = Float32Array.from({ length: 8193 }, (_, i) => {
    const x = i / 1024 - 4, a = Math.abs(x)
    return a < .62 ? x : Math.sign(x) * (.62 + .19 * Math.tanh((a - .62) / .19))
  })
  clip.oversample = '2x'
  clip.connect(ctx.destination)
  audioMonitor?.(ctx, clip)
  const sub = ctx.createBiquadFilter(), weight = ctx.createBiquadFilter()
  sub.type = 'highpass'
  sub.frequency.value = 32
  sub.Q.value = -3
  weight.type = 'lowshelf'
  weight.frequency.value = 195
  weight.gain.value = -1.7
  sub.connect(weight).connect(clip)
  return gain(ctx, sub, .25)
}

// Opus 对同一段前卷和尾音会有微小编码差。用前卷的最后 20 ms 替换渐出端，
// 首尾相邻样本来自同一条解码时间线，循环长度和小节落点都不变。
function seal(buffer, start, length) {
  const sr = buffer.sampleRate, n = Math.round(sr * .02)
  const to = Math.round((start + length) * sr) - n, from = Math.round(start * sr) - n
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const x = buffer.getChannelData(c)
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1)
      x[to + i] += (x[from + i] - x[to + i]) * u*u*(3 - 2*u)
    }
  }
}

function track(ctx, buffer, start, length, speed = 1) {
  const node = ctx.createBufferSource()
  node.buffer = buffer
  node.playbackRate.value = speed
  node.loop = true
  node.loopStart = start
  node.loopEnd = start + length
  return node
}

function arrange(name, i, layer) {
  if (name === 'flight') return (i ? layer : 1) * (1 - .12 * layer)
  if (name === 'body') return (i ? clamp(layer * 8 - i + 1) : 1) * (1 - .19 * layer)
  if (name === 'boss') return Math.sin((i ? layer : 1 - layer) * Math.PI / 2)
  return 1
}

function conductor(ctx, bus, decode, title) {
  let request, current
  const groups = new Set()
  function setLayer(g, layer, fade) {
    if (layer === g.layer) return
    const now = ctx.currentTime
    const at = g.name === 'body' ? boundary(g, now) : Math.max(now, g.start)
    g.parts.forEach(({ level }, i) => {
      const value = arrange(g.name, i, layer)
      if (arrange(g.name, i, g.layer) === value) return
      hold(level, now)
      if (g.name === 'boss') {
        // 冬夏实测相关系数约 .01。沿四分之一圆换季，避免中间掉 3 dB；可随时反向。
        const from = Math.asin(clamp(level.value)), to = Math.asin(value)
        level.setValueAtTime(level.value, at)
        for (let j = 1; j <= 8; j++) level.linearRampToValueAtTime(Math.sin(from + (to - from) * j / 8), at + Math.max(.018, fade) * j / 8)
      } else level.setTargetAtTime(value, at, .16)
    })
    g.layer = layer
  }
  function boundary(g, now) {
    return g.start + Math.max(0, Math.ceil((now - g.start) / g.bar)) * g.bar
  }
  function retire(g, at, fade) {
    if (g.stop <= at) return
    const end = at + fade
    const param = g.master.gain
    hold(param, at)
    param.linearRampToValueAtTime(0, end)
    g.stop = end
    for (const { node } of g.parts) node.stop(end + .005)
  }
  function enter(r, buffers) {
    if (request !== r) return
    const { name, layer } = r
    const now = ctx.currentTime + .012
    const start = current && buffers.length ? boundary(current, now) : now
    const fade = Math.max(.018, r.fade)
    for (const g of groups) retire(g, start, fade)
    if (!buffers.length) {
      current = null
      return
    }
    const master = gain(ctx, bus, 0)
    master.gain.setValueAtTime(0, start)
    master.gain.linearRampToValueAtTime(1, start + fade)
    const parts = buffers.map((buffer, i) => {
      const part = gain(ctx, master, arrange(name, i, layer))
      const node = track(ctx, buffer, .25, buffer.duration - .5)
      node.connect(part)
      return { node, level: part.gain }
    })
    const g = { name, start, layer, master, parts, bar: cues[name][0], stop: Infinity }
    current = g
    groups.add(g)
    parts[0].node.onended = () => {
      groups.delete(g)
      master.disconnect()
    }
    for (const { node } of parts) node.start(start, .25)
  }
  return (name, fade, layer) => {
    if (request?.name === name) {
      request.layer = layer
      if (current?.name === name) setLayer(current, layer, fade)
      return
    }
    const r = request = { name, fade, layer }
    if (!name || name === 'silence') return enter(r, [])
    if (name === 'title') return enter(r, [title])
    // 只解码将要播放的段落；退场分轨由 onended 释放。
    return Promise.all(cues[name].slice(1).map(decode)).then(buffers => enter(r, buffers))
  }
}

export async function create({ audioMonitor } = {}) {
  const decoder = new OfflineAudioContext(2, 1, 32000)
  const decode = async name => {
    const response = await fetch(asset(name + '.ogg'))
    const buffer = await decoder.decodeAudioData(await response.arrayBuffer())
    if (name !== 'fx') seal(buffer, .25, buffer.duration - .5)
    return buffer
  }
  const [bank, clips, title] = await Promise.all([
    decode('fx'), fetch(asset('fx.json')).then(r => r.json()), decode('title')
  ])
  for (const key in clips) {
    const [start, length, looped] = clips[key][0]
    if (looped) seal(bank, start, length)
  }
  const ctx = new AudioContext({ latencyHint: 'interactive' })
  const master = output(ctx, audioMonitor)
  const scene = lowpass(ctx, master), score = gain(ctx, scene), background = gain(ctx, scene), fx = gain(ctx, background)
  const conduct = conductor(ctx, score, decode, title)
  const voices = new Set(), beds = {}, last = {}, override = {}
  const listener = { x: 0, y: 0, z: 0, rx: 1, ry: 0, rz: 0 }
  let silent = false, running = false, selection, nextSpace = 0
  let air = 0, rush = 0, force = 0, attack = false, wheel = false, gather = false

  function begin() {
    if (running) return
    running = true
    if (selection) conduct(selection.name, selection.fade, selection.layer)
    if (!silent) for (const key in override) bed(key, override[key])
    refresh()
  }

  // 手柄/跳章不算浏览器的激活手势。被策略拦住时只记当前配乐，不排队积攒音效。
  const live = 'baseLatency' in ctx
  function unlock() {
    if (live && document.hidden) return Promise.resolve()
    const resumed = ctx.resume()
    if (!live || ctx.state === 'running' || navigator.userActivation?.isActive) begin()
    return resumed.then(begin)
  }
  if (live) {
    const activate = () => { if (ctx.state !== 'running') unlock() }
    document.addEventListener('pointerdown', activate, true)
    document.addEventListener('keydown', activate, true)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) ctx.suspend()
      else if (running || navigator.userActivation?.hasBeenActive) unlock()
    })
    ctx.addEventListener('statechange', () => { if (ctx.state === 'running') begin() })
    if (ctx.state === 'running') begin()
  }

  function place(v, time) {
    const dx = v.x - listener.x, dy = v.y - listener.y, dz = v.z - listener.z
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
    const pan = (v.name === 'bell' ? .45 : .89) * (dx * listener.rx + dy * listener.ry + dz * listener.rz) / Math.max(4, dist)
    const loss = 1 / Math.sqrt(1 + (dist / v.reach) ** 2)
    const k = v.k * loss
    if (time === undefined) {
      v.level.value = k
      v.pan.value = pan
      v.cutoff.value = 1400 + 16500 * loss
    } else {
      v.level.setTargetAtTime(k, time, .044)
      v.pan.setTargetAtTime(pan, time, .044)
      v.cutoff.setTargetAtTime(1400 + 16500 * loss, time, .08)
    }
  }

  function stop(v, now, fade) {
    voices.delete(v)
    hold(v.level, now)
    v.level.linearRampToValueAtTime(0, now + fade)
    v.node.stop(now + fade)
  }

  // 按听者位置、音高和预分析的 K 加权能量为瞬态留空间，不用逐帧读取 PCM。
  let fxTarget = 1, scoreTarget = 1, bedTarget = 1
  function balance(now) {
    let energy = 0, focus = 1, space = 1
    for (const v of voices) {
      const cursor = Math.max(0, Math.floor(((now - v.at) * v.speed - .1) * 10))
      const power = (v.envelope[cursor] ?? 0) * v.level.value ** 2
      if (cue[v.name]) {
        const front = clamp(Math.sqrt(power / 9))
        space = Math.min(space, 1 - .48 * front)
        focus = Math.min(focus, 1 - .28 * front)
      } else energy += power
      if (duck[v.name]) focus = Math.min(focus, 1 - (1 - duck[v.name]) * clamp(Math.sqrt(power / 18)))
    }
    if (Math.abs(bedTarget - space) > .005) {
      background.gain.setTargetAtTime(space, now, space < bedTarget ? .013 : .24)
      bedTarget = space
    }
    const next = 1 / Math.sqrt(1 + Math.max(0, energy - 32) / 38)
    if (Math.abs(fxTarget - next) > .005) {
      fx.gain.setTargetAtTime(next, now, next < fxTarget ? .009 : .27)
      fxTarget = next
    }
    if (Math.abs(scoreTarget - focus) > .005) {
      score.gain.setTargetAtTime(focus, now, focus < scoreTarget ? .046 : .71)
      scoreTarget = focus
    }
  }

  function play(name, { p, k = 1, rate = 1 } = {}) {
    if (!running || k <= 0 || live && document.hidden) return
    if (name === 'bell') k = Math.min(k * 1.32, 1.07)
    else if (name === 'fire' || name === 'thunder') k *= .78
    else if (cue[name]) k *= cue[name]
    const now = ctx.currentTime, prev = last[name]
    if (prev && now - prev.at < (interval[name] ?? .072)) return
    const choices = clips[name]
    if (!choices) return
    let copies = 0, oldest, quietest
    for (const voice of voices) {
      if (voice.name === name) { copies++; oldest ??= voice }
      if (!duck[voice.name] && !cue[voice.name] && (!quietest || voice.level.value < quietest.level.value)) quietest = voice
    }
    if (copies >= (duck[name] || cue[name] ? 2 : 4)) stop(oldest, now, .038)
    else if (voices.size >= 26) {
      if (!quietest) return
      stop(quietest, now, .034)
    }
    const i = prev ? (prev.i + 1 + Math.floor(Math.random() * (choices.length - 1))) % choices.length
      : Math.floor(Math.random() * choices.length)
    last[name] = { i, at: now }
    const [offset, duration, , envelope] = choices[i]
    const node = ctx.createBufferSource()
    node.buffer = bank
    // 大钟的拍频与主题同调，只允许千分级铸件差异。
    node.playbackRate.value = rate * (1 + (Math.random() - .5) * (name === 'bell' ? .002 : name === 'lantern' ? .018 : .118))
    const level = gain(ctx, name === 'bell' ? master : cue[name] ? scene : fx, k)
    const voice = { name, node, level: level.gain, k, at: now, speed: node.playbackRate.value, envelope }
    if (p) {
      const pan = ctx.createStereoPanner()
      const eq = lowpass(ctx, pan)
      pan.connect(level)
      node.connect(eq)
      Object.assign(voice, { x: p.x, y: p.y, z: p.z, reach: reach[name] ?? 95, pan: pan.pan, cutoff: eq.frequency })
      place(voice)
    } else node.connect(level)
    voices.add(voice)
    balance(now)
    node.onended = () => { voices.delete(voice); level.disconnect(); balance(ctx.currentTime) }
    // 连击在片头保护静音里错开几毫秒，不切掉剑尖的起音。
    const lead = prev && now - prev.at < .4 && !cue[name] ? Math.min(offset, Math.random() * .008) : 0
    node.start(now, offset - lead, duration + lead)
  }

  function bed(name, target, speed = 1) {
    let b = beds[name]
    if (!b && target <= .001) return
    const now = ctx.currentTime
    if (target <= .001) {
      if (b) {
        b.level.gain.setTargetAtTime(0, now, .066)
        b.node.stop(now + .51)
        delete beds[name]
      }
      return
    }
    if (!b) {
      const [offset, length] = clips['@' + name][0]
      const node = track(ctx, bank, offset, length, speed)
      const level = gain(ctx, background, 0)
      node.connect(level)
      node.onended = () => level.disconnect()
      node.start(now, offset + (name === 'heartbeat' ? 0 : Math.random() * length))
      b = beds[name] = { node, level, speed, target: 0 }
    }
    if (Math.abs(b.target - target) > .001) {
      b.target = target
      b.level.gain.setTargetAtTime(target, now, .092)
    }
    if (Math.abs(speed - b.speed) > .002) {
      b.speed = speed
      b.node.playbackRate.setTargetAtTime(speed, now, .12)
    }
  }

  function refresh() {
    if (!running) return
    if (silent) {
      bed('wind', .18, .79)
      bed('heartbeat', .46)
      return
    }
    bed('wind', override.wind ?? air, .81 + .39 * rush)
    bed('boost', override.boost ?? rush * rush * .61, .78 + .36 * rush)
    bed('swords', override.swords ?? (attack ? .14 : .41) * force)
    bed('chimes', override.chimes ?? .47 * force * force)
    bed('stream', override.stream ?? (attack ? .53 * force : 0), .92 + .18 * rush)
    bed('wheel', Math.max(override.wheel ?? 0, wheel ? force * .58 : 0))
    bed('gather', override.gather ?? (gather ? force * .83 : 0))
  }

  function loop(name, on) {
    if ((override[name] ?? 0) === on || !clips['@' + name]) return
    if (on > 0) override[name] = clamp(on)
    else delete override[name]
    if (!running || silent) return
    if (on) bed(name, override[name])
    else {
      refresh()
      if (!['wind','boost','swords','chimes','wheel','stream','gather'].includes(name)) bed(name, 0)
    }
  }

  function music(name, { fade = 2, layer = 0 } = {}) {
    layer = clamp(layer)
    if (selection?.name === name && selection.layer === layer) return
    selection = { name, fade, layer }
    if (!running) { silent = name === 'silence'; return }
    if (silent !== (name === 'silence')) {
      silent = !silent
      if (silent) {
        for (const v of voices) if (v.name !== 'bell') stop(v, ctx.currentTime, Math.min(.62, fade))
        for (const key in beds) if (key !== 'wind') bed(key, 0)
      } else {
        bed('heartbeat', 0)
        for (const key in override) bed(key, override[key])
      }
      refresh()
    }
    return conduct(name, fade, layer)
  }

  function update(_dt, { pos, quat, speed = 0, boost = false, swords = 0, mode, wind = 0, muffled = 0 }) {
    if (pos) { listener.x = pos.x; listener.y = pos.y; listener.z = pos.z }
    if (quat) {
      const { x, y, z, w } = quat
      listener.rx = 1 - 2 * (y*y + z*z)
      listener.ry = 2 * (x*y + w*z)
      listener.rz = 2 * (x*z - w*y)
    }
    const now = ctx.currentTime
    if (now >= nextSpace) {
      if (voices.size) {
        for (const v of voices) if (v.pan) place(v, now)
        balance(now)
      }
      nextSpace = now + .031
      scene.frequency.setTargetAtTime(19400 * Math.pow(.033, clamp(muffled)), now, .078)
    }
    air = .074 + .23 * wind + .32 * speed
    rush = clamp(.64 * speed + .46 * boost)
    force = Math.sqrt(clamp(swords))
    attack = mode === 'stream' || mode === 'recall' || mode === 'rain'
    wheel = mode === 'wheel'
    gather = mode === 'gather' || mode === 'giant'
    refresh()
  }

  function volume(k) { master.gain.setTargetAtTime(.25 * clamp(k), ctx.currentTime, .025) }
  return { unlock, update, play, loop, music, volume }
}
