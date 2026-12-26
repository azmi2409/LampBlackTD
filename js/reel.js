/* Lampblack: the scenes that bring a boss in. Each is three shots with the game's own figures, on your own roof.
   A scene only says who stands where, where the camera is and when something lands. It never touches the match, which waits.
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
  const HARD = { step: 0.5, slam: 1, knock: 0.25, grind: 0.35, bolt: 0.3, lens: 0, alarm: 0.2 };

  // types: the wave's bosses, the main one first. The short version is the last shot alone.
  function plan(types, full) { const s = SCENES[types[0]]; return s && { types, full, from: full ? 0 : s.hero, len: s.len, hero: s.hero, says: full ? s.says : '', at: s.at, beats: s.beats.filter(b => full || b[0] >= s.hero) }; }
  function pose(p, t, still, tall) { // tall: an upright screen, where a second boss stands behind the first and not beside it
    const s = SCENES[p.types[0]]; if (still) t = Math.max(s.hero + 1.3, t); const q = s.pose(t), end = still && s.pose(s.len), two = p.types.length > 1, cast = [];
    p.types.forEach((name, i) => { const side = two ? s.gap * (tall ? i ? 0.98 : -0.6 : i ? 0.72 : -0.72) : 0, late = i ? 0.35 : 0; cast.push({ name, x: side, y: q.y - late * (tall ? 3.6 : 1.6) - (two && tall ? 0.5 : 0), ph: q.ph + i * 1.3, walk: q.walk || 0, atk: q.atk || 0, yaw: two ? -side * (tall ? 0.18 : 0.06) : 0, tilt: q.tilt || 0 }); });
    if (still) q.eye = end.eye; let shake = 0; if (!still) for (const [at, what, k] of s.beats) if (t >= at) shake += HARD[what] * k * Math.exp((at - t) * 7);
    return { cast, eye: two ? [q.eye[0], q.eye[1] + 0.1, q.eye[2] + 0.9] : q.eye, look: q.look, fov: q.fov + (two ? tall ? 14 : 8 : 0), roll: q.roll || 0, shake };
  }
  root.Reel = { SCENES, plan, pose };
})(typeof globalThis !== 'undefined' ? globalThis : this);
