/* Lampblack: every sound is synthesised here. Music is a low drone, far-off struck metal and, in battle, a tired machine beat. It makes itself up as it goes. */
(function (root) {
  'use strict';
  let ctx, out, bus, on = true, next = 0, beat = 0, tense = 0, last = {}, timer;
  const NOTE = m => 440 * Math.pow(2, (m - 69) / 12);
  // Drone roots and the bent, minor-ish notes that ring above them
  const ROOTS = [33, 34, 31, 28], RING = [0, 3, 6, 7, 10, 13];
  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const A = root.AudioContext || root.webkitAudioContext; if (!A) return;
    try { ctx = new A(); } catch (e) { return; }
    out = ctx.createGain(); out.gain.value = on ? 0.5 : 0; const c = ctx.createDynamicsCompressor(); out.connect(c); c.connect(ctx.destination);
    bus = ctx.createGain(); bus.gain.value = 0.22; bus.connect(out); next = ctx.currentTime + 0.3; timer = setInterval(music, 180);
  }
  function tone(f, o = {}) {
    const t = (o.at || ctx.currentTime), g = ctx.createGain(), s = ctx.createOscillator(), d = o.d || 0.2;
    s.type = o.w || 'sine'; s.frequency.setValueAtTime(f, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.v || 0.2, t + (o.a || 0.006)); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(g); g.connect(o.bus || out); s.start(t); s.stop(t + d + 0.03);
  }
  let noiseBuf;
  function noise(d, f, v, q) {
    if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const a = noiseBuf.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; }
    const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime; s.buffer = noiseBuf; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q || 1;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random() * 0.5, d + 0.05);
  }
  function drone(f, at, d) { // two slightly sour saws behind a closing filter
    const lp = ctx.createBiquadFilter(), g = ctx.createGain(); lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.setValueAtTime(110, at); lp.frequency.linearRampToValueAtTime(tense ? 420 : 240, at + d * 0.5); lp.frequency.linearRampToValueAtTime(100, at + d);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.34, at + d * 0.3); g.gain.linearRampToValueAtTime(0.0001, at + d); lp.connect(g); g.connect(bus);
    for (const k of [1, 1.007, 1.498]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * k; o.connect(lp); o.start(at); o.stop(at + d + 0.05); }
  }
  function music() {
    if (!ctx || !on || ctx.state !== 'running') { if (ctx) next = Math.max(next, ctx.currentTime + 0.1); return; }
    while (next < ctx.currentTime + 0.45) {
      const root_ = ROOTS[(beat >> 5) % 4], step = tense ? 0.27 : 0.36, i = beat % 32;
      if (i === 0) drone(NOTE(root_), next, step * 34);
      if (Math.random() < (tense ? 0.09 : 0.06)) { const f = NOTE(root_ + 36 + RING[Math.floor(Math.random() * 6)]); [1, 2.76, 5.4].forEach((k, n) => tone(f * k, { at: next, d: 2.4 / (n + 1), v: 0.1 / (n + 1), bus })); } // struck metal, a street away
      if (tense) { if (i % 8 === 0 || i % 8 === 3) tone(74, { at: next, to: 34, d: 0.2, v: 0.5, bus }); if (i % 8 === 4) tone(190, { at: next, to: 120, d: 0.07, v: 0.16, w: 'square', bus }); if (i % 2 && Math.random() < 0.3) tone(2600, { at: next, d: 0.03, v: 0.03, w: 'square', bus }); }
      next += step; beat++;
    }
  }
  const FX = {
    tap: () => tone(620, { d: 0.05, v: 0.08, w: 'triangle' }),
    no: () => { tone(190, { d: 0.12, v: 0.14, w: 'square' }); },
    build: () => { noise(0.08, 900, 0.3); tone(300, { to: 520, d: 0.14, v: 0.18, w: 'triangle' }); },
    up: () => [0, 3, 7, 12].forEach((n, i) => tone(NOTE(60 + n), { at: ctx.currentTime + i * 0.055, d: 0.22, v: 0.12 })),
    sell: () => { tone(900, { d: 0.07, v: 0.1 }); tone(1300, { at: ctx.currentTime + 0.06, d: 0.1, v: 0.1 }); },
    mill: () => { noise(0.35, 420, 0.22, 2); tone(392, { d: 0.3, v: 0.12, w: 'triangle' }); },
    raid: () => { tone(220, { to: 440, d: 0.25, v: 0.14, w: 'sawtooth' }); },
    wave: () => { tone(98, { to: 147, d: 1.1, v: 0.22, w: 'sawtooth' }); tone(104, { to: 139, d: 1.1, v: 0.14, w: 'sawtooth' }); noise(0.5, 180, 0.3, 0.7); },
    boss: () => { for (let i = 0; i < 6; i++) { tone(i % 2 ? 392 : 277, { at: ctx.currentTime + i * 0.11, d: 0.1, v: 0.16, w: 'square' }); } tone(73, { d: 1.4, v: 0.3, w: 'sawtooth' }); },
    gun: () => tone(420, { to: 160, d: 0.07, v: 0.1, w: 'triangle' }),
    chime: () => { tone(523, { d: 0.4, v: 0.07 }); tone(1413, { d: 0.25, v: 0.03 }); },
    stab: () => noise(0.04, 3200, 0.1, 2),
    thud: () => { tone(120, { to: 55, d: 0.13, v: 0.22 }); noise(0.05, 500, 0.12); },
    blast: () => { noise(0.35, 260, 0.6, 0.6); tone(110, { to: 35, d: 0.35, v: 0.35 }); },
    die: () => tone(520 + Math.random() * 160, { to: 210, d: 0.1, v: 0.05, w: 'triangle' }),
    leak: () => { tone(330, { to: 220, d: 0.25, v: 0.12, w: 'square' }); },
    bite: () => { noise(0.2, 340, 0.4); tone(160, { to: 60, d: 0.3, v: 0.3, w: 'square' }); },
    pay: () => [0, 1, 2].forEach(i => tone(240 + i * 90, { to: 170 + i * 60, at: ctx.currentTime + i * 0.09, d: 0.12, v: 0.13 })),
    rise: () => tone(110, { to: 330, d: 0.5, v: 0.12, w: 'triangle' }),
    win: () => [45, 52, 57, 60, 64, 69].forEach((n, i) => tone(NOTE(n + 12), { at: ctx.currentTime + i * 0.13, d: 0.6, v: 0.16, w: 'triangle' })),
    lose: () => [57, 53, 50, 44].forEach((n, i) => tone(NOTE(n - 5), { at: ctx.currentTime + i * 0.24, d: 0.6, v: 0.18, w: 'triangle' }))
  };
  const GAP = { gun: 60, chime: 90, stab: 55, thud: 80, die: 50, leak: 120, bite: 120 };
  function play(name) {
    if (!ctx || !on || ctx.state !== 'running') return; const n = performance.now(); if (n - (last[name] || 0) < (GAP[name] || 25)) return; last[name] = n; FX[name] && FX[name]();
  }
  root.Sound = { start, play, set on(v) { on = v; if (out) out.gain.value = v ? 0.5 : 0; }, get on() { return on; }, set tense(v) { tense = v; }, hush(v) { if (ctx) v ? ctx.suspend() : ctx.resume(); } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
