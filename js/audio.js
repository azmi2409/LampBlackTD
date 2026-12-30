/* Lampblack: sounds. The effects and the city's background come from one recorded file, sounds/lampblack-sounds.mp3, cut up by CLIPS.
   The start page's background and each people's spoken lines are in a second one, sounds/lampblack-voices-and-start.mp3, cut up by TITLE and LINES.
   The music of a match is in a third, sounds/lampblack-music-calm-and-battle.mp3: a calm track between waves and a battle track during them, cut up by TRACKS.
   The boss scenes have a fourth, sounds/lampblack-boss-scenes.mp3: one finished piece for each scene, cut up by FILMS.
   Until they have loaded, or if one is missing, the synthesised versions in FX play instead, nobody speaks, and the music is made up here as it goes: a low drone, far-off struck metal and, in battle, a tired machine beat. */
(function (root) {
  'use strict';
  let ctx, out, bus, air, on = true, next = 0, beat = 0, tense = 0, last = {}, timer;
  const NOTE = m => 440 * Math.pow(2, (m - 69) / 12);
  // Drone roots and the bent, minor-ish notes that ring above them
  const ROOTS = [33, 34, 31, 28], RING = [0, 3, 6, 7, 10, 13];
  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const A = root.AudioContext || root.webkitAudioContext; if (!A) return;
    try { ctx = new A(); } catch (e) { return; }
    out = ctx.createGain(); out.gain.value = on ? 0.5 : 0; const c = ctx.createDynamicsCompressor(); out.connect(c); c.connect(ctx.destination);
    bus = ctx.createGain(); bus.gain.value = 0.22; bus.connect(out); air = ctx.createGain(); air.connect(out); next = ctx.currentTime + 0.3; timer = setInterval(music, 180); load(); scene();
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
    if (!ctx || !on || ctx.state !== 'running' || (menu ? titleOut : songs)) { if (ctx) next = Math.max(next, ctx.currentTime + 0.1); return; }
    while (next < ctx.currentTime + 0.45) {
      const root_ = ROOTS[(beat >> 5) % 4], step = tense ? 0.27 : 0.36, i = beat % 32;
      if (i === 0) drone(NOTE(root_), next, step * 34);
      if (Math.random() < (tense ? 0.09 : 0.06)) { const f = NOTE(root_ + 36 + RING[Math.floor(Math.random() * 6)]); [1, 2.76, 5.4].forEach((k, n) => tone(f * k, { at: next, d: 2.4 / (n + 1), v: 0.1 / (n + 1), bus })); } // struck metal, a street away
      if (tense) { if (i % 8 === 0 || i % 8 === 3) tone(74, { at: next, to: 34, d: 0.2, v: 0.5, bus }); if (i % 8 === 4) tone(190, { at: next, to: 120, d: 0.07, v: 0.16, w: 'square', bus }); if (i % 2 && Math.random() < 0.3) tone(2600, { at: next, d: 0.03, v: 0.03, w: 'square', bus }); }
      next += step; beat++;
    }
  }
  const FX = {
    tap: () => { tone(620, { d: 0.05, v: 0.2, w: 'triangle' }); noise(0.025, 2400, 0.12, 1.5); },
    no: () => { tone(190, { d: 0.12, v: 0.14, w: 'square' }); },
    build: () => { noise(0.08, 900, 0.3); tone(300, { to: 520, d: 0.14, v: 0.18, w: 'triangle' }); },
    up: () => [0, 3, 7, 12].forEach((n, i) => tone(NOTE(60 + n), { at: ctx.currentTime + i * 0.055, d: 0.22, v: 0.12 })),
    sell: () => { tone(900, { d: 0.07, v: 0.1 }); tone(1300, { at: ctx.currentTime + 0.06, d: 0.1, v: 0.1 }); },
    mill: () => { noise(0.35, 420, 0.22, 2); tone(392, { d: 0.3, v: 0.12, w: 'triangle' }); },
    raid: () => { tone(220, { to: 440, d: 0.25, v: 0.14, w: 'sawtooth' }); },
    wave: () => { tone(98, { to: 147, d: 1.1, v: 0.22, w: 'sawtooth' }); tone(104, { to: 139, d: 1.1, v: 0.14, w: 'sawtooth' }); noise(0.5, 180, 0.3, 0.7); },
    wind: () => { tone(98, { to: 392, d: 1.3, v: 0.2, w: 'sawtooth' }); noise(1.2, 500, 0.08, 1.2); },
    now: () => { tone(1568, { d: 0.09, v: 0.2 }); tone(2093, { at: ctx.currentTime + 0.07, d: 0.12, v: 0.16 }); },
    flare: () => { noise(0.4, 1500, 0.22, 0.8); tone(300, { to: 1250, d: 0.2, v: 0.14, w: 'triangle' }); tone(180, { to: 70, at: ctx.currentTime + 0.18, d: 0.3, v: 0.22 }); },
    perfect: () => { noise(0.5, 2200, 0.24, 0.7); [60, 67, 72, 76, 84].forEach((n, i) => tone(NOTE(n), { at: ctx.currentTime + i * 0.035, d: 0.9, v: 0.13, w: 'triangle' })); tone(82, { to: 41, d: 0.5, v: 0.34 }); },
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
  // Where each sound sits in the file: [start, length] in seconds. The loops have a little of their other end on both sides, so they join up.
  const CLIPS = { bite: [0.15, 1.3508], blast: [1.6508, 1.7582], boss: [3.5589, 3.2763], bossdie: [6.9852, 3.2753], build: [10.4106, 0.6802], chime: [11.2408, 0.9745], die1: [12.3653, 0.765], die2: [13.2803, 0.5088], gun_due: [13.939, 0.4588], gun_glass: [14.5479, 0.6087], gun_kiln: [15.3066, 0.5795], gun_night: [16.0361, 0.6802], heal: [16.8663, 0.8555], leak: [17.8718, 0.88], city: [19.0018, 22], fire: [41.3518, 14], lose: [55.6018, 3.9845], mill: [59.7363, 1.3453], no: [61.2316, 0.48], pay: [61.8616, 1.0489], raid: [63.0605, 1.28], rise: [64.4905, 1.1879], sell: [65.8284, 0.7522], slam: [66.7306, 1.336], stab1: [68.2166, 0.48], stab2: [68.8466, 0.6], tap: [69.5966, 0.2406], thud1: [69.9872, 0.6802], thud2: [70.8174, 0.7818], up: [71.7492, 1], wave: [72.8992, 3.2864], win: [76.3356, 3.4779], zap: [79.9635, 0.5351] };
  const TAKES = { die: ['die1', 'die2'], stab: ['stab1', 'stab2'], thud: ['thud1', 'thud2'] }, PLAIN = { slam: 'thud', bossdie: 'blast', gun_kiln: 'gun', gun_glass: 'gun', gun_night: 'gun', gun_due: 'gun' };
  const LOUD = { tap: 0.7, no: 0.45, build: 0.6, up: 0.5, sell: 0.5, mill: 0.6, raid: 0.7, wave: 0.8, boss: 1, gun: 0.32, chime: 0.34, stab: 0.26, thud: 0.4, slam: 0.85, blast: 0.9, die: 0.36, bossdie: 1, leak: 0.6, bite: 0.85, pay: 0.45, rise: 0.5, win: 0.85, lose: 0.85, heal: 0.28, zap: 0.4 };
  const FILES = { tape: 'sounds/lampblack-sounds.mp3', extra: 'sounds/lampblack-voices-and-start.mp3' }, LATER = { songs: 'sounds/lampblack-music-calm-and-battle.mp3', films: 'sounds/lampblack-boss-scenes.mp3' }, coming = {}; // the loading screen waits for FILES, never for LATER
  const TRACKS = { calm: { from: 0.1, loop: [13.3, 72.9113], v: 1.1, up: 1.2 }, battle: { from: 73.1113, loop: [91.9685, 139.9636], v: 1.3, up: 0.12 } }; // where each starts, the part that repeats, how loud, how fast it comes in
  const FILMS = { bailiff: [[0, 7.5], [7.75, 3.3]], eviction: [[11.3, 7.5], [19.05, 3.3]], auditor: [[22.6, 8.1], [30.95, 3.4]] }; // the whole scene, then the short one: [start, length]
  const TITLE = [0.1, 29.5]; // where the start page's loop begins in that file, and how long it is
  const LINES = { kiln: [[30.1, 2.9051], [33.2551, 5.1777]], glass: [[38.6828, 2.7256], [41.6583, 3.8807]], night: [[45.7891, 4.3393], [50.3784, 3.248]], due: [[53.8764, 4.2294], [58.3559, 3.6954]] };
  let tape = null, extra = null, asked = false, menu = false, titleOut = null, voice = null, turn = {}, songs = null, song = null, calmAt = null, films = null, film = null;
  // Fetches and unpacks one file, once. The loading screen asks for both early, before the page may make a sound; note(got, of) hears how many bytes are in.
  function bring(key, note) {
    return coming[key] || (coming[key] = (async () => {
      const r = await fetch(FILES[key] || LATER[key]); if (!r.ok) return null; let data;
      const size = r.headers && +r.headers.get('content-length'), rd = note && size && r.body && r.body.getReader && r.body.getReader();
      if (rd) { const parts = []; let n = 0; for (;;) { const c = await rd.read(); if (c.done) break; parts.push(c.value); n += c.value.length; note(n, Math.max(n, size)); } data = new Uint8Array(n); n = 0; for (const c of parts) { data.set(c, n); n += c.length; } data = data.buffer; } else data = await r.arrayBuffer();
      const Off = root.OfflineAudioContext || root.webkitOfflineAudioContext, by = ctx || (Off && new Off(2, 1, 44100)); if (!by) return null;
      return await new Promise((ok, no) => { const p = by.decodeAudioData(data, ok, no); if (p && p.then) p.then(ok, no); });
    })().catch(() => null));
  }
  async function load() {
    if (asked) return; asked = true;
    bring('tape').then(b => { if (!b) return; tape = b; around('city', 0.55); around('fire', 0.16); });
    bring('extra').then(b => { if (!b) return; extra = b; titleOut = ctx.createGain(); titleOut.gain.value = 0.0001; titleOut.connect(out); const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = TITLE[0]; s.loopEnd = TITLE[0] + TITLE[1]; s.connect(titleOut); s.start(0, TITLE[0]); scene(); });
    bring('songs').then(b => { if (!b) return; songs = b; scene(); });
    bring('films').then(b => { films = b; });
  }
  // Changes the track, or stops it. The battle track always starts at its beginning; the calm one goes on from where the last wave cut it off.
  function change(name) {
    if (!songs || (song ? song.name : null) === name) return; const t = ctx.currentTime;
    if (song) { const c = TRACKS.calm, a = c.loop[0], b = c.loop[1]; if (song.name === 'calm') { let p = song.at + t - song.t; if (p > b) p = a + (p - a) % (b - a); calmAt = p; } song.g.gain.cancelScheduledValues(t); song.g.gain.setTargetAtTime(0, t, 0.5); song.s.stop(t + 3.5); song = null; }
    if (!name) return; const T = TRACKS[name], at = name === 'calm' && calmAt != null ? calmAt : T.from, s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = songs; s.loop = true; s.loopStart = T.loop[0]; s.loopEnd = T.loop[1];
    g.gain.setValueAtTime(0.0001, t); g.gain.setTargetAtTime(T.v, t, T.up); s.connect(g); g.connect(out); s.start(t, at); song = { name, s, g, at, t };
  }
  // The sound of a boss's scene. The music stops for it, recorded or not; showing(true) starts it, showing(false) cuts it off and lets the music back in.
  function showing(who, full, fall) { // fall: the scene of its end has no recording, so the match's own sounds go with it
    if (film && film.s) { const t = ctx.currentTime; film.g.gain.cancelScheduledValues(t); film.g.gain.setTargetAtTime(0, t, 0.09); film.s.stop(t + 0.6); }
    film = who ? { who } : null; const c = who && !fall && FILMS[who][full ? 0 : 1];
    if (c && films && ctx && on && ctx.state === 'running') { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = films; g.gain.value = 1.15; s.connect(g); g.connect(out); film.s = s; film.g = g; film.t = ctx.currentTime + 0.02; s.start(film.t, c[0], c[1]); }
    scene(); return !!(film && film.s);
  }
  // One of a people's own lines, taking turns, with the background held down under it. A new line cuts off the last.
  function speak(who) {
    const L = LINES[who]; if (!L || !extra || !ctx || !on || ctx.state !== 'running') return false; const t = ctx.currentTime, c = L[turn[who] = ((turn[who] == null ? -1 : turn[who]) + 1) % L.length];
    if (voice) { voice.g.gain.cancelScheduledValues(t); voice.g.gain.setTargetAtTime(0, t, 0.03); voice.s.stop(t + 0.2); }
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = extra; g.gain.value = 1.1; s.connect(g); g.connect(out); s.start(t + 0.09, c[0], c[1]); const me = voice = { s, g };
    if (titleOut && menu) titleOut.gain.setTargetAtTime(0.4, t, 0.12); s.onended = () => { if (voice === me) { voice = null; scene(); } }; return true;
  }
  // On the start page its own piece plays. In a match it's the calm or the battle track. The made-up music fills in for whichever is missing.
  function scene() {
    if (!ctx) return; const t = ctx.currentTime, to = (g, v) => { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(v, t, 0.9); };
    if (titleOut) to(titleOut, menu && !film ? 0.95 : 0); change(menu || film ? null : tense ? 'battle' : 'calm'); to(bus, film || (menu ? titleOut : songs) ? 0 : 0.22); to(air, film ? 0.3 : !menu && songs ? 0.6 : 1); // the wind and the fires step back for the music
  }
  function around(name, v) { const s = ctx.createBufferSource(), g = ctx.createGain(), c = CLIPS[name]; s.buffer = tape; s.loop = true; s.loopStart = c[0]; s.loopEnd = c[0] + c[1]; g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.linearRampToValueAtTime(v, ctx.currentTime + 4); s.connect(g); g.connect(air); s.start(0, c[0]); }
  function clip(name) {
    const base = name.split('_')[0], takes = TAKES[name], c = CLIPS[takes ? takes[Math.random() * takes.length | 0] : name]; if (!c) return false;
    const s = ctx.createBufferSource(), g = ctx.createGain(), often = LOUD[base] < 0.45; s.buffer = tape; s.playbackRate.value = often ? 0.92 + Math.random() * 0.16 : 1; g.gain.value = (LOUD[base] || 0.5) * (often ? 0.8 + Math.random() * 0.3 : 1); s.connect(g); g.connect(out); s.start(0, c[0], c[1] + 0.03); return true;
  }
  const GAP = { gun: 60, chime: 90, stab: 55, thud: 80, die: 50, leak: 120, bite: 120, slam: 180, heal: 260, zap: 110 };
  // Every button clicks. A button that makes a sound of its own (coins, a pump, a refusal) keeps just that one.
  let asks = 0;
  function click() { const n = asks; setTimeout(() => { if (asks !== n || !ctx || !on) return; if (ctx.state === 'running') play('tap'); else ctx.resume().then(() => play('tap'), () => {}); }, 0); }
  function play(name) {
    asks++;
    if (!ctx || !on || ctx.state !== 'running') return; const n = performance.now(), base = name.split('_')[0]; if (n - (last[base] || 0) < (GAP[base] || 25)) return; last[base] = n; if (tape && clip(name)) return; const f = FX[PLAIN[name] || name]; if (f) f();
  }
  root.Sound = { start, play, click, speak, showing, bring, FILES, LATER, FILMS, LINES, TRACKS, get showed() { return film && film.s ? Math.max(0, ctx.currentTime - film.t) : null; }, get song() { return song && song.name; }, get asks() { return asks; }, CLIPS, get recorded() { return !!tape; }, get awake() { return !!ctx && ctx.state === 'running'; }, set menu(v) { menu = v; scene(); }, get title() { return !!titleOut; }, get speaking() { return !!voice; }, set on(v) { on = v; if (out) out.gain.value = v ? 0.5 : 0; }, get on() { return on; }, set tense(v) { v = v ? 1 : 0; if (v === tense) return; tense = v; scene(); }, hush(v) { if (ctx) v ? ctx.suspend() : ctx.resume(); } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
