/* Lampblack: the scenes that bring a boss in (SCENES) and the ones that see it fall (FALLS). A few shots each, with the game's own figures, on your own roof.
   A scene only says who stands where, where the camera is and when something lands. It never touches the match, which goes on underneath.
   plan(types, full) picks one; pose(plan, t) is the picture at t seconds. Places are lane space: x across, y from the gate, h up. */
(function (root) {
  'use strict';
  const PI = Math.PI, ease = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k, mix3 = (a, b, k) => a.map((v, i) => mix(v, b[i], k));
  const swing = (t, at, up, down) => t < at - up || t > at + down ? 0 : t < at ? ease((t - at + up) / up) : 1 - ease((t - at) / down); // rises to 1 at `at`
  // len: seconds. hero: when the last shot begins, which is also where the short version starts. at: while the line is spoken. beats: [time, what, how hard].
  const SCENES = {
    bailiff: { len: 6.8, hero: 4.2, says: 'Open up. The Tally has come to collect.', at: [2.4, 5.8], gap: 1.45,
      beats: [[0.75, 'step', 0.5], [1.5, 'step', 0.8], [2.25, 'step', 1], [3.72, 'bolt', 0.5], [4.5, 'step', 1], [5.25, 'step', 1.1], [5.85, 'slam', 1.8]],
      pose(t) {
        if (t < 2.4) { const k = t / 2.4; return { y: mix(-2.3, 0.7, k), ph: PI * t / 0.75, walk: 1, eye: mix3([1.5, 0.42, 5.6], [1.15, 0.5, 4.7], ease(k)), look: [0, 1.75, -0.6], fov: 40 }; }
        if (t < 4.2) { const k = (t - 2.4) / 1.8, w = Math.min(t, 3.72) - 2.4; return { y: 0.9, ph: 9 * w + 3 * Math.sin(w * 2.4), walk: 0, eye: mix3([0.75, 1.75, 4.3], [0.2, 1.5, 3.5], ease(k)), look: [0, 1.46, 1.4], fov: 33 }; }
        const k = (t - 4.2) / 2.6, y = mix(3.9, 5.35, Math.min(1, (t - 4.2) / 1.05)); return { y, ph: PI * t / 0.75, walk: 1 - ease((t - 5.1) / 0.2), atk: swing(t, 5.85, 0.3, 0.5), eye: mix3([-1.5, 0.5, 8.25], [-1.3, 0.42, 8.05], ease(k)), look: [0.05, 1.5, 5.2], fov: 48 };
      } },
    eviction: { len: 6.8, hero: 4.2, says: 'This address is no longer yours.', at: [2.65, 5.55], gap: 1.6,
      beats: [[1.15, 'knock', 0.4], [1.55, 'knock', 0.4], [2.4, 'grind', 0.6], [3.1, 'grind', 0.6], [3.7, 'grind', 0.6], [4.3, 'grind', 0.7], [5.7, 'slam', 1.9]],
      pose(t) {
        const rock = Math.sin(t * 23) * 0.012;
        if (t < 2.2) { const k = t / 2.2; return { y: mix(-0.9, 0.1, k), ph: t * 3, walk: 0.25, atk: 0.12 + 0.12 * Math.sin(t * 3.1), eye: mix3([1.2, 0.95, 3.3], [0.85, 1.25, 3.0], ease(k)), look: [0, mix(2.0, 1.85, k), 1.2], fov: 38, roll: 0.05 }; }
        if (t < 4.2) { const k = (t - 2.2) / 2; return { y: mix(1.0, 4.0, k), ph: t * 3, walk: 0.25, tilt: rock, eye: [mix(3.5, 3.2, k), 0.5, mix(3.2, 5.6, k)], look: [0, 1.15, mix(1.5, 4.5, k)], fov: 42 }; }
        const k = (t - 4.2) / 2.6, go = Math.min(1, (t - 4.2) / 1.1); return { y: mix(4.1, 5.3, ease(go)), ph: t * 3, walk: 0.25 * (1 - go), atk: Math.max(0.18 * (1 - ease((t - 5.3) / 0.2)), swing(t, 5.7, 0.28, 0.75)), eye: mix3([1.6, 0.5, 8.35], [1.3, 0.42, 8.2], ease(k)), look: [0.1, 1.75, 6.0], fov: 52, roll: -0.03 };
      } },
    auditor: { len: 7.4, hero: 4.7, says: 'Every lamp is on my list.', at: [2.35, 4.7], gap: 1.85,
      beats: [[0.55, 'lens', 0.2], [1.1, 'lens', 0.2], [2.75, 'step', 0.7], [3.65, 'step', 0.8], [5.0, 'step', 1], [6.0, 'slam', 2], [6.05, 'alarm', 0.6]],
      pose(t) {
        if (t < 2.2) { const k = ease(t / 2.2); return { y: 0.9, ph: t * 5, walk: 0, eye: mix3([0.25, 3.3, 2.75], [0.7, 3.0, 4.6], k), look: mix3([0, 3.22, 1.2], [0, 2.75, 1.0], k), fov: 30, roll: mix(0.08, 0, k) }; }
        if (t < 4.7) { const k = (t - 2.2) / 2.5, y = mix(3.6, 5.2, k); return { y, ph: PI * (t - 2.75) / 0.9, walk: 1, eye: [mix(-1.8, -1.35, k), mix(4.5, 4.2, k), y - 3.0], look: [0.35, 1.1, y + 4.4], fov: 46 }; }
        const k = (t - 4.7) / 2.7; return { y: mix(4.0, 5.0, Math.min(1, (t - 4.7) / 0.9)), ph: PI * (t - 2.75) / 0.9, walk: 1 - ease((t - 5.4) / 0.25), atk: swing(t, 6.0, 0.35, 0.6), eye: mix3([-1.75, 0.45, 8.35], [-1.4, 0.4, 8.05], ease(k)), look: [0.05, 2.1, 5.2], fov: 56, roll: 0.02 };
      } }
  };
  // How each of them ends. sink: 0 to 1, the knees give way. broke: seconds since it flew apart. off: 0 to 1, its lights go out. pitch, lean: how far it tips over.
  const flick = (t, k) => k * (0.5 + 0.5 * Math.sin(t * 47) * Math.sin(t * 31 + 1)), slowly = s => s < 0 ? 0 : s < 0.1 ? s : s < 1.5 ? 0.1 + (s - 0.1) * 0.6 : 0.94 + (s - 1.5) * 1.1; // a burst starts at full speed, then hangs in the air
  const FALLS = {
    // The Bailiff lifts his arm for one more blow, and the fire in his chest gets out.
    bailiff: { len: 5.4, broke: 2.75, from: [0, 1.45, 0.4], beats: [[0.35, 'spit', 0.4], [0.8, 'spit', 0.7], [1.15, 'grind', 0.9], [1.5, 'spit', 0.5], [2.2, 'step', 1.4], [2.75, 'burst', 1.6]],
      pose(t) {
        const sink = 0.3 * ease((t - 1.0) / 0.25) + 0.7 * ease((t - 1.95) / 0.3), q = { y: 5.0, atk: 0.62 * ease(t / 0.8) * (1 - 0.8 * ease((t - 1.9) / 0.3)), sink, pitch: 0.10 * ease((t - 1.9) / 0.4), lean: 0.05 * ease((t - 1) / 0.3), off: t < 2.0 ? flick(t, ease(t / 0.6) * 0.95) : 0.55 * (1 - ease((t - 2.2) / 0.5)), clock: 2.2 * Math.min(t, 2) - 0.5 * Math.min(t, 2) ** 2 + Math.max(0, t - 2) * 9 };
        if (t < 1.8) return Object.assign(q, { eye: mix3([0.95, 1.05, 8.4], [0.7, 1.15, 7.7], ease(t / 1.8)), look: [0, 1.62, 5.2], fov: 44 });
        const k = (t - 1.8) / 3.6; return Object.assign(q, { eye: mix3([-2.1, 0.7, 9.6], [-2.7, 1.05, 10.5], ease(k)), look: mix3([0, 1.35, 5.3], [0, 0.95, 5.5], ease(k)), fov: 50, roll: 0.02 });
      } },
    // The Eviction's legs give out one side at a time. It slides into the water and comes apart there.
    eviction: { len: 5.0, broke: 2.7, from: [0, 0.9, 0.2], beats: [[0.3, 'spit', 0.5], [0.95, 'grind', 1], [1.3, 'spit', 0.6], [2.05, 'grind', 1.2], [2.35, 'splash', 1.4], [2.7, 'burst', 1.5]],
      pose(t) {
        const down = ease((t - 0.85) / 0.35), q = { y: mix(4.4, 5.7, ease((t - 1.7) / 0.75)), atk: 0.75 * ease(t / 0.55) - 0.45 * ease((t - 0.8) / 0.5) + 0.75 * ease((t - 1.75) / 0.5), ph: Math.min(t, 0.9) * 3, sink: 0.45 * down + 0.55 * ease((t - 1.9) / 0.4), lean: 0.17 * down - 0.10 * ease((t - 1.9) / 0.4), pitch: 0.12 * ease((t - 1.8) / 0.5), off: t < 2.3 ? flick(t, 0.25 + 0.7 * ease((t - 0.4) / 0.8)) : 0.7 * (1 - ease((t - 2.4) / 0.3)), clock: 1.5 * Math.min(t, 1.4) };
        if (t < 1.65) return Object.assign(q, { eye: mix3([2.9, 0.75, 6.6], [2.5, 0.6, 7.2], ease(t / 1.65)), look: mix3([0, 1.45, 4.3], [0, 0.95, 4.7], ease((t - 0.7) / 0.8)), fov: 48 });
        const k = (t - 1.65) / 3.35; return Object.assign(q, { eye: mix3([-1.3, 0.5, 9.7], [-1.9, 0.9, 10.6], ease(k)), look: mix3([0, 1.1, 5.4], [0, 0.75, 5.8], ease(k)), fov: 52, roll: -0.03 });
      } },
    // The Last Auditor goes dark from the crown down, then falls like a tower.
    auditor: { len: 6.0, broke: 3.32, from: [0, 0.6, 2.2], beats: [[0.4, 'lens', 0.3], [0.75, 'spit', 0.4], [1.1, 'lens', 0.3], [1.7, 'grind', 0.8], [2.3, 'grind', 1.1], [3.3, 'slam', 2], [3.32, 'burst', 1.3], [3.36, 'splash', 1.6]],
      pose(t) {
        const g = Math.max(0, (t - 1.95) / 1.37), q = { y: 3.6, atk: 0.35 * ease((t - 0.2) / 0.5) * (1 - ease((t - 1.6) / 0.5)), sink: 0.25 * ease((t - 1.4) / 0.4), pitch: 0.05 * ease((t - 1.4) / 0.4) + 1.42 * Math.min(1, g) ** 2.6, lean: 0.04 * ease((t - 1.5) / 0.6), off: Math.min(0.97, flick(t, 0.5 * ease(t / 0.4)) * (t < 1.3 ? 1 : 0) + ease((t - 1.0) / 0.5)), clock: 1.6 * Math.min(t, 1.8) - 0.42 * Math.min(t, 1.8) ** 2 };
        if (t < 1.75) return Object.assign(q, { eye: mix3([1.15, 0.75, 6.9], [0.95, 0.9, 6.5], ease(t / 1.75)), look: mix3([0, 3.35, 3.6], [0, 2.9, 3.7], ease(t / 1.75)), fov: 50, roll: mix(0.07, 0.02, ease(t / 1.75)) });
        const k = (t - 1.75) / 4.25; return Object.assign(q, { eye: mix3([-4.3, 0.75, 8.6], [-4.0, 1.25, 9.7], ease(k)), look: mix3([0.1, 2.2, 4.3], [0, 0.8, 6.0], ease((t - 2.2) / 1.0)), fov: 56, roll: -0.02 });
      } }
  };
  const HARD = { spit: 0.05, burst: 1, splash: 0.3, step: 0.5, slam: 1, knock: 0.25, grind: 0.35, bolt: 0.3, lens: 0, alarm: 0.2 };

  // types: the wave's bosses, the main one first. The short version is the last shot alone.
  function plan(types, full) { const s = SCENES[types[0]]; return s && { types, full, from: full ? 0 : s.hero, len: s.len, hero: s.hero, says: full ? s.says : '', at: s.at, beats: s.beats.filter(b => full || b[0] >= s.hero) }; }
  // The scene of a boss that was beaten. types: those that fell, one or two.
  function end(types, still) { const s = FALLS[types[0]], from = still ? s.len - 2.6 : 0, hero = still ? from : s.broke + 0.35; return { types, fall: true, full: true, from, len: s.len, hero, says: '', at: [hero + 0.5, s.len], beats: still ? [] : s.beats }; }
  function last(p, t, still, tall) {
    const s = FALLS[p.types[0]]; if (still) t = s.len; const q = s.pose(t), two = p.types.length > 1, cast = [];
    p.types.forEach((name, i) => {
      const wait = i * 0.5, me = i ? FALLS[name].pose(Math.max(0, Math.min(t, s.len) - wait)) : q, broke = t - wait - FALLS[name].broke, side = two ? i ? tall ? 1.25 : 1.5 : tall ? -0.75 : -1.2 : 0;
      cast.push({ name, x: side, y: (i ? Math.min(me.y, q.y) - 1.2 : q.y), ph: (me.ph || 0) + i, walk: 0, atk: me.atk, yaw: 0, tilt: 0, fall: broke > 0 ? Math.max(0.001, slowly(broke)) : -me.sink, pitch: me.pitch, lean: me.lean, off: broke > 0 ? Math.min(1, 0.1 + broke * 0.6) : Math.max(0, Math.min(1, me.off)), clock: me.clock, heart: [side + (i ? FALLS[name].from : s.from)[0], (i ? FALLS[name].from : s.from)[1], q.y + (i ? FALLS[name].from : s.from)[2]] });
    });
    let shake = 0; if (!still) for (const [at, what, k] of s.beats) if (t >= at) shake += HARD[what] * k * Math.exp((at - t) * 6);
    const burst = t - s.broke, glow = burst > 0 ? 26 * Math.exp(-burst * 5) + 5 * Math.exp(-burst * 0.9) : 0.5 + 0.9 * (1 - cast[0].off);
    return { cast, fall: true, eye: two ? [q.eye[0], q.eye[1] + 0.2, q.eye[2] + 1.3] : q.eye, look: q.look, fov: q.fov + (two ? tall ? 14 : 8 : 0), roll: q.roll || 0, shake, light: [cast[0].x + s.from[0], s.from[1] + (burst > 0 ? 0.3 : 0), q.y + s.from[2] + (burst > 0 ? 0.6 : 0.9), glow] };
  }
  function pose(p, t, still, tall) {
    if (p.fall) return last(p, t, still, tall);  // tall: an upright screen, where a second boss stands behind the first and not beside it
    const s = SCENES[p.types[0]]; if (still) t = Math.max(s.hero + 1.3, t); const q = s.pose(t), end = still && s.pose(s.len), two = p.types.length > 1, cast = [];
    p.types.forEach((name, i) => { const side = two ? s.gap * (tall ? i ? 1.02 : -0.5 : i ? 0.72 : -0.72) : 0, late = i ? 0.35 : 0; cast.push({ name, x: side, y: q.y - late * (tall ? 3.6 : 1.6) - (two && tall ? 0.5 : 0), ph: q.ph + i * 1.3, walk: q.walk || 0, atk: q.atk || 0, yaw: two ? -side * (tall ? 0.18 : 0.06) : 0, tilt: q.tilt || 0 }); });
    if (still) q.eye = end.eye; let shake = 0; if (!still) for (const [at, what, k] of s.beats) if (t >= at) shake += HARD[what] * k * Math.exp((at - t) * 7);
    return { cast, eye: two ? [q.eye[0], q.eye[1] + 0.1, q.eye[2] + 0.9] : q.eye, look: q.look, fov: q.fov + (two ? tall ? 17 : 8 : 0), roll: q.roll || 0, shake };
  }
  root.Reel = { SCENES, FALLS, plan, end, pose };
})(typeof globalThis !== 'undefined' ? globalThis : this);
