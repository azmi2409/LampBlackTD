/* Lampblack: sounds. The effects and the city's background come from one recorded file, sounds/lampblack-sounds-2.mp3, cut up by CLIPS.
   The start page's background and each people's spoken lines are in a second one, sounds/lampblack-voices-and-start-2.mp3, cut up by TITLE and LINES.
   The music of a match is in a third, sounds/lampblack-music-2.mp3: an uneasy track between waves, a battle track that builds, and a third for a boss or a lamp that's almost out, cut up by TRACKS.
   Between waves something far off is heard now and then (strange), and the music ducks under the biggest hits (duck).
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
    bus = ctx.createGain(); bus.gain.value = 0.22; bus.connect(out); air = ctx.createGain(); air.connect(out); low = ctx.createGain(); low.connect(out); next = ctx.currentTime + 0.3; timer = setInterval(music, 180); load(); scene();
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
    strange();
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
  const CLIPS = { bite: [0.15, 1.12], blast: [1.42, 1.9], boss: [3.47, 3.57], bossdie: [7.19, 3.96], build: [11.3, 0.6802], chime: [12.1302, 0.9745], city: [13.3547, 22], die1: [35.6047, 0.62], die2: [36.3747, 0.62], die3: [37.1447, 0.62], far1: [37.9147, 4.4], far2: [42.4647, 3.7], far3: [46.3147, 4.3], far4: [50.7647, 4.7], fire: [55.7147, 14], flare: [69.9647, 1.1], gun_due: [71.2147, 0.4588], gun_glass: [71.8235, 0.6087], gun_kiln: [72.5822, 0.5795], gun_night: [73.3117, 0.6802], heal: [74.1419, 0.8555], heart: [75.2474, 4], leak: [79.4974, 0.73], lose: [80.3774, 4.9], mill: [85.4274, 1.3453], no: [86.9227, 0.48], now: [87.5527, 0.7], pay: [88.4027, 1.0489], perfect: [89.6016, 2.04], raid: [91.7916, 1.13], rise: [93.0716, 1.2], sell: [94.4216, 0.7522], slam: [95.3238, 1.165], stab1: [96.6388, 0.21], stab2: [96.9988, 0.28], tap: [97.4288, 0.2406], thud1: [97.8194, 0.6802], thud2: [98.6496, 0.7818], up: [99.5814, 1], wave: [100.7314, 3.45], win: [104.3314, 4.4], wind: [108.8814, 1.6], zap: [110.6314, 0.5351] };
  const TAKES = { die: ['die1', 'die2', 'die3'], far: ['far1', 'far2', 'far3', 'far4'], stab: ['stab1', 'stab2'], thud: ['thud1', 'thud2'] }, PLAIN = { slam: 'thud', bossdie: 'blast', gun_kiln: 'gun', gun_glass: 'gun', gun_night: 'gun', gun_due: 'gun' };
  const LOUD = { tap: 0.7, no: 0.45, build: 0.6, up: 0.5, sell: 0.5, mill: 0.6, raid: 0.7, wave: 0.8, boss: 1, gun: 0.32, chime: 0.34, stab: 0.26, thud: 0.4, slam: 0.85, blast: 0.9, die: 0.36, bossdie: 1, leak: 0.6, bite: 0.85, pay: 0.45, rise: 0.5, win: 0.85, lose: 0.85, heal: 0.28, zap: 0.4, wind: 0.7, now: 0.55, flare: 0.75, perfect: 1, far: 0.4 };
  const FILES = { tape: 'sounds/lampblack-sounds-2.mp3', extra: 'sounds/lampblack-voices-and-start-2.mp3' }, LATER = { songs: 'sounds/lampblack-music-2.mp3', films: 'sounds/lampblack-boss-scenes.mp3' }, coming = {}; // the loading screen waits for FILES, never for LATER
  const TRACKS = { calm: { from: 0.1, loop: [0.1, 61.1], v: 1.1, up: 1.2 }, battle: { from: 61.4, loop: [102.5429, 160.8286], v: 1.3, up: 0.12 }, boss: { from: 161.1286, loop: [161.1286, 215.9857], v: 1.3, up: 0.12 } }; // where each starts, the part that repeats, how loud, how fast it comes in
  const BAR = 240 / 140; // battle and boss share a tempo, and both start on a bar line, so one can take over from the other in step
  const FILMS = { bailiff: [[0, 7.5], [7.75, 3.3]], eviction: [[11.3, 7.5], [19.05, 3.3]], auditor: [[22.6, 8.1], [30.95, 3.4]] }; // the whole scene, then the short one: [start, length]
  const TITLE = [0.1, 27.4286]; // where the start page's loop begins in that file, and how long it is
  const LINES = { kiln: [[30.1, 2.9051], [33.2551, 5.1777]], glass: [[38.6828, 2.7256], [41.6583, 3.8807]], night: [[45.7891, 4.3393], [50.3784, 3.248]], due: [[53.8764, 4.2294], [58.3559, 3.6954]] };
  let tape = null, extra = null, asked = false, menu = false, titleOut = null, voice = null, turn = {}, songs = null, song = null, calmAt = null, films = null, film = null, low = null, grave = false, near = false, heart = null, odd = 0, winding = null;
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
  // Changes the track, or stops it. The battle track always starts at its beginning; the calm one goes on from where the last wave cut it off; battle and boss swap in the middle of a bar without losing the beat.
  function where() { const L = TRACKS[song.name].loop; let p = song.at + ctx.currentTime - song.t; if (p > L[1]) p = L[0] + (p - L[0]) % (L[1] - L[0]); return p; }
  function change(name) {
    if (!songs || (song ? song.name : null) === name) return; const t = ctx.currentTime; let step = 0;
    if (song) { const p = where(); if (song.name === 'calm') calmAt = p; else if (name && name !== 'calm') step = (p - TRACKS[song.name].from) % BAR; song.g.gain.cancelScheduledValues(t); song.g.gain.setTargetAtTime(0, t, step ? 0.12 : 0.5); song.s.stop(t + 3.5); song = null; }
    if (!name) return; const T = TRACKS[name], at = name === 'calm' && calmAt != null ? calmAt : (step ? T.loop[0] : T.from) + step, s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = songs; s.loop = true; s.loopStart = T.loop[0]; s.loopEnd = T.loop[1];
    g.gain.setValueAtTime(0.0001, t); g.gain.setTargetAtTime(T.v, t, T.up); s.connect(g); g.connect(low); s.start(t, at); song = { name, s, g, at, t };
  }
  function duck() { const t = ctx.currentTime, g = low.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0.38, t, 0.02); g.setTargetAtTime(1, t + 0.18, 0.5); }
  // Between waves: a groan, a dead radio, footsteps or a siren, somewhere across the city, never on a beat you could learn.
  function strange() {
    if (!ctx || !tape || !on || menu || film || tense || ctx.state !== 'running') { odd = 0; return; }
    const t = ctx.currentTime; if (!odd) odd = t + 6 + Math.random() * 8; else if (t > odd) { odd = t + 12 + Math.random() * 16; clip('far'); }
  }
  // A heartbeat under the fight while your lamp is almost out.
  function beating() {
    const want = !!(near && tense && tape && !menu && !film), t = ctx.currentTime; if (want === !!heart) return;
    if (!want) { heart.g.gain.cancelScheduledValues(t); heart.g.gain.setTargetAtTime(0, t, 0.4); heart.s.stop(t + 2.5); heart = null; return; }
    const s = ctx.createBufferSource(), g = ctx.createGain(), c = CLIPS.heart; s.buffer = tape; s.loop = true; s.loopStart = c[0]; s.loopEnd = c[0] + c[1]; g.gain.setValueAtTime(0.0001, t); g.gain.setTargetAtTime(0.6, t, 0.5); s.connect(g); g.connect(out); s.start(t, c[0]); heart = { s, g };
  }
  // The sound of a boss's scene. The music stops for it, recorded or not; showing(true) starts it, showing(false) cuts it off and lets the music back in.
  function showing(who, full, fall) { // fall: the scene of its end has no recording, so the match's own sounds go with it
    if (film && film.s) { const t = ctx.currentTime; film.g.gain.cancelScheduledValues(t); film.g.gain.setTargetAtTime(0, t, 0.09); film.s.stop(t + 0.6); }
    film = who ? { who } : null; if (who && !fall && tense) grave = true; const c = who && !fall && FILMS[who][full ? 0 : 1];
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
    if (titleOut) to(titleOut, menu && !film ? 0.95 : 0); change(menu || film ? null : !tense ? 'calm' : grave || near ? 'boss' : 'battle'); beating(); to(bus, film || (menu ? titleOut : songs) ? 0 : 0.22); to(air, film ? 0.3 : !menu && songs ? 0.6 : 1); // the wind and the fires step back for the music
  }
  function around(name, v) { const s = ctx.createBufferSource(), g = ctx.createGain(), c = CLIPS[name]; s.buffer = tape; s.loop = true; s.loopStart = c[0]; s.loopEnd = c[0] + c[1]; g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.linearRampToValueAtTime(v, ctx.currentTime + 4); s.connect(g); g.connect(air); s.start(0, c[0]); }
  function clip(name) {
    const base = name.split('_')[0], takes = TAKES[name], c = CLIPS[takes ? takes[Math.random() * takes.length | 0] : name]; if (!c) return false;
    const s = ctx.createBufferSource(), g = ctx.createGain(), often = LOUD[base] < 0.45; s.buffer = tape; s.playbackRate.value = often ? 0.92 + Math.random() * 0.16 : 1; g.gain.value = (LOUD[base] || 0.5) * (often ? 0.8 + Math.random() * 0.3 : 1); s.connect(g); g.connect(out); s.start(0, c[0], c[1] + 0.03);
    if (winding && /^(flare|perfect|slam|bossdie)$/.test(base)) { winding.gain.setTargetAtTime(0, ctx.currentTime, 0.03); winding = null; } if (base === 'wind') winding = g; if (/^(boss|bossdie|bite|perfect)$/.test(base)) duck(); return true;
  }
  const GAP = { gun: 60, chime: 90, stab: 55, thud: 80, die: 50, leak: 120, bite: 120, slam: 180, heal: 260, zap: 110 };
  // Every button clicks. A button that makes a sound of its own (coins, a pump, a refusal) keeps just that one.
  let asks = 0;
  function click() { const n = asks; setTimeout(() => { if (asks !== n || !ctx || !on) return; if (ctx.state === 'running') play('tap'); else ctx.resume().then(() => play('tap'), () => {}); }, 0); }
  function play(name) {
    asks++; if (name === 'boss' && tense && !grave) { grave = true; scene(); }
    if (!ctx || !on || ctx.state !== 'running') return; const n = performance.now(), base = name.split('_')[0]; if (n - (last[base] || 0) < (GAP[base] || 25)) return; last[base] = n; if (tape && clip(name)) return; const f = FX[PLAIN[name] || name]; if (f) f();
  }
  root.Sound = { start, play, click, speak, showing, bring, FILES, LATER, FILMS, LINES, TRACKS, get showed() { return film && film.s ? Math.max(0, ctx.currentTime - film.t) : null; }, get song() { return song && song.name; }, get asks() { return asks; }, CLIPS, get recorded() { return !!tape; }, get awake() { return !!ctx && ctx.state === 'running'; }, set menu(v) { menu = v; scene(); }, get title() { return !!titleOut; }, get speaking() { return !!voice; }, set on(v) { on = v; if (out) out.gain.value = v ? 0.5 : 0; }, get on() { return on; }, set tense(v) { v = v ? 1 : 0; if (v === tense) return; tense = v; grave = false; scene(); }, set near(v) { v = !!v; if (v === near) return; near = v; scene(); }, hush(v) { if (ctx) v ? ctx.suspend() : ctx.resume(); } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
