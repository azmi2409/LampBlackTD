/* Lampblack: every fighter, machine and pump, made from a few primitives.
   One geometry per figure. Vertices carry a rig: pivot (aPv) and aK = (motion kind, level needed, trim amount, glow).
   Motion kinds: 1/2 legs, 3 spin on Z, 4 head lunge, 5 wing flap, 6 spring squash, 7 tail wave, 8 spin on Y, 9 pendulum, 10 nod. */
(function (root) {
  'use strict';
  const T = root.THREE;
  const INK = '#0d0b10';
  // Parts in these colors, and all level trim, are metal: brushed, scratched and shinier than skin and cloth.
  const METAL = new Set(['#3d3a40', '#26232a', '#55525a', '#57525a', '#4b464f', '#6d6a70', '#8d8a8c', '#a9a6a4', '#cfc9d4', '#d9d6cf', '#a03a30', '#c9a24a', '#8a6a4a', '#5a4a5e', '#6d5a70', '#5a2f36']);

  class Build {
    constructor() { this.pos = []; this.nor = []; this.col = []; this.sm = []; this.pv = []; this.k = []; this.mt = []; this.idx = []; }
    add(g, color, o = {}) {
      const m = new T.Matrix4().compose(new T.Vector3(...(o.p || [0, 0, 0])), new T.Quaternion().setFromEuler(new T.Euler(...(o.r || [0, 0, 0]))),
        typeof o.s === 'number' ? new T.Vector3(o.s, o.s, o.s) : new T.Vector3(...(o.s || [1, 1, 1])));
      g = g.clone().applyMatrix4(m);
      const P = g.attributes.position, N = g.attributes.normal, base = this.pos.length / 3, c = new T.Color(color), pv = o.pv || o.p || [0, 0, 0], mt = o.mt != null ? o.mt : o.trim || METAL.has(color) ? 1 : 0;
      const sums = new Map(), key = i => [P.getX(i), P.getY(i), P.getZ(i)].map(v => Math.round(v * 500)).join();
      for (let i = 0; i < P.count; i++) { const k = key(i), s = sums.get(k) || [0, 0, 0]; s[0] += N.getX(i); s[1] += N.getY(i); s[2] += N.getZ(i); sums.set(k, s); }
      for (let i = 0; i < P.count; i++) {
        this.pos.push(P.getX(i), P.getY(i), P.getZ(i)); this.nor.push(N.getX(i), N.getY(i), N.getZ(i));
        const s = sums.get(key(i)), l = Math.hypot(...s) || 1; this.sm.push(s[0] / l, s[1] / l, s[2] / l);
        const sh = o.shade ? 1 - o.shade * (0.5 - N.getY(i) * 0.5) : 1;
        this.col.push(c.r * sh, c.g * sh, c.b * sh); this.pv.push(pv[0], pv[1], pv[2]); this.k.push(o.k || 0, o.lv || 0, o.trim || 0, o.glow || 0); this.mt.push(mt);
      }
      const I = g.index; if (I) for (let i = 0; i < I.count; i++) this.idx.push(base + I.getX(i)); else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
      return this;
    }
    both(g, color, o) { // the same part on the left and the right
      const f = a => a && [-a[0], a[1], a[2]];
      this.add(g, color, o);
      return this.add(g, color, Object.assign({}, o, { p: f(o.p), pv: f(o.pv), r: o.r && [o.r[0], -o.r[1], -o.r[2]], k: o.k === 1 ? 2 : o.k === 2 ? 1 : o.k }));
    }
    geo() {
      const g = new T.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new T.Float32BufferAttribute(a, s));
      f('position', this.pos, 3); f('normal', this.nor, 3); f('color', this.col, 3); f('aSm', this.sm, 3); f('aPv', this.pv, 3); f('aK', this.k, 4); f('aMt', this.mt, 1);
      g.setIndex(this.idx); return g;
    }
  }
  const sph = (r, a = 12, b = 8) => new T.SphereGeometry(r, a, b);
  const dome = (r, a = 14, b = 5) => new T.SphereGeometry(r, a, b, 0, Math.PI * 2, 0, Math.PI / 2);
  const cyl = (a, b, h, n = 10) => new T.CylinderGeometry(a, b, h, n);
  const cone = (r, h, n = 9) => new T.ConeGeometry(r, h, n);
  const box = (x, y, z) => new T.BoxGeometry(x, y, z);
  const tor = (r, t, arc = Math.PI * 2, n = 14) => new T.TorusGeometry(r, t, 5, n, arc);
  const lathe = (pts, n = 14) => new T.LatheGeometry((pts[0][1] > pts[pts.length - 1][1] ? pts.slice().reverse() : pts).map(p => new T.Vector2(p[0], p[1])), n);

  const bone = '#e9dfca', iron = '#3d3a40', dark = '#26232a';
  const leg = (b, c, x, h, r, foot) => b.both(cyl(r, r * 1.15, h, 7), c, { p: [x, h / 2, 0], pv: [x, h, 0], k: 1 }).both(box(r * 2.4, 0.07, r * 3.6), foot || dark, { p: [x, 0.035, r * 0.8], pv: [x, h, 0], k: 1 });
  const ARM = [0, 0.62, 0]; // attack pivot, about shoulder height

  /* Each people is one body with its own proportions. Gear for the six jobs is built on top.
     hands: where the right hand holds a tool; top: crown of the head; back: a spot between the shoulders. */
  const BODY = {
    kiln(b) { // foundry orcs: low, wide, clay skin, a small furnace strapped to the back
      leg(b, '#4a3a35', 0.19, 0.24, 0.1); const skin = '#c27050';
      b.add(sph(0.37, 13, 9), skin, { p: [0, 0.52, 0], s: [1.12, 0.92, 0.85], shade: 0.35 }).add(box(0.44, 0.44, 0.08), '#5b463c', { p: [0, 0.42, 0.29], r: [-0.1, 0, 0], shade: 0.2 });
      b.add(sph(0.2, 11, 8), skin, { p: [0, 0.82, 0.22], s: [1.05, 0.85, 1] }).add(box(0.3, 0.13, 0.2), '#a85a40', { p: [0, 0.73, 0.3] }).add(box(0.36, 0.05, 0.1), '#8d4a36', { p: [0, 0.9, 0.36] });
      b.add(box(0.2, 0.035, 0.03), bone, { p: [0, 0.795, 0.395] });
      b.both(sph(0.035, 6, 5), '#ffd98a', { p: [0.085, 0.86, 0.4], glow: 1 });
      b.add(cyl(0.2, 0.23, 0.42, 10), iron, { p: [0, 0.68, -0.33], shade: 0.2 }).add(cyl(0.08, 0.1, 0.42, 8), '#57525a', { p: [0.08, 1.06, -0.36] }).add(cyl(0.07, 0.07, 0.03, 8), '#ff8a3c', { p: [0.08, 1.275, -0.36], glow: 1 }).add(box(0.2, 0.12, 0.03), '#ff8a3c', { p: [0, 0.62, -0.555], glow: 1 });
      b.both(cyl(0.085, 0.1, 0.44, 8), skin, { p: [0.44, 0.5, 0.06], r: [-0.25, 0, 0.18] }).both(sph(0.11, 8, 6), '#4a3a35', { p: [0.48, 0.27, 0.12] });
      return { h: 0.46, y: 0.42, z: 0.2, top: 0.98, c: '#ff8a3c', c2: iron, wood: '#5b463c' };
    },
    glass(b) { // glassmaker elves: tall and narrow, blank mirror mask, coat hung with panes
      leg(b, '#33423c', 0.09, 0.42, 0.05, '#1f2a26');
      b.add(lathe([[0.27, 0], [0.2, 0.22], [0.13, 0.46], [0.17, 0.62], [0.06, 0.72]], 10), '#5c7d6b', { p: [0, 0.36, 0], s: [1, 1, 0.8], shade: 0.35 });
      b.add(cyl(0.045, 0.055, 0.14, 7), '#e8dcc6', { p: [0, 1.1, 0] }).add(sph(0.14, 11, 9), '#e8dcc6', { p: [0, 1.25, 0.02], s: [0.85, 1.2, 0.95] }).add(sph(0.125, 10, 8), '#d9ecb0', { p: [0, 1.25, 0.065], s: [0.82, 1.1, 0.75], glow: 0.7 });
      b.add(box(0.012, 0.24, 0.02), '#3f5a4e', { p: [0, 1.25, 0.155] }).both(cone(0.04, 0.16, 5), '#e8dcc6', { p: [0.13, 1.29, -0.05], r: [-0.9, 0, -0.75], s: [1, 1, 0.5] });
      for (const [x, y, z, a, h] of [[0.2, 0.98, -0.1, 0.55, 0.3], [0.13, 0.82, -0.2, 0.25, 0.42], [0.24, 0.62, -0.1, 0.3, 0.34]]) b.both(cone(0.075, h, 4), '#b7d05a', { p: [x, y - 0.05, z], r: [-0.35, 0, Math.PI - a], s: [1, 1, 0.25], glow: 0.55 });
      b.both(cyl(0.035, 0.03, 0.46, 6), '#3f5a4e', { p: [0.22, 0.78, 0.1], r: [-0.6, 0, 0.18] }).both(sph(0.045, 6, 5), '#e8dcc6', { p: [0.25, 0.6, 0.22] });
      return { h: 0.25, y: 0.66, z: 0.24, top: 1.42, c: '#cfe86a', c2: '#3f5a4e', wood: '#6f7f6a' };
    },
    night(b) { // tram crews: long rubber coat, breathing mask, one lamp on the cap, striped sash
      leg(b, '#33363f', 0.12, 0.34, 0.075); const coat = '#7d8894';
      b.add(lathe([[0.29, 0], [0.24, 0.2], [0.23, 0.42], [0.1, 0.52]], 12), coat, { p: [0, 0.3, 0], s: [1, 1, 0.85], shade: 0.35 }).add(tor(0.262, 0.035, Math.PI * 2, 14), '#efb73a', { p: [0, 0.4, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.85, 1], glow: 0.35 }).add(box(0.08, 0.5, 0.03), '#efb73a', { p: [0, 0.6, 0.19], r: [0, 0, 0.65], glow: 0.35 });
      b.add(sph(0.17, 12, 9), '#4a4038', { p: [0, 0.96, 0.03], shade: 0.2 }).add(cyl(0.065, 0.085, 0.12, 9), dark, { p: [0, 0.9, 0.2], r: [Math.PI / 2, 0, 0] }).both(cyl(0.055, 0.055, 0.04, 9), '#a8dbe0', { p: [0.075, 1.0, 0.17], r: [Math.PI / 2, 0, 0], glow: 0.7 });
      b.add(cyl(0.17, 0.19, 0.1, 12), '#8c3a33', { p: [0, 1.11, 0.02] }).add(cyl(0.2, 0.2, 0.025, 12), dark, { p: [0, 1.06, 0.07] }).add(sph(0.05, 8, 6), '#fff3c4', { p: [0, 1.12, 0.21], glow: 1 });
      b.both(cyl(0.06, 0.065, 0.36, 7), coat, { p: [0.29, 0.62, 0.08], r: [-0.4, 0, 0.2] }).both(sph(0.065, 7, 5), '#efb73a', { p: [0.33, 0.45, 0.17] }).add(box(0.2, 0.17, 0.09), '#7a5236', { p: [-0.24, 0.42, -0.14], r: [0, 0.4, 0] });
      return { h: 0.33, y: 0.48, z: 0.2, top: 1.18, c: '#ffd35a', c2: '#8c3a33', wood: '#7a5236' };
    },
    due(b) { // the dead who owe: bent bones dipped in wax, a candle where the heart was, bills pinned on
      leg(b, '#b9ab8d', 0.12, 0.34, 0.042, '#8d7f66'); const o = '#d8cbaa';
      b.add(cyl(0.035, 0.05, 0.42, 6), o, { p: [0, 0.52, -0.08], r: [0.35, 0, 0] }).add(sph(0.13, 8, 6), '#b9ab8d', { p: [0, 0.36, -0.05], s: [1.1, 0.6, 0.8] });
      for (const [y, r] of [[0.5, 0.17], [0.6, 0.2], [0.7, 0.19]]) b.add(tor(r, 0.03, Math.PI * 2, 12), o, { p: [0, y, 0.02], r: [Math.PI / 2 + 0.25, 0, 0], s: [1.1, 0.85, 1] });
      b.add(cyl(0.05, 0.055, 0.14, 7), '#f3e8d0', { p: [0, 0.54, 0.02] }).add(cone(0.05, 0.15, 7), '#ff86a8', { p: [0, 0.68, 0.02], glow: 1 });
      b.add(sph(0.16, 11, 8), o, { p: [0, 0.94, 0.14], s: [0.95, 0.95, 1.05], shade: 0.25 }).add(box(0.17, 0.08, 0.13), '#c4b592', { p: [0, 0.81, 0.21] }).both(sph(0.05, 7, 5), dark, { p: [0.065, 0.94, 0.27] }).both(sph(0.026, 6, 4), '#ff86a8', { p: [0.065, 0.94, 0.305], glow: 1 });
      b.add(sph(0.13, 9, 6), '#8f4a62', { p: [0, 1.05, 0.11], s: [1.05, 0.5, 1.05] }).both(cyl(0.018, 0.01, 0.12, 5), '#8f4a62', { p: [0.11, 0.99, 0.17] });
      b.both(cyl(0.032, 0.028, 0.44, 6), o, { p: [0.27, 0.6, 0.08], r: [-0.45, 0, 0.16] }).both(sph(0.05, 6, 5), '#b9ab8d', { p: [0.3, 0.4, 0.18] });
      for (const [x, y, z, a] of [[0.15, 0.52, 0.2, 0.2], [-0.13, 0.62, 0.2, -0.3], [0.02, 0.6, -0.22, 0.1]]) b.add(box(0.13, 0.2, 0.012), '#f3ead2', { p: [x, y, z], r: [0, 0, a] }).add(box(0.08, 0.03, 0.016), '#b8324a', { p: [x, y - 0.05, z + (z > 0 ? 0.002 : -0.002)], r: [0, 0, a] });
      return { h: 0.3, y: 0.42, z: 0.2, top: 1.1, c: '#ff86a8', c2: '#8f4a62', wood: '#6b5240' };
    }
  };
  const hold = (b, B, g, c, p, r, o = {}) => b.add(g, c, Object.assign({ p, r, k: 4, pv: ARM }, o)); // a part that moves with the attack
  const GEAR = {
    guard(b, B, who) {
      const z = 0.5, y = who === 'glass' ? 0.66 : 0.5;
      if (who === 'kiln') { hold(b, B, box(0.66, 0.66, 0.07), '#4b464f', [0, y, z]); for (let i = -2; i <= 2; i++) hold(b, B, box(0.06, 0.5, 0.04), '#ff8a3c', [i * 0.115, y, z + 0.035], null, { glow: 0.9 }); hold(b, B, box(0.72, 0.1, 0.1), '#fff', [0, y + 0.32, z], null, { trim: 1 }); }
      if (who === 'glass') { hold(b, B, box(0.52, 1.02, 0.03), '#a9cf7a', [0, y, z], null, { glow: 0.45 }); for (const x of [-0.27, 0.27]) hold(b, B, box(0.05, 1.08, 0.07), '#fff', [x, y, z], null, { trim: 1 }); hold(b, B, box(0.55, 0.04, 0.06), '#3f5a4e', [0, y + 0.12, z]); hold(b, B, box(0.025, 0.5, 0.045), '#eefad0', [0.08, y - 0.18, z + 0.01], [0, 0, 0.5], { glow: 0.8 }); }
      if (who === 'night') { hold(b, B, box(0.58, 0.86, 0.07), '#8c3a33', [0, y, z]); hold(b, B, box(0.4, 0.28, 0.08), '#a8dbe0', [0, y + 0.2, z + 0.005], null, { glow: 0.4 }); for (let i = 0; i < 4; i++) hold(b, B, box(0.09, 0.13, 0.08), i % 2 ? dark : '#efb73a', [-0.2 + i * 0.133, y - 0.22, z + 0.005]); hold(b, B, box(0.62, 0.07, 0.1), '#fff', [0, y + 0.44, z], null, { trim: 1 }); }
      if (who === 'due') { hold(b, B, box(0.5, 0.42, 0.06), '#6b5240', [0, y + 0.16, z]); hold(b, B, box(0.36, 0.46, 0.06), '#5c4636', [0, y - 0.22, z]); hold(b, B, box(0.52, 0.05, 0.08), '#fff', [0, y + 0.37, z], null, { trim: 1 }); hold(b, B, box(0.2, 0.27, 0.07), '#f3ead2', [0.02, y + 0.12, z + 0.01], [0, 0, 0.12]); hold(b, B, box(0.11, 0.05, 0.075), '#b8324a', [0.03, y + 0.04, z + 0.015], [0, 0, 0.12]); }
    },
    blade(b, B, who) {
      for (const s of [-1, 1]) { const x = B.h * s, y = B.y;
        if (who === 'kiln') { hold(b, B, cyl(0.03, 0.03, 0.4, 6), '#fff', [x, y, 0.42], [1.57, 0, 0], { trim: 1 }); hold(b, B, tor(0.1, 0.03, 3.6, 10), '#fff', [x, y + 0.02, 0.66], [0, 1.57, 0], { trim: 1 }); }
        if (who === 'glass') hold(b, B, cone(0.065, 0.66, 4), '#dff59a', [x, y, 0.56], [1.5, 0, 0], { s: [1, 1, 0.35], glow: 0.7 });
        if (who === 'night') { hold(b, B, cyl(0.026, 0.026, 0.56, 6), '#fff', [x, y, 0.48], [1.45, 0, 0], { trim: 1 }); hold(b, B, box(0.05, 0.12, 0.05), '#fff', [x, y - 0.03, 0.76], [0.4, 0, 0], { trim: 1 }); }
        if (who === 'due') { hold(b, B, box(0.025, 0.17, 0.52), '#fff', [x, y + 0.03, 0.5], [-0.12, 0, 0], { trim: 1 }); hold(b, B, box(0.05, 0.05, 0.14), B.wood, [x, y, 0.2]); } }
    },
    gun(b, B, who) {
      const y = who === 'glass' ? 0.8 : 0.66, x = who === 'glass' ? 0.12 : 0.2;
      if (who === 'kiln') { hold(b, B, cyl(0.13, 0.1, 0.66, 9), '#fff', [x, y, 0.4], [1.57, 0, 0], { trim: 1 }); hold(b, B, cyl(0.09, 0.09, 0.03, 9), '#ff8a3c', [x, y, 0.735], [1.57, 0, 0], { glow: 1 }); hold(b, B, sph(0.13, 8, 6), iron, [x, y + 0.04, 0.08]); }
      if (who === 'glass') { hold(b, B, cyl(0.025, 0.035, 0.9, 6), '#fff', [x, y, 0.45], [1.57, 0, 0], { trim: 1 }); hold(b, B, cyl(0.16, 0.16, 0.025, 14), '#dff59a', [x, y, 0.72], [1.57, 0, 0], { glow: 0.7 }); hold(b, B, tor(0.16, 0.022, Math.PI * 2, 14), '#3f5a4e', [x, y, 0.72]); }
      if (who === 'night') { hold(b, B, cyl(0.075, 0.06, 0.5, 8), '#fff', [x, y, 0.4], [1.57, 0, 0], { trim: 1 }); hold(b, B, box(0.08, 0.2, 0.1), '#7a5236', [x, y - 0.1, 0.2], [0.3, 0, 0]); hold(b, B, sph(0.06, 7, 5), '#ff6a4a', [x, y, 0.66], null, { glow: 1 }); }
      if (who === 'due') { hold(b, B, box(0.3, 0.2, 0.28), '#4b464f', [x - 0.05, y, 0.3]); hold(b, B, cyl(0.12, 0.12, 0.34, 10), '#fff', [x - 0.05, y + 0.12, 0.3], [0, 0, 1.57], { trim: 1 }); for (const q of [-0.08, 0, 0.08]) hold(b, B, cyl(0.02, 0.012, 0.3, 5), '#cfc9d4', [x - 0.05 + q, y - 0.03, 0.55], [1.57, 0, 0]); }
    },
    burst(b, B, who) {
      if (who === 'kiln') { b.both(sph(0.2, 9, 6), '#7a4a38', { p: [0.36, 0.86, -0.22], s: [0.7, 1.1, 0.9], pv: [0.2, 0.7, -0.2], k: 5 }); hold(b, B, cone(0.2, 0.42, 10), '#fff', [0, 0.55, 0.56], [-1.57, 0, 0], { trim: 1 }); hold(b, B, cyl(0.16, 0.16, 0.02, 10), '#ff8a3c', [0, 0.55, 0.77], [1.57, 0, 0], { glow: 1 }); }
      if (who === 'glass') for (let i = 0; i < 3; i++) { const a = i * 2.094; b.add(dome(0.13 - i * 0.015, 10, 4), '#dff59a', { p: [Math.cos(a) * 0.46, 1.02 + i * 0.1, Math.sin(a) * 0.46], r: [Math.PI, 0, 0], pv: [0, 1, 0], k: 8, glow: 0.65 }).add(tor(0.13 - i * 0.015, 0.018, Math.PI * 2, 10), '#fff', { p: [Math.cos(a) * 0.46, 1.02 + i * 0.1, Math.sin(a) * 0.46], r: [1.57, 0, 0], pv: [0, 1, 0], k: 8, trim: 1 }); }
      if (who === 'night') { b.add(cyl(0.03, 0.035, 0.7, 6), iron, { p: [0, 1.0, -0.22] }).both(cone(0.17, 0.3, 10), '#fff', { p: [0.16, 1.42, -0.22], r: [0, 0, 1.57], pv: [0, 1.42, -0.22], k: 8, trim: 1 }).add(sph(0.1, 8, 6), '#ff6a4a', { p: [0, 1.42, -0.22], glow: 1 }); hold(b, B, tor(0.09, 0.025, Math.PI * 2, 9), '#efb73a', [0.3, 0.5, 0.3]); }
      if (who === 'due') { hold(b, B, lathe([[0.02, 0.32], [0.1, 0.3], [0.13, 0.14], [0.21, 0], [0.18, -0.01]], 12), '#fff', [0.26, 0.42, 0.42], null, { trim: 1 }); hold(b, B, sph(0.055, 7, 5), '#ff86a8', [0.26, 0.4, 0.42], null, { glow: 1 }); hold(b, B, cyl(0.035, 0.035, 0.16, 6), B.wood, [0.26, 0.8, 0.42]); }
    },
    mender(b, B, who) {
      if (who === 'kiln') { hold(b, B, cyl(0.16, 0.2, 0.32, 11), '#fff', [0, 0.52, 0.48], null, { trim: 1 }); hold(b, B, cyl(0.03, 0.045, 0.2, 6), '#fff', [0.2, 0.56, 0.52], [0, 0, -0.9], { trim: 1 }); b.add(sph(0.07, 7, 5), '#d8f0c0', { p: [0, 0.76, 0.48], glow: 0.9 }).both(cyl(0.05, 0.035, 0.08, 7), bone, { p: [0.4, 0.84, -0.2] }); }
      if (who === 'glass') { hold(b, B, cyl(0.02, 0.02, 0.9, 6), '#6f7f6a', [0.28, 0.7, 0.24]); hold(b, B, sph(0.12, 9, 7), '#a6f0a0', [0.28, 1.2, 0.24], null, { glow: 1 }); for (const a of [-0.6, 0.6]) hold(b, B, cone(0.05, 0.24, 4), '#fff', [0.28 + a * 0.2, 1.06, 0.24], [0, 0, -a], { s: [1, 1, 0.4], trim: 1 }); }
      if (who === 'night') { hold(b, B, box(0.36, 0.25, 0.2), '#e9e2d2', [0, 0.46, 0.4]); hold(b, B, box(0.38, 0.05, 0.22), '#fff', [0, 0.6, 0.4], null, { trim: 1 }); hold(b, B, sph(0.075, 8, 6), '#a6f0a0', [0, 0.46, 0.5], null, { glow: 1 }); b.add(cyl(0.09, 0.09, 0.36, 9), '#a6f0a0', { p: [0, 0.68, -0.25], glow: 0.55 }); }
      if (who === 'due') { for (const [x, h] of [[-0.1, 0.16], [0, 0.24], [0.1, 0.13]]) b.add(cyl(0.035, 0.04, h, 7), '#f3e8d0', { p: [x, 1.08 + h / 2, 0.08] }).add(cone(0.035, 0.11, 6), '#c8f59a', { p: [x, 1.13 + h, 0.08], glow: 1 }); hold(b, B, cyl(0.13, 0.08, 0.14, 10), '#fff', [0.18, 0.44, 0.38], null, { trim: 1 }); hold(b, B, cyl(0.11, 0.11, 0.02, 10), '#f3e8d0', [0.18, 0.51, 0.38], null, { glow: 0.6 }); }
    },
    breaker(b, B, who) {
      if (who === 'kiln') { hold(b, B, cyl(0.04, 0.045, 0.95, 7), B.wood, [0.42, 0.72, 0.3], [0.5, 0, 0]); hold(b, B, cyl(0.17, 0.17, 0.5, 10), '#fff', [0.42, 1.14, 0.53], [0, 0, 1.57], { trim: 1 }); hold(b, B, cyl(0.12, 0.12, 0.52, 10), '#ff8a3c', [0.42, 1.14, 0.53], [0, 0, 1.57], { glow: 0.9 }); }
      if (who === 'glass') { hold(b, B, cyl(0.028, 0.028, 1.3, 6), '#3f5a4e', [0.26, 0.8, 0.36], [1.0, 0, 0]); hold(b, B, cone(0.13, 0.8, 4), '#dff59a', [0.26, 1.2, 1.0], [1.0, 0, 0], { s: [0.3, 1, 1], glow: 0.7 }); hold(b, B, tor(0.1, 0.03, Math.PI * 2, 9), '#fff', [0.26, 1.02, 0.7], [1.0, 0, 0], { trim: 1 }); }
      if (who === 'night') { hold(b, B, box(0.24, 0.26, 0.42), '#efb73a', [0.1, 0.56, 0.4], null, { shade: 0.2 }); hold(b, B, cone(0.12, 0.56, 8), '#fff', [0.1, 0.56, 0.86], [1.57, 0, 0], { trim: 1 }); hold(b, B, cyl(0.1, 0.12, 0.14, 8), iron, [0.1, 0.56, 0.6], [1.57, 0, 0]); b.add(cyl(0.11, 0.11, 0.4, 9), '#8c3a33', { p: [0, 0.7, -0.27] }); }
      if (who === 'due') { hold(b, B, cyl(0.032, 0.036, 1.0, 6), B.wood, [0.32, 0.7, 0.36], [0.75, 0, 0]); hold(b, B, box(0.32, 0.4, 0.05), '#fff', [0.32, 1.12, 0.76], [0.75, 0, 0], { trim: 1 }); b.add(tor(0.23, 0.035, Math.PI * 2, 12), iron, { p: [0, 0.6, 0.02], r: [0.7, 0, 0] }); }
    }
  };
  // Ranks add harness, signal lamp, shoulder plates, then a crown; all share the figure's draw call.
  function rank(b, B, who) {
    const w = who === 'kiln' ? 0.42 : who === 'glass' ? 0.2 : who === 'night' ? 0.27 : 0.2, y = who === 'glass' ? 0.72 : who === 'kiln' ? 0.44 : 0.5;
    b.add(tor(w, 0.04, Math.PI * 2, 14), '#fff', { p: [0, y, 0], r: [1.57, 0, 0], s: [1, 0.85, 1], lv: 2, trim: 1 }).add(box(0.09, 0.13, 0.05), '#fff', { p: [0, B.top - 0.02, who === 'due' ? 0.24 : 0.16], lv: 2, trim: 1 });
    b.add(cyl(0.022, 0.022, 0.95, 5), '#fff', { p: [-0.2, B.top + 0.02, -0.28], r: [-0.12, 0, 0.1], lv: 3, trim: 1 }).add(box(0.19, 0.24, 0.19), B.c, { p: [-0.25, B.top + 0.5, -0.34], lv: 3, glow: 1 }).add(cone(0.18, 0.12, 4), '#fff', { p: [-0.25, B.top + 0.68, -0.34], r: [0, 0.785, 0], lv: 3, trim: 1 }).add(box(0.24, 0.04, 0.24), '#fff', { p: [-0.25, B.top + 0.37, -0.34], lv: 3, trim: 1 });
    b.both(box(0.22, 0.1, 0.3), '#fff', { p: [w + 0.06, B.top - 0.36, 0], r: [0, 0, -0.18], lv: 4, trim: 1 });
    b.add(tor(0.22, 0.035, Math.PI * 2, 10), '#fff', { p: [0, B.top + 0.09, 0], r: [1.57, 0, 0], lv: 5, trim: 1 });
    for (let i = 0; i < 3; i++) b.add(cone(0.055, 0.19, 4), '#fff', { p: [(i - 1) * 0.16, B.top + 0.19, 0], lv: 5, trim: 1, glow: 0.3 });
  }

  const RED = '#ff3b30', SHELL = '#d9d6cf', SHELL2 = '#a9a6a4', JOINT = '#2b2a30';
  const scan = (b, p, w, h, o) => b.add(box(w, h, 0.03), RED, Object.assign({ p, glow: 1 }, o)); // the red slit every collection machine looks through
  const stripe = (b, p, w, n, o = {}) => { for (let i = 0; i < n; i++) b.add(box(w / n * 0.52, 0.09, 0.02), '#b8324a', Object.assign({ p: [p[0] - w / 2 + (i + 0.5) * w / n, p[1], p[2]], r: [0, 0, 0.5] }, o)); };

  const MODELS = {
    tick(b) { // a cash drawer on six pins
      for (const z of [-0.16, 0, 0.16]) b.both(box(0.2, 0.035, 0.035), JOINT, { p: [0.25, 0.1, z], r: [0, 0, -0.6], pv: [0.16, 0.16, z], k: z ? 1 : 2 });
      b.add(box(0.36, 0.2, 0.44), SHELL, { p: [0, 0.23, 0], shade: 0.35 }).add(box(0.3, 0.12, 0.2), SHELL2, { p: [0, 0.2, 0.2], k: 4, pv: [0, 0.2, 0] }); scan(b, [0, 0.27, 0.235], 0.26, 0.06);
      b.add(cyl(0.012, 0.012, 0.2, 4), JOINT, { p: [0.12, 0.42, -0.14] }).add(sph(0.03, 5, 4), RED, { p: [0.12, 0.53, -0.14], glow: 1 });
    },
    runner(b) { // delivers the writ: one big wheel, a letterbox body, a paper tongue
      b.add(tor(0.23, 0.07, Math.PI * 2, 14), JOINT, { p: [0, 0.3, 0], r: [0, 1.57, 0] }).add(box(0.05, 0.4, 0.06), SHELL2, { p: [0, 0.3, 0], pv: [0, 0.3, 0], r: [0.6, 0, 0] }).both(box(0.05, 0.5, 0.08), SHELL2, { p: [0.13, 0.48, 0] });
      b.add(box(0.36, 0.44, 0.28), SHELL, { p: [0, 0.86, 0], shade: 0.3 }).add(dome(0.18, 10, 4), SHELL2, { p: [0, 1.08, 0], s: [1, 0.6, 0.8] }); scan(b, [0, 0.98, 0.15], 0.28, 0.07); b.add(box(0.2, 0.3, 0.015), '#f3ead2', { p: [0, 0.7, 0.2], r: [0.35, 0, 0], k: 4, pv: [0, 0.8, 0.1] }).add(box(0.1, 0.04, 0.02), '#b8324a', { p: [0, 0.64, 0.225], r: [0.35, 0, 0], k: 4, pv: [0, 0.8, 0.1] });
      b.both(cyl(0.025, 0.02, 0.34, 5), JOINT, { p: [0.24, 0.78, 0.14], r: [1.1, 0, 0.2], k: 4, pv: [0.2, 0.9, 0] });
    },
    eye(b) { // a flying lens between two rotors
      b.add(sph(0.22, 12, 9), SHELL, { p: [0, 0.6, 0], shade: 0.3 }).add(cyl(0.15, 0.13, 0.1, 12), JOINT, { p: [0, 0.57, 0.18], r: [1.57 + 0.3, 0, 0] }).add(sph(0.11, 10, 7), RED, { p: [0, 0.55, 0.23], glow: 1 });
      b.both(box(0.3, 0.05, 0.07), SHELL2, { p: [0.33, 0.66, 0] }).both(tor(0.2, 0.025, Math.PI * 2, 14), SHELL2, { p: [0.52, 0.68, 0], r: [1.57, 0, 0] }).both(box(0.36, 0.015, 0.05), JOINT, { p: [0.52, 0.7, 0], k: 8, pv: [0.52, 0.7, 0] }).add(box(0.05, 0.1, 0.34), SHELL2, { p: [0, 0.66, -0.3] }).add(box(0.24, 0.16, 0.03), SHELL, { p: [0, 0.72, -0.46] });
    },
    shutter(b) { // a walking shopfront: ribbed roller shutter for a shell
      b.both(cyl(0.08, 0.11, 0.2, 7), JOINT, { p: [0.24, 0.1, 0.18], pv: [0.24, 0.22, 0.18], k: 1 }).both(cyl(0.08, 0.11, 0.2, 7), JOINT, { p: [0.24, 0.1, -0.2], pv: [0.24, 0.22, -0.2], k: 2 });
      for (let i = 0; i < 7; i++) { const a = -0.25 + i * 0.36; b.add(box(0.78, 0.15, 0.09), i % 2 ? '#8d8a8c' : '#a9a6a4', { p: [0, 0.24 + Math.sin(a) * 0.4, Math.cos(a) * 0.42], r: [-a, 0, 0] }); }
      b.both(cyl(0.4, 0.4, 0.05, 14), '#6d6a70', { p: [0.4, 0.3, 0], r: [0, 0, 1.57] }).add(box(0.6, 0.3, 0.5), '#55525a', { p: [0, 0.32, 0] }); scan(b, [0, 0.36, 0.475], 0.5, 0.06); stripe(b, [0, 0.21, 0.485], 0.6, 5);
    },
    stamp(b) { // three legs and a stamp press for a gun
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; b.add(cyl(0.035, 0.05, 0.5, 6), JOINT, { p: [Math.sin(a) * 0.28, 0.23, Math.cos(a) * 0.28], r: [Math.cos(a) * -0.6, 0, Math.sin(a) * 0.6], pv: [0, 0.44, 0], k: i ? 1 : 2 }); }
      b.add(box(0.44, 0.34, 0.44), SHELL, { p: [0, 0.6, -0.04], shade: 0.3 }); scan(b, [0, 0.68, 0.19], 0.34, 0.06); b.add(cyl(0.1, 0.1, 0.4, 10), '#55525a', { p: [0, 0.54, 0.34], r: [1.57, 0, 0], k: 4, pv: [0, 0.6, 0] }).add(box(0.28, 0.2, 0.09), '#b8324a', { p: [0, 0.54, 0.56], k: 4, pv: [0, 0.6, 0] }).add(cyl(0.12, 0.12, 0.46, 9), '#f3ead2', { p: [0, 0.84, -0.12], r: [0, 0, 1.57] });
    },
    bailiff(b) { // boss: a bank vault that walks
      b.both(box(0.34, 0.62, 0.5), JOINT, { p: [0.48, 0.32, 0], pv: [0.48, 0.7, 0], k: 1 }).both(box(0.44, 0.14, 0.72), '#55525a', { p: [0.48, 0.07, 0.06], pv: [0.48, 0.7, 0], k: 1 });
      b.add(box(1.5, 1.3, 1.1), '#8d8a8c', { p: [0, 1.25, -0.1], shade: 0.35 }).add(cyl(0.6, 0.6, 0.18, 22), SHELL, { p: [0, 1.25, 0.5], r: [1.57, 0, 0], shade: 0.2 }).add(tor(0.6, 0.07, Math.PI * 2, 22), '#55525a', { p: [0, 1.25, 0.56] });
      b.add(tor(0.27, 0.05, Math.PI * 2, 16), '#c9a24a', { p: [0, 1.25, 0.68], k: 3, pv: [0, 1.25, 0.68] }); for (let i = 0; i < 3; i++) b.add(box(0.66, 0.06, 0.06), '#c9a24a', { p: [0, 1.25, 0.68], r: [0, 0, i * 1.047], k: 3, pv: [0, 1.25, 0.68] });
      scan(b, [0, 1.76, 0.47], 1.1, 0.12); b.both(box(0.12, 0.12, 1.0), '#55525a', { p: [0.78, 0.78, -0.1] }); stripe(b, [0, 0.68, 0.47], 1.4, 9);
      b.both(cyl(0.13, 0.13, 0.8, 9), JOINT, { p: [0.95, 1.2, 0.3], r: [1.0, 0, 0], k: 4, pv: [0.9, 1.5, 0] }).both(box(0.36, 0.36, 0.42), '#b8324a', { p: [0.95, 0.98, 0.72], k: 4, pv: [0.9, 1.5, 0], shade: 0.2 }); b.both(cyl(0.08, 0.1, 0.4, 8), '#55525a', { p: [0.5, 2.05, -0.4] });
    },
    eviction(b) { // boss: a demolition claw on tracks with somebody's front door in its jaws
      b.both(box(0.36, 0.44, 1.5), JOINT, { p: [0.62, 0.24, -0.1] }); for (const z of [-0.6, -0.1, 0.4]) b.both(cyl(0.19, 0.19, 0.4, 12), '#6d6a70', { p: [0.62, 0.23, z], r: [0, 0, 1.57] });
      b.add(box(1.1, 0.24, 1.1), '#55525a', { p: [0, 0.6, -0.1] }).add(box(0.86, 0.9, 0.8), SHELL, { p: [0, 1.15, -0.3], shade: 0.3 }).add(box(0.94, 0.12, 0.9), '#b8324a', { p: [0, 1.65, -0.3] }); scan(b, [0, 1.36, 0.12], 0.7, 0.13); stripe(b, [0, 0.62, 0.46], 1.0, 7);
      b.add(box(0.2, 1.5, 0.24), '#c9a24a', { p: [0, 2.05, 0.1], r: [0.45, 0, 0], k: 4, pv: [0, 1.6, -0.2] }).add(box(0.17, 1.0, 0.2), '#c9a24a', { p: [0, 2.35, 0.85], r: [1.9, 0, 0], k: 4, pv: [0, 1.6, -0.2] });
      for (const s of [-1, 1]) for (const z of [-1, 1]) b.add(cone(0.12, 0.62, 5), '#55525a', { p: [s * 0.24, 1.75, 1.3 + z * 0.2], r: [Math.PI + z * 0.2, 0, s * -0.25], k: 4, pv: [0, 1.6, -0.2] });
      b.add(box(0.4, 0.62, 0.06), '#8a5a3a', { p: [0, 1.5, 1.3], r: [0.1, 0.2, 0.15], k: 4, pv: [0, 1.6, -0.2] }).add(sph(0.04, 6, 4), '#c9a24a', { p: [0.12, 1.48, 1.36], k: 4, pv: [0, 1.6, -0.2] }).add(cyl(0.09, 0.09, 0.7, 8), '#55525a', { p: [-0.3, 2.0, -0.55] });
    },
    auditor(b) { // final boss: a judge's bench on four stilts, a head of lenses, an abacus for ribs
      for (const [x, z] of [[1, 1], [1, -1]]) b.both(cyl(0.07, 0.12, 1.25, 7), JOINT, { p: [x * 0.62, 0.6, z * 0.5], r: [z * -0.18, 0, x * 0.18], pv: [x * 0.5, 1.2, z * 0.4], k: z > 0 ? 1 : 2 });
      b.add(box(1.5, 0.2, 1.2), '#5a2f36', { p: [0, 1.25, 0] }).add(box(1.3, 0.75, 0.95), '#7a3a44', { p: [0, 1.7, 0], shade: 0.35 }).add(box(1.45, 0.12, 1.1), '#5a2f36', { p: [0, 2.12, 0] });
      for (let r = 0; r < 3; r++) { b.add(cyl(0.018, 0.018, 1.1, 5), '#c9a24a', { p: [0, 1.5 + r * 0.2, 0.52], r: [0, 0, 1.57] }); for (let i = 0; i < 6; i++) b.add(sph(0.075, 7, 5), i < 3 + r ? RED : bone, { p: [-0.44 + i * 0.16 + (i > 2 ? 0.1 : 0), 1.5 + r * 0.2, 0.52], glow: i < 3 + r ? 0.8 : 0 }); }
      b.add(cyl(0.16, 0.22, 0.4, 9), JOINT, { p: [0, 2.35, 0] }).add(box(0.8, 0.62, 0.6), SHELL, { p: [0, 2.8, 0], shade: 0.3 }); for (const [x, y, r] of [[-0.22, 2.9, 0.15], [0.2, 2.92, 0.11], [0.02, 2.68, 0.09], [0.28, 2.7, 0.07], [-0.26, 2.66, 0.06]]) b.add(cyl(r * 1.25, r * 1.25, 0.12, 12), JOINT, { p: [x, y, 0.32], r: [1.57, 0, 0] }).add(sph(r, 9, 6), RED, { p: [x, y, 0.37], s: [1, 1, 0.5], glow: 1 });
      b.add(cyl(0.5, 0.42, 0.16, 6), '#3a2a30', { p: [0, 3.18, 0] }).both(box(0.12, 0.7, 0.12), JOINT, { p: [0.92, 1.85, 0.3], r: [-0.9, 0, 0], k: 4, pv: [0.85, 2.0, 0] }).both(cyl(0.17, 0.17, 0.42, 9), '#5a2f36', { p: [0.92, 1.68, 0.72], r: [0, 0, 1.57], k: 4, pv: [0.85, 2.0, 0] }).both(box(0.05, 0.5, 0.3), RED, { p: [0.45, 3.2, -0.1], r: [0, 0, -0.35], k: 8, pv: [0, 3.2, 0], glow: 0.8 });
    },
    bat(b) { // outlaws for hire
      b.add(sph(0.19, 10, 8), '#5a4a5e', { p: [0, 0.62, 0], s: [0.9, 1.1, 1], shade: 0.3 }).add(sph(0.15, 9, 7), '#6d5a70', { p: [0, 0.82, 0.12] }).both(cone(0.06, 0.2, 5), '#5a4a5e', { p: [0.09, 0.99, 0.08], r: [0, 0, -0.2] }).both(cyl(0.055, 0.055, 0.05, 9), '#ffd35a', { p: [0.065, 0.84, 0.24], r: [1.57, 0, 0], glow: 0.9 });
      b.both(box(0.5, 0.025, 0.34), '#4a3c4e', { p: [0.4, 0.72, -0.02], pv: [0.14, 0.72, 0], k: 5 }).both(cone(0.17, 0.3, 3), '#6d5a70', { p: [0.7, 0.72, -0.12], r: [-1.57, 0, 0], s: [1, 1, 0.15], pv: [0.14, 0.72, 0], k: 5 }).add(box(0.24, 0.06, 0.2), '#fff', { p: [0, 0.72, 0.02], trim: 1 });
    },
    hog(b) {
      b.both(cyl(0.07, 0.08, 0.24, 7), '#4a3a36', { p: [0.2, 0.12, 0.24], pv: [0.2, 0.26, 0.24], k: 1 }).both(cyl(0.07, 0.08, 0.24, 7), '#4a3a36', { p: [0.2, 0.12, -0.24], pv: [0.2, 0.26, -0.24], k: 2 });
      b.add(sph(0.36, 12, 8), '#94685a', { p: [0, 0.5, -0.05], s: [0.9, 0.85, 1.25], shade: 0.35 }).add(sph(0.21, 10, 8), '#a87868', { p: [0, 0.52, 0.42] }).add(cyl(0.1, 0.1, 0.1, 9), '#c98f7c', { p: [0, 0.48, 0.63], r: [1.57, 0, 0] }).both(sph(0.035, 6, 5), '#ffd35a', { p: [0.1, 0.62, 0.58], glow: 1 });
      b.add(box(0.74, 0.4, 0.07), '#55525a', { p: [0, 0.34, 0.76], r: [-0.25, 0, 0], k: 4 }); for (let i = -1; i < 2; i++) b.add(box(0.1, 0.42, 0.08), '#fff', { p: [i * 0.25, 0.34, 0.765], r: [-0.25, 0, 0], k: 4, trim: 1 }); b.add(box(0.5, 0.06, 0.5), '#fff', { p: [0, 0.82, -0.1], trim: 1 });
    },
    rat(b) {
      b.both(sph(0.09, 7, 5), '#5f5148', { p: [0.15, 0.08, 0.12], s: [0.8, 0.8, 1.5], pv: [0.15, 0.2, 0.1], k: 1 }).both(sph(0.09, 7, 5), '#5f5148', { p: [0.15, 0.08, -0.16], s: [0.8, 0.8, 1.5], pv: [0.15, 0.2, -0.1], k: 2 });
      b.add(sph(0.22, 10, 8), '#7d6a5c', { p: [0, 0.25, 0], s: [0.9, 0.85, 1.3], shade: 0.3 }).add(cone(0.13, 0.34, 8), '#8d7a6a', { p: [0, 0.3, 0.4], r: [1.57, 0, 0] }).both(cyl(0.08, 0.08, 0.02, 8), '#c98f7c', { p: [0.12, 0.44, 0.24], r: [1.3, 0, 0] }).both(sph(0.03, 6, 4), '#ffd35a', { p: [0.07, 0.36, 0.42], glow: 1 });
      b.add(cyl(0.2, 0.2, 0.4, 11), '#a03a30', { p: [0, 0.56, -0.08], r: [1.57, 0, 0], shade: 0.2 }).both(tor(0.2, 0.025, Math.PI * 2, 12), '#fff', { p: [0, 0.56, 0.05], trim: 1 }).add(tor(0.2, 0.025, Math.PI * 2, 12), '#fff', { p: [0, 0.56, -0.2], trim: 1 }).add(cyl(0.015, 0.015, 0.2, 4), '#e6d2a8', { p: [0, 0.78, -0.2], r: [-0.4, 0, 0] }).add(sph(0.07, 7, 5), '#ffb03c', { p: [0, 0.9, -0.26], glow: 1 });
      for (let i = 0; i < 4; i++) b.add(sph(0.035 - i * 0.005, 5, 4), '#c98f7c', { p: [0, 0.2, -0.34 - i * 0.11], pv: [0, 0.2, -0.3], k: 7 });
    },
    wrecker(b) { // a hired crane-walker swinging its own ball
      b.both(box(0.22, 0.44, 0.34), '#3d3a40', { p: [0.34, 0.22, 0], pv: [0.34, 0.5, 0], k: 1 }).add(box(0.9, 0.7, 0.8), '#6f5a4a', { p: [0, 0.8, -0.1], shade: 0.35 }).add(box(0.94, 0.12, 0.84), '#fff', { p: [0, 1.16, -0.1], trim: 1 });
      b.add(box(0.5, 0.36, 0.06), '#26232a', { p: [0, 0.86, 0.31] }).both(sph(0.07, 7, 5), '#ffd35a', { p: [0.13, 0.88, 0.34], glow: 1 }).add(box(0.13, 1.1, 0.13), '#8a6a4a', { p: [0, 1.6, 0.2], r: [0.6, 0, 0] }).add(cyl(0.02, 0.02, 0.7, 5), '#26232a', { p: [0, 1.68, 0.52], pv: [0, 2.02, 0.52], k: 9 }).add(sph(0.27, 11, 8), '#55525a', { p: [0, 1.2, 0.52], pv: [0, 2.02, 0.52], k: 9, shade: 0.3 }).both(cyl(0.08, 0.1, 0.4, 7), '#3d3a40', { p: [0.3, 1.36, -0.4] });
    },
    mill(b) { // oil pump: the nodding beam that earns your income
      b.add(box(0.7, 0.12, 1.1), '#4b464f', { p: [0, 0.06, 0] }).both(box(0.07, 0.95, 0.09), '#8a6a4a', { p: [0.15, 0.55, 0], r: [0, 0, 0.16] }).add(cyl(0.13, 0.16, 0.36, 9), '#5b463c', { p: [0, 0.3, 0.42] });
      const pv = [0, 1.02, 0]; b.add(box(0.12, 0.13, 1.05), '#fff', { p: [0, 1.04, 0.02], pv, k: 10, trim: 1 }).add(box(0.17, 0.34, 0.16), '#6d6a70', { p: [0, 0.96, 0.54], pv, k: 10 }).add(cyl(0.02, 0.02, 0.5, 5), bone, { p: [0, 0.62, 0.56], pv, k: 10 }).add(box(0.26, 0.26, 0.24), '#55525a', { p: [0, 1.0, -0.5], pv, k: 10 }).add(sph(0.06, 7, 5), '#ffd98a', { p: [0, 1.18, 0], glow: 1 });
    }
  };
  for (const who of Object.keys(BODY)) for (const job of Object.keys(GEAR)) MODELS[who + '_' + job] = b => { const B = BODY[who](b); GEAR[job](b, B, who); rank(b, B, who); };
  const cache = {};
  const model = name => cache[name] || (cache[name] = (() => {
    const b = new Build(), path = /_path([12])$/.exec(name);
    MODELS[path ? name.slice(0, -6) : name](b);
    // Path one: a broad cyan halo. Path two: paired amber pennants, readable from either roof.
    if (path && path[1] === '1') b.add(tor(0.3, 0.055, Math.PI * 2, 12), '#b9dce5', { p: [0, 1.65, 0], r: [Math.PI / 2, 0, 0], glow: 0.9 }).add(cone(0.1, 0.25, 4), '#b9dce5', { p: [0, 1.84, 0], glow: 0.9 });
    if (path && path[1] === '2') b.both(box(0.12, 0.42, 0.045), '#ffdc78', { p: [0.2, 1.7, -0.12], r: [0, 0, -0.2], glow: 0.9 }).both(cone(0.1, 0.18, 4), '#ffdc78', { p: [0.24, 1.98, -0.12], glow: 0.9 });
    return b.geo();
  })());

  const RIG = `
    attribute vec3 aSm, aPv; attribute vec4 aK; attribute vec4 iAnim; attribute vec4 iTint;
    mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
    mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);}
    mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
    /* iAnim: phase, walking 0..1, attack 0..1, flash; iTint: rgb, level */
    void rig(inout vec3 p, inout vec3 n){
      float k = aK.x, ph = iAnim.x; mat3 m = mat3(1.);
      if (aK.y > iTint.w + .5) { p = vec3(0.,.3,0.); return; }
      vec3 off = vec3(0.);
      if (k < .5) return;
      else if (k < 1.5) m = rx(sin(ph) * .7 * iAnim.y);
      else if (k < 2.5) m = rx(-sin(ph) * .7 * iAnim.y);
      else if (k < 3.5) m = rz(ph * .45);
      else if (k < 4.5) { m = rx(iAnim.z * .55); off = vec3(0., -.05, .28) * iAnim.z; }
      else if (k < 5.5) m = rz(sign(aPv.x) * (sin(ph * 2.2) * .55 + .1));
      else if (k < 6.5) { float s = 1. + sin(ph * 1.3) * .16 * (.3 + iAnim.y) - iAnim.z * .25; p.y *= s; p.z += iAnim.z * .25 * p.y; return; }
      else if (k < 7.5) { float d = aPv.z - p.z; p.x += sin(ph * .9 - d * 5.) * d * .4; p.y += cos(ph * .7 - d * 4.) * d * .2; return; }
      else if (k < 8.5) m = ry(ph * .35);
      else if (k < 9.5) m = rz(sin(ph * .6) * .5);
      else m = rx(sin(ph * .5) * .3);
      p = m * (p - aPv) + aPv + off; n = m * n;
    }`;

  const creatureMaterial = () => root.Surface.figure(RIG), creatureDepth = () => root.Surface.figureDepth(RIG);
  const outlineMaterial = () => new T.ShaderMaterial({
    side: T.BackSide, uniforms: { ink: { value: new T.Color(INK) }, w: { value: 0.022 } },
    vertexShader: RIG + ' uniform float w; void main(){ vec3 p = position, n = aSm; rig(p, n); p += n * w; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.); }',
    fragmentShader: 'uniform vec3 ink; void main(){ gl_FragColor = vec4(ink, 1.); }'
  });

  root.Models = { model, Build, names: Object.keys(MODELS), creatureMaterial, creatureDepth, outlineMaterial, sph, dome, cyl, cone, box, tor, lathe, INK };
})(typeof globalThis !== 'undefined' ? globalThis : this);
