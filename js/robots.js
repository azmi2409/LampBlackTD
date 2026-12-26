/* Lampblack: the robots. Hard-surface figures built part by part: chamfered plates, turned drums, hydraulic rods, hoses, lenses.
   One geometry per robot, one material for all of them. Every vertex says which joint it hangs on:
     aPv  the joint's place             aQ   a second joint (y, z), a phase, and how far it moves
     aK   (joint kind, lean, team tint, glow)   aMt  (material + worn edge, bob, and for legs the ankle, for the rest the roll)
   Materials: 0 rubber and wood, 1 painted armor, 2 bare steel, 3 polished rods and black glass.
   Legs bend by real two-bone math in RIG, and view.js drives the walk by the distance covered, so feet never slide. */
(function (root) {
  'use strict';
  const T = root.THREE, PI = Math.PI, X = [0, 0, -PI / 2], Z = [PI / 2, 0, 0];

  /* ---- shapes, all with hard edges. `edge` marks the bevels, where the paint wears off first ---- */
  class Shape {
    constructor() { this.p = []; this.n = []; this.e = []; }
    poly(pts, edge, mid) { // a flat polygon, turned to face away from mid
      const [a, b, c] = pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l);
      if (mid) { const o = [0, 1, 2].map(i => pts.reduce((s, p) => s + p[i], 0) / pts.length - mid[i]); if (o[0] * n[0] + o[1] * n[1] + o[2] * n[2] < 0) { n = n.map(q => -q); pts = pts.slice().reverse(); } }
      for (let i = 1; i < pts.length - 1; i++) for (const q of [pts[0], pts[i], pts[i + 1]]) { this.p.push(q); this.n.push(n); this.e.push(edge || 0); } return this;
    }
  }
  // A box with its edges cut off. top: how much narrower the top is [x, z]; lean: how far the top is pushed forward.
  function cbox(w, h, d, c, o = {}) {
    const s = new Shape(), [tx, tz] = o.top ? (typeof o.top === 'number' ? [o.top, o.top] : o.top) : [1, 1], lean = o.lean || 0, W = w / 2, H = h / 2, D = d / 2; c = Math.min(c == null ? 0.02 : c, W * 0.8, H * 0.8, D * 0.8);
    const warp = p => { const t = p[1] / h + 0.5; return [p[0] * (1 + (tx - 1) * t), p[1], p[2] * (1 + (tz - 1) * t) + lean * t]; }, mid = [0, 0, lean / 2];
    const px = (a, b, e) => warp([a * W, b * (H - c), e * (D - c)]), py = (a, b, e) => warp([a * (W - c), b * H, e * (D - c)]), pz = (a, b, e) => warp([a * (W - c), b * (H - c), e * D]);
    for (const q of [-1, 1]) { s.poly([px(q, -1, -1), px(q, 1, -1), px(q, 1, 1), px(q, -1, 1)], 0, mid).poly([py(-1, q, -1), py(1, q, -1), py(1, q, 1), py(-1, q, 1)], 0, mid).poly([pz(-1, -1, q), pz(1, -1, q), pz(1, 1, q), pz(-1, 1, q)], 0, mid);
      for (const r of [-1, 1]) { s.poly([px(q, r, -1), px(q, r, 1), py(q, r, 1), py(q, r, -1)], 1, mid).poly([px(q, -1, r), px(q, 1, r), pz(q, 1, r), pz(q, -1, r)], 1, mid).poly([py(-1, q, r), py(1, q, r), pz(1, q, r), pz(-1, q, r)], 1, mid); for (const t of [-1, 1]) s.poly([px(q, r, t), py(q, r, t), pz(q, r, t)], 1, mid); } }
    return s;
  }
  const slab = (w, h, d) => { const s = new Shape(), W = w / 2, H = h / 2, D = d / 2, m = [0, 0, 0]; for (const q of [-1, 1]) s.poly([[q * W, -H, -D], [q * W, H, -D], [q * W, H, D], [q * W, -H, D]], 0, m).poly([[-W, q * H, -D], [W, q * H, -D], [W, q * H, D], [-W, q * H, D]], 0, m).poly([[-W, -H, q * D], [W, -H, q * D], [W, H, q * D], [-W, H, q * D]], 0, m); return s; }; // no bevel, for tiny or hidden parts
  // A flat outline [[x, y], ...] cut from thick plate, edges cut off on both sides.
  function plate(pts, d, c = 0.02) {
    const s = new Shape(), n = pts.length, D = d / 2, area = pts.reduce((a, p, i) => { const q = pts[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0); if (area < 0) pts = pts.slice().reverse();
    const inn = pts.map((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]), l2 = Math.hypot(b[0] - p[0], b[1] - p[1]), n1 = [-(p[1] - a[1]) / l1, (p[0] - a[0]) / l1], n2 = [-(b[1] - p[1]) / l2, (b[0] - p[0]) / l2], k = c / Math.max(0.3, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k]; });
    const tri = T.ShapeUtils.triangulateShape(inn.map(p => new T.Vector2(p[0], p[1])), []);
    for (const q of [-1, 1]) { for (const t of tri) { const f = t.map(i => [inn[i][0], inn[i][1], q * D]); s.poly(f, 0, [f[0][0], f[0][1], 0]); }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = pts[i], b = pts[j], z = q * (D - c), f = [[a[0], a[1], z], [b[0], b[1], z], [inn[j][0], inn[j][1], q * D], [inn[i][0], inn[i][1], q * D]]; s.poly(q > 0 ? f : f.reverse(), 1); } }
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; s.poly([[a[0], a[1], -D + c], [b[0], b[1], -D + c], [b[0], b[1], D - c], [a[0], a[1], D - c]], 0); }
    return s;
  }
  // Turned on a lathe round Y: [radius, y, 1 if a bevel starts here], from the bottom up. Smooth round the axis, hard along it.
  function turn(prof, n = 12) {
    const s = new Shape();
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, y0, e] = prof[i], [r1, y1] = prof[i + 1], l = Math.hypot(r1 - r0, y1 - y0); if (l < 1e-6) continue; const nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
      for (let k = 0; k < n; k++) { const a = k / n * 2 * PI, b = (k + 1) / n * 2 * PI, P = (r, y, t) => [Math.sin(t) * r, y, Math.cos(t) * r], N = t => [Math.sin(t) * nr, ny, Math.cos(t) * nr], v = [[P(r0, y0, a), N(a)], [P(r0, y0, b), N(b)], [P(r1, y1, b), N(b)], [P(r1, y1, a), N(a)]];
        for (const t of r0 < 1e-6 ? [[0, 2, 3]] : r1 < 1e-6 ? [[0, 1, 2]] : [[0, 1, 2], [0, 2, 3]]) for (const q of t) { s.p.push(v[q][0]); s.n.push(v[q][1]); s.e.push(e ? 1 : 0); } }
    }
    return s;
  }
  const drum = (r, h, n, c) => { c = c == null ? Math.min(r, h) * 0.16 : c; return turn([[0, -h / 2], [r - c, -h / 2, 1], [r, -h / 2 + c], [r, h / 2 - c, 1], [r - c, h / 2], [0, h / 2]], n); };
  const ring = (r, w, h, n) => { const c = Math.min(w, h) * 0.25; return turn([[r - w / 2, -h / 2], [r + w / 2 - c, -h / 2, 1], [r + w / 2, -h / 2 + c], [r + w / 2, h / 2 - c, 1], [r + w / 2 - c, h / 2], [r - w / 2, h / 2], [r - w / 2, -h / 2]], n); };
  function hose(pts, r, seg = 8, n = 5) { const g = new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), seg, r, n).toNonIndexed(), s = new Shape(), P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { s.p.push([P.getX(i), P.getY(i), P.getZ(i)]); s.n.push([N.getX(i), N.getY(i), N.getZ(i)]); s.e.push(0); } return s; }

  /* ---- what the parts are made of ---- */
  const L = { shell: ['#cfccc2', 1], ash: ['#94979a', 1], coal: ['#3b3d42', 1], black: ['#202226', 1], oxide: ['#9c2d22', 1], wine: ['#7a2a36', 1], amber: ['#d29a26', 1], rust: ['#a4552a', 1], frame: ['#55585e', 2], iron: ['#35373c', 2], steel: ['#9a9da2', 2], brass: ['#c09544', 2], chrome: ['#dfe3e8', 3], glass: ['#0b0c10', 3], rubber: ['#1b1c1f', 0], wood: ['#4c86a6', 0], wood2: ['#76acc6', 0], paper: ['#d8d0bd', 0], eye: ['#ff4230', 0, 1], lamp: ['#ffb54a', 0, 1], team: ['#ffffff', 1, 0, 1] };

  class Bot {
    constructor(o = {}) { this.pos = []; this.nor = []; this.col = []; this.pv = []; this.k = []; this.q = []; this.mt = []; this.side = 1; this.o = Object.assign({ bob: 0, mid: 0.5, roll: 0, lean: 0 }, o); this.b = { k: 0 }; }
    add(s, look, p = [0, 0, 0], r = [0, 0, 0], sc) {
      const m = r.isMatrix4 ? r : new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), sc ? new T.Vector3(...sc) : new T.Vector3(1, 1, 1)), nm = new T.Matrix3().getNormalMatrix(m), v = new T.Vector3(), [c, mat, glow, tint] = L[look], col = new T.Color(c), f = this.side, b = this.b, O = this.o, pv = b.pv || [0, 0, 0], q = b.q || [0, 0, 0, 0], leg = b.k > 10.5 && b.k < 13.5, chain = b.k > 7.5 && b.k < 10.5;
      for (let i = 0; i < s.p.length; i++) { const j = f > 0 ? i : i - i % 3 + 2 - i % 3; v.set(...s.p[j]).applyMatrix4(m); this.pos.push(v.x * f, v.y, v.z); v.set(...s.n[j]).applyMatrix3(nm).normalize(); this.nor.push(v.x * f, v.y, v.z);
        this.col.push(col.r, col.g, col.b); this.pv.push(pv[0] * f, pv[1], pv[2]); this.k.push(b.k, O.lean, tint || 0, glow || 0); this.q.push(q[0], q[1], q[2] + (f < 0 && b.turn ? PI : 0), q[3]); this.mt.push(mat + s.e[j] * 0.4, b.still ? 0 : O.bob, leg || chain ? b.end[0] : O.mid, leg || chain ? b.end[1] : b.still ? 0 : O.roll); }
      return this;
    }
    on(bone, fn) { const was = this.b; this.b = bone; fn(this); this.b = was; return this; }
    both(fn) { fn(this); this.side = -1; fn(this); this.side = 1; return this; } // the left side is a true mirror of the right
    rod(a, b, r, look = 'steel', n = 6, r2) { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), l = d.length(); return this.add(r2 == null ? drum(r, l, n, 0.001) : turn([[0, -l / 2], [r, -l / 2], [r2, l / 2], [0, l / 2]], n), look, 0, new T.Matrix4().compose(A.add(B).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), new T.Vector3(1, 1, 1))); }
    ram(a, b, r, n = 8) { const at = t => a.map((v, i) => v + (b[i] - v) * t); return this.rod(a, at(0.58), r, 'iron', n).rod(at(0.55), at(0.61), r * 1.22, 'steel', n).rod(at(0.6), b, r * 0.52, 'chrome', 6); } // a hydraulic cylinder and its polished rod
    lens(p, r, o = {}) { const t = o.r || [0, 0, 0], q = new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...t)), new T.Vector3(1, 1, 1)), n = o.n || 12, put = (s, look, z) => this.add(s, look, 0, q.clone().multiply(new T.Matrix4().makeTranslation(0, 0, z)).multiply(new T.Matrix4().makeRotationX(PI / 2)));
      put(turn([[r * 1.35, -r * 0.5], [r * 1.35, r * 0.25, 1], [r * 1.22, r * 0.42], [r, r * 0.42], [r * 0.9, r * 0.1]], n), 'iron', 0); put(turn([[r * 0.92, 0], [r * 0.6, r * 0.16], [0, r * 0.24]], n), 'glass', r * 0.05); put(turn([[r * 0.62, 0], [r * 0.4, r * 0.12], [0, r * 0.17]], n), 'eye', r * 0.18); return this; }
    slit(p, w, h, d = 0.03) { return this.add(cbox(w * 1.22, h * 2.6, d, 0.008), 'glass', p).add(slab(w, h, d), 'eye', [p[0], p[1], p[2] + d * 0.35]); }
    vent(p, w, h, n, r = [0, 0, 0], look = 'iron') { const q = new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), new T.Vector3(1, 1, 1)); this.add(slab(w, h, 0.02), 'rubber', 0, q); for (let i = 0; i < n; i++) this.add(slab(w * 0.94, h / n * 0.5, 0.05), look, 0, q.clone().multiply(new T.Matrix4().makeTranslation(0, h * ((i + 0.5) / n - 0.5), 0.015)).multiply(new T.Matrix4().makeRotationX(0.6))); return this; }
    hazard(p, w, h, n, r = [0, 0, 0], a = 'amber', b = 'black') { const q = new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), new T.Vector3(1, 1, 1)), s = w / n; for (let i = 0; i < n; i++) { const x = -w / 2 + i * s, k = h * 0.5, sh = new Shape().poly([[Math.max(-w / 2, x - k / 2), -h / 2, 0], [Math.min(w / 2, x + s - k / 2), -h / 2, 0], [Math.min(w / 2, x + s + k / 2), h / 2, 0], [Math.max(-w / 2, x + k / 2), h / 2, 0]], 0, [0, 0, -1]); this.add(sh, i % 2 ? b : a, 0, q); } return this; }
    bolts(p, r, n, s, axis = Z) { for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 2 * PI; this.add(drum(s, s * 1.1, 6, s * 0.2), 'steel', axis === X ? [p[0], p[1] + Math.cos(a) * r, p[2] + Math.sin(a) * r] : [p[0] + Math.sin(a) * r, p[1] + Math.cos(a) * r, p[2]], axis); } return this; }
    // A leg in three pieces. hip, knee and ankle are [x, y, z]; the left one is half a step behind the right.
    leg(o, thigh, shin, foot) { const q = [o.knee[1], o.knee[2], o.ph || 0, o.stride], end = [o.ankle[1], o.ankle[2]], pv = [o.lift, o.hip[1], o.hip[2]], bone = k => ({ k, pv, q, end, turn: true }), f = this.side; this.side = 1; pv[0] = o.lift * f; this.side = f; this.on(bone(11), thigh).on(bone(12), shin).on(bone(13), foot); return this; }
    geo() { const g = new T.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new T.Float32BufferAttribute(a, s)); f('position', this.pos, 3); f('normal', this.nor, 3); f('color', this.col, 3); f('aPv', this.pv, 3); f('aK', this.k, 4); f('aQ', this.q, 4); f('aMt', this.mt, 4); return weld(g); }
  }
  // Shared corners only once: the graphics chip then works each out a single time.
  function weld(g) { const names = Object.keys(g.attributes), n = g.attributes.position.count, seen = new Map(), keep = [], idx = []; for (let i = 0; i < n; i++) { let key = ''; for (const k of names) { const a = g.attributes[k], s = a.itemSize; for (let j = 0; j < s; j++) key += Math.round(a.array[i * s + j] * 4000) + ','; } let at = seen.get(key); if (at == null) { seen.set(key, at = keep.length); keep.push(i); } idx.push(at); }
    const out = new T.BufferGeometry(); for (const k of names) { const a = g.attributes[k], s = a.itemSize, b = new Float32Array(keep.length * s); keep.forEach((i, m) => { for (let j = 0; j < s; j++) b[m * s + j] = a.array[i * s + j]; }); out.setAttribute(k, new T.BufferAttribute(b, s)); } out.setIndex(idx); return out; }

  /* ---- the robots. pace: radians of the walk for each unit covered (one step is PI) ---- */
  const pace = {}, walks = (name, stride) => { pace[name] = PI / (2 * stride * 1.14); return stride; };
  const BOTS = {
    tick() { // a scuttling scout: a low shell on six legs, one eye, cutters in front
      const b = new Bot({ bob: 0.012, mid: 0.2, lean: 0.06 }), s = walks('tick', 0.15);
      b.add(cbox(0.34, 0.12, 0.4, 0.035, { top: [0.66, 0.7] }), 'shell', [0, 0.315, -0.02]).add(cbox(0.27, 0.09, 0.38, 0.02), 'iron', [0, 0.225, 0]).add(cbox(0.16, 0.05, 0.24, 0.015, { top: 0.8 }), 'ash', [0, 0.39, -0.05]).add(cbox(0.2, 0.09, 0.1, 0.015), 'frame', [0, 0.28, -0.25]).add(slab(0.12, 0.012, 0.11), 'eye', [0, 0.418, -0.05], [0, 0, 0], [0.25, 1, 1]);
      b.rod([-0.1, 0.33, -0.2], [-0.14, 0.62, -0.27], 0.008, 'iron', 4).add(slab(0.022, 0.03, 0.022), 'eye', [-0.14, 0.62, -0.27]);
      b.on({ k: 7, pv: [0, 0.24, 0.16], q: [0, 0.35, 1.3, 0.08] }, () => { b.add(cbox(0.21, 0.12, 0.13, 0.025, { top: [0.8, 0.7] }), 'coal', [0, 0.25, 0.24]).lens([0, 0.262, 0.3], 0.047, { n: 10 }).both(() => b.add(plate([[0.04, 0], [0.075, 0.05], [0.09, 0.2], [0.045, 0.13]], 0.022, 0.005), 'steel', [0, 0.2, 0.28], [PI / 2, 0, 0])); });
      b.both(() => { for (const [i, z] of [[0, 0.15], [1, 0], [2, -0.15]]) b.on({ k: 15, pv: [0.13, 0.24, z], q: [0, 0, i % 2 ? PI : 0, s * 2.1], turn: true }, () => { const kz = z * 1.7, fz = z * 2.3; b.rod([0.12, 0.24, z], [0.29, 0.36, kz], 0.026, 'frame', 5, 0.021).add(drum(0.03, 0.05, 6), 'iron', [0.29, 0.355, kz], Z).rod([0.29, 0.36, kz], [0.4, 0.0, fz], 0.025, 'ash', 4, 0.006); }); });
      return b;
    },
    runner() { // the hunter: a lean two-legged frame with blades for hands
      const b = new Bot({ bob: 0.035, mid: 0.7, roll: 0.03, lean: 0.24 }), s = walks('runner', 0.3);
      b.add(cbox(0.21, 0.1, 0.14, 0.02), 'frame', [0, 0.7, 0]).add(drum(0.055, 0.16, 8), 'rubber', [0, 0.8, -0.01]).rod([0, 0.72, -0.07], [0, 1.12, -0.08], 0.02, 'steel', 5).both(() => b.ram([0.06, 0.73, 0.03], [0.09, 0.9, 0.05], 0.014, 6));
      b.add(cbox(0.3, 0.26, 0.19, 0.035, { top: [1.16, 0.9] }), 'coal', [0, 1.0, 0]).both(() => b.add(plate([[0.012, -0.1], [0.11, -0.07], [0.17, 0.05], [0.16, 0.12], [0.012, 0.11]], 0.035, 0.01), 'ash', [0, 1.01, 0.1], [-0.1, 0.12, 0])).add(slab(0.03, 0.03, 0.02), 'eye', [0, 1.02, 0.115]).add(cbox(0.24, 0.24, 0.09, 0.02), 'frame', [0, 1.01, -0.125]).vent([0, 1.02, -0.175], 0.17, 0.14, 4, [0, PI, 0]);
      b.on({ k: 6, pv: [0, 1.16, 0], q: [0, 0, 1.1, 0.16] }, () => { b.rod([0, 1.1, 0], [0, 1.22, 0.02], 0.035, 'rubber', 7).add(plate([[-0.1, -0.03], [0.02, -0.055], [0.15, -0.03], [0.17, 0.02], [0.06, 0.085], [-0.07, 0.08], [-0.13, 0.03]], 0.13, 0.025), 'ash', [0, 1.27, 0.02], [0, -PI / 2, 0]).lens([-0.032, 1.275, 0.18], 0.034, { n: 9 }).lens([0.04, 1.262, 0.176], 0.02, { n: 7 }).add(cbox(0.03, 0.09, 0.12, 0.008), 'iron', [0.08, 1.27, -0.02]).rod([0.08, 1.3, -0.07], [0.1, 1.47, -0.12], 0.006, 'iron', 4).rod([-0.07, 1.29, -0.08], [-0.07, 1.38, -0.11], 0.009, 'steel', 4); }); // not a face: a wedge with two lenses that don't match
      b.both(() => { const S = [0.225, 1.1, 0], E = [0.265, 0.86, -0.05];
        b.add(cbox(0.13, 0.11, 0.16, 0.03, { top: 0.75 }), 'ash', [0.225, 1.13, 0]);
        b.on({ k: 1, pv: S, q: [E[1], E[2], 0.75, -0.9], turn: false }, () => b.rod(S, E, 0.036, 'frame', 6, 0.028).ram([0.25, 1.05, 0.04], [0.275, 0.88, 0.0], 0.012, 5));
        b.on({ k: 2, pv: S, q: [E[1], E[2], 0.75, -0.9] }, () => b.add(drum(0.035, 0.07, 7), 'iron', E, X).add(cbox(0.07, 0.22, 0.075, 0.018, { top: [0.8, 0.9] }), 'ash', [0.27, 0.78, 0.03], [-0.85, 0, 0]).add(plate([[-0.018, 0], [0.022, 0], [0.03, 0.2], [0, 0.4], [-0.012, 0.2]], 0.014, 0.005), 'steel', [0.27, 0.705, 0.12], [1.15, 0, 0]));
        b.leg({ hip: [0.1, 0.69, 0], knee: [0.11, 0.39, 0.07], ankle: [0.11, 0.075, -0.03], stride: s, lift: 0.19 },
          () => b.add(drum(0.05, 0.08, 7), 'iron', [0.1, 0.69, 0], X).add(cbox(0.09, 0.27, 0.115, 0.025, { top: [1.1, 1.1] }), 'shell', [0.115, 0.55, 0.035], [-0.23, 0, 0]).ram([0.1, 0.64, -0.055], [0.11, 0.43, 0.0], 0.016, 6),
          () => b.add(drum(0.042, 0.095, 8), 'iron', [0.11, 0.39, 0.07], X).rod([0.11, 0.39, 0.07], [0.11, 0.08, -0.03], 0.03, 'frame', 6, 0.02).add(cbox(0.075, 0.2, 0.05, 0.015, { top: [1.1, 1] }), 'ash', [0.11, 0.26, 0.07], [0.31, 0, 0]),
          () => b.add(cbox(0.085, 0.05, 0.2, 0.014, { top: [0.8, 0.7], lean: -0.03 }), 'coal', [0.11, 0.025, 0.03]).add(drum(0.028, 0.075, 6), 'iron', [0.11, 0.075, -0.03], X)); });
      return b;
    },
    eye() { // a watch drone: four shrouded rotors, a camera ball under the hull
      const b = new Bot({ bob: 0.02, mid: 0.6, lean: 0.3 }); pace.eye = 3;
      b.add(cbox(0.25, 0.1, 0.34, 0.035, { top: [0.65, 0.72] }), 'shell', [0, 0.68, -0.02]).add(cbox(0.2, 0.07, 0.3, 0.02), 'coal', [0, 0.605, -0.02]).add(cbox(0.1, 0.05, 0.14, 0.012), 'frame', [0, 0.745, -0.07]).add(slab(0.05, 0.012, 0.06), 'lamp', [0, 0.772, -0.07]).rod([0.03, 0.75, -0.12], [0.05, 0.9, -0.2], 0.006, 'iron', 4).vent([0, 0.66, -0.2], 0.14, 0.07, 3, [0, PI, 0]);
      b.on({ k: 6, pv: [0, 0.55, 0.06], q: [0, 0, 1.7, 0.3] }, () => { b.both(() => b.add(cbox(0.022, 0.12, 0.07, 0.008), 'frame', [0.108, 0.53, 0.07])).add(turn([[0, -0.095], [0.055, -0.078], [0.09, -0.03], [0.09, 0.03], [0.055, 0.078], [0, 0.095]], 10), 'coal', [0, 0.51, 0.07]).lens([0, 0.505, 0.135], 0.062, { r: [0.12, 0, 0], n: 12 }); });
      b.both(() => { b.rod([0.055, 0.56, 0.16], [0.055, 0.545, 0.36], 0.016, 'iron', 6).add(drum(0.024, 0.04, 6), 'steel', [0.055, 0.545, 0.36], Z);
        for (const z of [0.25, -0.29]) { const p = [0.38, 0.69, z]; b.rod([0.09, 0.665, z * 0.45], [0.38, 0.675, z], 0.024, 'frame', 5, 0.018).add(ring(0.185, 0.03, 0.06, 14), 'ash', p).add(drum(0.038, 0.075, 7), 'iron', [0.38, 0.68, z]).add(slab(0.026, 0.02, 0.02), 'eye', [0.565, 0.69, z]); b.on({ k: 5, pv: p, q: [0, 0, 0, z > 0 ? 34 : -34] }, () => b.add(slab(0.32, 0.007, 0.032), 'iron', [0.38, 0.72, z], [0.2, 0, 0]).add(slab(0.032, 0.007, 0.32), 'iron', [0.38, 0.72, z], [0, 0, 0.2])); } });
      return b;
    },
    shutter() { // the plated one: overlapping armor over a low four-legged ram
      const b = new Bot({ bob: 0.02, mid: 0.35, roll: 0.03 }), s = walks('shutter', 0.16), arch = (w, h) => [[-w, 0], [-w * 1.02, h * 0.42], [-w * 0.72, h * 0.86], [-w * 0.36, h], [w * 0.36, h], [w * 0.72, h * 0.86], [w * 1.02, h * 0.42], [w, 0]];
      b.add(cbox(0.52, 0.26, 0.78, 0.04), 'iron', [0, 0.34, -0.03]);
      [[0.3, 0.33, 0.4, 'ash'], [0.38, 0.44, 0.22, 'shell'], [0.41, 0.49, 0.03, 'ash'], [0.39, 0.45, -0.17, 'shell'], [0.31, 0.35, -0.36, 'ash']].forEach(([w, h, z, look], i) => b.add(plate(arch(w, h), 0.2, 0.022), look, [0, 0.27, z], [0.2, 0, 0]).add(slab(w * 0.5, 0.012, 0.03), 'iron', [0, 0.272 + h, z + (i > 2 ? 0.03 : 0.02)], [0.2, 0, 0]));
      b.both(() => { for (const z of [0.24, 0.05, -0.15]) b.add(drum(0.02, 0.02, 6), 'steel', [0.405, 0.4, z], X); });
      b.on({ k: 7, pv: [0, 0.36, 0.36], q: [0, 0.3, 1.1, 0.05] }, () => b.add(cbox(0.52, 0.24, 0.16, 0.04, { top: [0.8, 0.6], lean: -0.05 }), 'coal', [0, 0.33, 0.52]).slit([0, 0.375, 0.585], 0.34, 0.032, 0.04).add(cbox(0.6, 0.12, 0.12, 0.025, { lean: 0.02 }), 'steel', [0, 0.2, 0.6]).hazard([0, 0.2, 0.667], 0.52, 0.07, 9).both(() => b.ram([0.2, 0.32, 0.3], [0.22, 0.23, 0.56], 0.026, 7)));
      b.vent([0, 0.4, -0.45], 0.3, 0.14, 4, [0, PI, 0]).both(() => b.rod([0.17, 0.5, -0.4], [0.2, 0.62, -0.5], 0.032, 'frame', 7));
      b.both(() => { for (const [z, ph] of [[0.23, 0], [-0.25, PI]]) b.leg({ hip: [0.3, 0.33, z], knee: [0.4, 0.23, z + 0.1], ankle: [0.39, 0.06, z - 0.02], ph, stride: s, lift: 0.1 }, () => b.rod([0.26, 0.33, z], [0.4, 0.23, z + 0.1], 0.06, 'frame', 6, 0.05), () => b.add(drum(0.055, 0.1, 7), 'iron', [0.4, 0.23, z + 0.1], X).add(cbox(0.11, 0.18, 0.12, 0.02, { top: 0.85 }), 'ash', [0.4, 0.14, z + 0.045], [0.55, 0, 0]), () => b.add(cbox(0.15, 0.06, 0.19, 0.018, { top: 0.75 }), 'coal', [0.39, 0.03, z + 0.01])); });
      return b;
    },
    stamp() { // a walking gun: four spread legs, a turret, two long barrels
      const b = new Bot({ bob: 0.02, mid: 0.4 }), s = walks('stamp', 0.19);
      b.both(() => { for (const [z, i] of [[1, 0], [-1, 1]]) b.on({ k: 15, pv: [0.13, 0.42, z * 0.13], q: [0, 0, i * PI, s * 1.55], turn: true }, () => { const K = [0.33, 0.54, z * 0.31], F = [0.45, 0.03, z * 0.43]; b.rod([0.11, 0.41, z * 0.11], K, 0.05, 'frame', 6, 0.038).add(drum(0.052, 0.09, 7), 'iron', K, [PI / 2, 0, z * -0.8]).rod(K, F, 0.044, 'ash', 6, 0.022).ram([0.22, 0.4, z * 0.21], [0.37, 0.31, z * 0.35], 0.017, 5).add(drum(0.06, 0.045, 7), 'coal', [0.45, 0.022, z * 0.43]); }); });
      b.add(drum(0.19, 0.09, 12), 'iron', [0, 0.42, 0]).add(drum(0.15, 0.08, 12), 'steel', [0, 0.5, 0]);
      b.on({ k: 6, pv: [0, 0.5, 0], q: [0, 0, 0.8, 0.05] }, () => { b.add(cbox(0.27, 0.25, 0.42, 0.045, { top: [0.72, 0.8], lean: -0.03 }), 'shell', [0, 0.67, -0.03]).add(cbox(0.2, 0.13, 0.12, 0.02), 'coal', [0, 0.67, 0.2]).add(cbox(0.23, 0.16, 0.12, 0.02), 'frame', [0, 0.66, -0.27]).vent([0, 0.68, -0.335], 0.16, 0.1, 3, [0, PI, 0]);
        b.add(drum(0.13, 0.13, 12), 'ash', [-0.21, 0.66, -0.03], X).add(drum(0.05, 0.15, 7), 'iron', [-0.215, 0.66, -0.03], X).add(slab(0.1, 0.06, 0.1), 'amber', [-0.15, 0.735, 0.06], [0.5, 0, 0]);
        b.add(cbox(0.13, 0.1, 0.17, 0.02), 'coal', [0.12, 0.85, -0.02]).lens([0.12, 0.855, 0.075], 0.036, { n: 10 }).add(slab(0.02, 0.06, 0.05), 'frame', [0.12, 0.79, -0.02]).slit([-0.02, 0.755, 0.165], 0.13, 0.022).rod([-0.07, 0.8, -0.16], [-0.09, 1.06, -0.22], 0.007, 'iron', 4).add(hose([[-0.2, 0.76, -0.04], [-0.17, 0.83, 0.08], [-0.06, 0.74, 0.22]], 0.02, 6), 'rubber'); });
      b.on({ k: 4, pv: [0, 0.67, 0], q: [0, 0, 0, -0.13] }, () => b.both(() => { const A = 0.055, y = 0.66; b.rod([A, y, 0.2], [A, y, 0.7], 0.022, 'frame', 8).rod([A, y, 0.2], [A, y, 0.42], 0.036, 'iron', 8).add(ring(0.03, 0.02, 0.03, 8), 'steel', [A, y, 0.5], Z).add(turn([[0.02, -0.055], [0.036, -0.055, 1], [0.04, -0.045], [0.04, 0.045, 1], [0.034, 0.055], [0.018, 0.055], [0.018, 0]], 8), 'steel', [A, y, 0.73], Z); }));
      return b;
    },
    wrecker() { // for hire: a captured walker, rusted, repainted, with a crane and a ball bolted on
      const b = new Bot({ bob: 0.05, mid: 0.8, roll: 0.045 }), s = walks('wrecker', 0.3);
      b.add(cbox(0.5, 0.2, 0.4, 0.04), 'iron', [0, 0.72, -0.05]).add(cbox(0.82, 0.56, 0.72, 0.06, { top: [0.92, 0.86] }), 'rust', [0, 1.06, -0.08]).add(cbox(0.88, 0.09, 0.78, 0.025), 'team', [0, 1.33, -0.08]).add(cbox(0.52, 0.3, 0.08, 0.03), 'coal', [0, 1.1, 0.28], [-0.1, 0, 0]).both(() => { b.rod([0.13, 1.12, 0.3], [0.13, 1.11, 0.345], 0.06, 'iron', 9).rod([0.13, 1.115, 0.33], [0.13, 1.11, 0.352], 0.043, 'lamp', 9).rod([0.29, 0.95, 0.31], [0.27, 1.27, 0.27], 0.016, 'steel', 5); }).hazard([0, 0.87, 0.298], 0.6, 0.09, 9);
      b.add(cbox(0.62, 0.42, 0.22, 0.03), 'frame', [0, 1.08, -0.5]).vent([0, 1.1, -0.615], 0.42, 0.24, 5, [0, PI, 0]).both(() => b.rod([0.24, 1.25, -0.5], [0.26, 1.66, -0.56], 0.05, 'iron', 8).add(cbox(0.2, 0.3, 0.5, 0.04, { top: 0.85 }), 'ash', [0.46, 1.1, -0.05]));
      b.both(() => b.rod([0.09, 1.34, -0.1], [0.05, 2.06, 0.5], 0.03, 'amber', 5).rod([0.09, 1.34, 0.1], [0.05, 2.04, 0.5], 0.022, 'amber', 5)); for (let i = 0; i < 4; i++) { const t = 0.15 + i * 0.22; b.rod([-0.08 + t * 0.03, 1.34 + t * 0.72, -0.1 + t * 0.6], [0.08 - t * 0.03, 1.34 + (t + 0.12) * 0.72, 0.1 + (t + 0.12) * 0.4], 0.012, 'steel', 4); } b.add(drum(0.08, 0.13, 10), 'iron', [0, 2.05, 0.52], X);
      b.on({ k: 17, pv: [0, 2.05, 0.52], q: [0, 0, 2.1, 0.42] }, () => b.rod([0, 2.05, 0.55], [0, 1.45, 0.55], 0.014, 'steel', 5).add(turn([[0, -0.27], [0.13, -0.235], [0.225, -0.14], [0.265, 0], [0.225, 0.14], [0.13, 0.235], [0, 0.27]], 12), 'iron', [0, 1.2, 0.55]).add(drum(0.07, 0.1, 8), 'steel', [0, 1.48, 0.55]).add(ring(0.262, 0.03, 0.05, 12), 'steel', [0, 1.2, 0.55]));
      b.both(() => b.leg({ hip: [0.32, 0.72, -0.04], knee: [0.36, 0.42, 0.14], ankle: [0.36, 0.11, -0.04], stride: s, lift: 0.15 },
        () => b.add(drum(0.12, 0.16, 9), 'iron', [0.31, 0.72, -0.04], X).add(cbox(0.17, 0.32, 0.22, 0.03), 'rust', [0.36, 0.57, 0.05], [-0.52, 0, 0]).ram([0.34, 0.68, -0.14], [0.36, 0.42, 0.03], 0.03, 7),
        () => b.add(drum(0.09, 0.2, 9), 'iron', [0.36, 0.42, 0.14], X).add(cbox(0.18, 0.32, 0.22, 0.03, { top: 0.82 }), 'ash', [0.36, 0.26, 0.06], [0.5, 0, 0]),
        () => b.add(cbox(0.26, 0.11, 0.42, 0.03, { top: 0.78 }), 'coal', [0.36, 0.055, 0.03]).add(drum(0.06, 0.2, 7), 'iron', [0.36, 0.12, -0.04], X)));
      return b;
    },
    bailiff() { // boss: a walking vault. The locked hatch in its chest is the reactor door
      const b = new Bot({ bob: 0.075, mid: 1.0, roll: 0.05 }), s = walks('bailiff', 0.42), H = [0, 1.28, 0.5];
      b.add(cbox(0.72, 0.26, 0.52, 0.05), 'frame', [0, 0.86, -0.06]).add(drum(0.3, 0.2, 14), 'iron', [0, 1.0, -0.06]).add(cbox(0.36, 0.34, 0.1, 0.03, { top: 1.25 }), 'ash', [0, 0.78, 0.24], [0.12, 0, 0]).hazard([0, 0.885, 0.305], 0.36, 0.1, 6, [0.12, 0, 0]);
      b.add(cbox(1.16, 0.92, 0.86, 0.09, { top: [1.06, 0.92] }), 'ash', [0, 1.42, -0.04]).add(cbox(0.98, 0.2, 0.7, 0.06, { top: 1.12 }), 'coal', [0, 0.98, -0.04]).both(() => { b.add(plate([[0.36, -0.44], [0.6, -0.34], [0.64, 0.4], [0.3, 0.46], [0.46, 0.3], [0.54, 0], [0.46, -0.28]], 0.12, 0.025), 'shell', [0, 1.36, 0.42]).add(cbox(0.1, 0.5, 0.44, 0.03), 'coal', [0.61, 1.42, -0.1]).vent([0.665, 1.42, -0.1], 0.3, 0.34, 6, [0, PI / 2, 0]).bolts([0.56, 1.72, 0.49], 0.035, 2, 0.02).bolts([0.53, 1.02, 0.49], 0.035, 2, 0.02); });
      // the hatch: flange, locking rods, door, hand wheel
      b.add(turn([[0.3, -0.06], [0.52, -0.06], [0.52, 0.02, 1], [0.49, 0.06], [0.42, 0.06, 1], [0.4, 0.03], [0.4, -0.04]], 28), 'coal', H, Z).add(turn([[0.385, -0.04], [0.385, 0.045, 1], [0.36, 0.07], [0.2, 0.1], [0.18, 0.075], [0, 0.075]], 28), 'steel', H, Z).bolts([0, H[1], H[2] + 0.065], 0.455, 14, 0.022).add(ring(0.165, 0.022, 0.02, 20), 'eye', [0, H[1], H[2] + 0.085], Z);
      for (let i = 0; i < 8; i++) { const a = i * PI / 4 + 0.39, c = Math.cos(a), q = Math.sin(a); b.rod([c * 0.24, H[1] + q * 0.24, H[2] + 0.1], [c * 0.4, H[1] + q * 0.4, H[2] + 0.055], 0.022, 'chrome', 6); }
      b.on({ k: 3, pv: H, q: [0, 0, 0.25, 0.5] }, () => { b.add(ring(0.25, 0.045, 0.045, 24), 'brass', [0, H[1], H[2] + 0.2], Z).add(drum(0.075, 0.16, 12), 'brass', [0, H[1], H[2] + 0.15], Z).add(drum(0.035, 0.03, 8), 'steel', [0, H[1], H[2] + 0.24], Z); for (let i = 0; i < 5; i++) { const a = i * PI * 0.4; b.rod([Math.sin(a) * 0.06, H[1] + Math.cos(a) * 0.06, H[2] + 0.19], [Math.sin(a) * 0.245, H[1] + Math.cos(a) * 0.245, H[2] + 0.2], 0.018, 'brass', 6).add(drum(0.03, 0.06, 7), 'steel', [Math.sin(a) * 0.25, H[1] + Math.cos(a) * 0.25, H[2] + 0.2], Z); } });
      // head: a low sensor turret behind a collar
      b.on({ k: 6, pv: [0, 1.95, 0.05], q: [0, 0, 0.7, 0.22] }, () => b.add(drum(0.2, 0.1, 12), 'iron', [0, 1.9, 0.05]).add(cbox(0.44, 0.2, 0.42, 0.05, { top: [0.76, 0.76], lean: -0.02 }), 'shell', [0, 2.03, 0.08]).slit([0, 2.02, 0.285], 0.29, 0.038, 0.05).add(cbox(0.38, 0.04, 0.16, 0.012), 'coal', [0, 2.09, 0.26], [0.12, 0, 0]).lens([0.24, 2.05, 0.18], 0.035, { n: 9 }).rod([-0.16, 2.1, -0.06], [-0.2, 2.5, -0.14], 0.01, 'iron', 5).rod([-0.12, 2.1, -0.06], [-0.13, 2.34, -0.1], 0.008, 'iron', 5));
      b.both(() => b.add(plate([[0, 0], [0.34, 0], [0.26, 0.2], [0.04, 0.2]], 0.07, 0.02), 'ash', [0.3, 1.87, 0.22], [0, PI / 2, 0]));
      // power pack, stacks, hoses
      b.add(cbox(0.86, 0.8, 0.3, 0.05, { top: 0.9 }), 'coal', [0, 1.46, -0.58]).vent([0, 1.5, -0.74], 0.56, 0.5, 8, [0, PI, 0]).both(() => b.rod([0.3, 1.75, -0.6], [0.34, 2.2, -0.72], 0.075, 'iron', 10).rod([0.337, 2.17, -0.712], [0.341, 2.215, -0.725], 0.055, 'lamp', 9).add(ring(0.085, 0.03, 0.05, 10), 'steel', [0.33, 2.08, -0.688], [-0.26, 0, 0]).add(hose([[0.36, 1.2, -0.7], [0.62, 1.05, -0.6], [0.66, 1.2, -0.32], [0.58, 1.3, -0.2]], 0.032, 10), 'rubber').add(hose([[0.28, 1.12, -0.66], [0.5, 0.86, -0.52], [0.4, 0.86, -0.2]], 0.028, 8), 'rubber'));
      b.both(() => { const S = [0.82, 1.64, -0.02], E = [0.92, 1.14, -0.12];
        b.add(drum(0.21, 0.32, 14), 'iron', [0.7, 1.64, -0.02], X);
        b.on({ k: 1, pv: S, q: [E[1], E[2], 0.1, -1.0] }, () => { b.add(cbox(0.42, 0.34, 0.66, 0.08, { top: [0.72, 0.78] }), 'oxide', [0.94, 1.8, -0.02], [0, 0, -0.16]).add(cbox(0.1, 0.05, 0.5, 0.015), 'steel', [1.13, 1.66, -0.02], [0, 0, -0.16]).bolts([1.155, 1.75, -0.02], 0.2, 2, 0.026, X).add(cbox(0.24, 0.46, 0.28, 0.05), 'frame', [0.9, 1.38, -0.07], [0.12, 0, 0]).ram([0.92, 1.58, 0.16], [0.94, 1.2, 0.05], 0.045, 9); });
        b.on({ k: 2, pv: S, q: [E[1], E[2], 0.1, -1.0] }, () => { const F = [0.95, 0.84, 0.3]; b.add(drum(0.16, 0.36, 12), 'iron', E, X).bolts([1.105, E[1], E[2]], 0.095, 6, 0.018, X).rod(E, F, 0.17, 'frame', 10, 0.15).add(cbox(0.36, 0.34, 0.34, 0.06, { top: 0.9 }), 'ash', [0.95, 1.02, 0.08], [0.95, 0, 0]).ram([1.06, 1.14, -0.02], [1.07, 0.84, 0.34], 0.032, 8).ram([0.84, 1.14, -0.02], [0.83, 0.84, 0.34], 0.032, 8);
          b.add(cbox(0.42, 0.4, 0.34, 0.06), 'oxide', [0.95, 0.76, 0.46], [0.35, 0, 0]).add(cbox(0.36, 0.34, 0.12, 0.03), 'steel', [0.95, 0.69, 0.65], [0.35, 0, 0]).add(slab(0.38, 0.018, 0.13), 'iron', [0.95, 0.69, 0.66], [0.35, 0, 0]).add(slab(0.018, 0.36, 0.13), 'iron', [0.95, 0.69, 0.66], [0.35, 0, 0]); });
        b.leg({ hip: [0.44, 0.88, -0.06], knee: [0.5, 0.52, 0.16], ankle: [0.5, 0.17, -0.06], stride: s, lift: 0.22 },
          () => b.add(drum(0.17, 0.2, 12), 'iron', [0.42, 0.88, -0.06], X).add(cbox(0.3, 0.42, 0.34, 0.05), 'frame', [0.5, 0.7, 0.05], [-0.55, 0, 0]).add(cbox(0.32, 0.36, 0.12, 0.035, { top: 1.08 }), 'ash', [0.52, 0.76, 0.22], [-0.55, 0, 0]).ram([0.5, 0.8, -0.24], [0.5, 0.5, 0.0], 0.05, 9),
          () => b.add(drum(0.13, 0.36, 12), 'iron', [0.5, 0.52, 0.16], X).add(cbox(0.26, 0.2, 0.09, 0.03), 'oxide', [0.5, 0.54, 0.3], [-0.1, 0, 0]).add(cbox(0.34, 0.4, 0.34, 0.05, { top: [0.82, 0.72] }), 'shell', [0.5, 0.33, 0.07], [0.52, 0, 0]).ram([0.5, 0.42, -0.1], [0.5, 0.16, -0.17], 0.036, 8),
          () => { b.add(drum(0.1, 0.34, 10), 'iron', [0.5, 0.17, -0.06], X).add(cbox(0.38, 0.13, 0.42, 0.04, { top: 0.8 }), 'coal', [0.5, 0.075, -0.02]); for (const x of [0.4, 0.6]) b.add(cbox(0.17, 0.11, 0.26, 0.035, { top: [0.8, 0.6], lean: -0.05 }), 'steel', [x, 0.055, 0.28]); b.add(cbox(0.24, 0.1, 0.14, 0.03), 'steel', [0.5, 0.05, -0.28]); }); });
      return b;
    },
    eviction() { // boss: a demolition crawler with somebody's front door in its jaws
      const b = new Bot({ bob: 0, mid: 0.5 }); pace.eviction = 4; const R = 0.2, C = [0.245, -0.1], half = 0.52, N = 24, all = 4 * half + 2 * PI * R, pitch = all / N, roll = 1 / (pace.eviction * 1.14);
      b.both(() => {
        for (let i = 0; i < N; i++) { let d = i * pitch, y, z, a, seg; const cur = PI * R; // walk round the loop: bottom going back, up behind, top going forward, down in front
          if (d < 2 * half) { seg = 0; y = C[0] - R; z = C[1] + half - d; a = PI; } else if ((d -= 2 * half) < cur) { seg = 1; const t = d / R; y = C[0] - Math.cos(t) * R; z = C[1] - half - Math.sin(t) * R; a = PI + t; } else if ((d -= cur) < 2 * half) { seg = 2; y = C[0] + R; z = C[1] - half + d; a = 0; } else { d -= 2 * half; seg = 3; const t = d / R; y = C[0] + Math.cos(t) * R; z = C[1] + half + Math.sin(t) * R; a = t; }
          b.on({ k: 14, still: true, pv: [0, C[0], C[1] + (seg === 1 ? -half : half)], q: [seg, R, roll / pitch, pitch] }, () => b.add(slab(0.38, 0.05, pitch * 0.86), 'iron', [0.63, y, z], [a, 0, 0]).add(slab(0.38, 0.035, 0.03), 'steel', [0.63, y + Math.cos(a) * 0.04, z + Math.sin(a) * 0.04], [a, 0, 0])); }
        const wheel = (z, y, r, n) => b.on({ k: 16, still: true, pv: [0, y, z], q: [0, 0, 0, roll / r] }, () => b.add(drum(r, 0.3, n, 0.02), 'frame', [0.63, y, z], X).add(drum(r * 0.45, 0.36, 7), 'steel', [0.63, y, z], X).bolts([0.785, y, z], r * 0.7, 5, 0.014, X)); wheel(C[1] + half, C[0], 0.165, 14); wheel(C[1] - half, C[0], 0.165, 14); for (const z of [-0.4, -0.13, 0.14]) wheel(z, 0.185, 0.115, 11);
        b.add(cbox(0.24, 0.16, 1.1, 0.03), 'coal', [0.6, 0.27, -0.1]).add(cbox(0.46, 0.05, 1.36, 0.015), 'amber', [0.63, 0.53, -0.1]).add(cbox(0.05, 0.14, 1.0, 0.012), 'coal', [0.83, 0.45, -0.1]).add(cbox(0.42, 0.05, 0.24, 0.015), 'amber', [0.63, 0.48, 0.66], [0.5, 0, 0]);
      });
      b.add(cbox(0.9, 0.2, 1.1, 0.04), 'iron', [0, 0.4, -0.1]).add(drum(0.42, 0.12, 20), 'steel', [0, 0.58, -0.12]);
      // dozer blade
      b.add(plate([[-0.76, -0.2], [0.76, -0.2], [0.78, 0.1], [0.7, 0.22], [-0.7, 0.22], [-0.78, 0.1]], 0.07, 0.02), 'ash', [0, 0.32, 0.92], [-0.16, 0, 0]).add(cbox(1.5, 0.05, 0.1, 0.012), 'steel', [0, 0.11, 0.94]).hazard([0, 0.45, 0.94], 1.36, 0.11, 15, [-0.16, 0, 0]).both(() => b.rod([0.36, 0.34, 0.4], [0.42, 0.28, 0.9], 0.045, 'frame', 7).ram([0.26, 0.46, 0.42], [0.3, 0.42, 0.88], 0.036, 8));
      // hull, engine, counterweight
      b.add(cbox(1.0, 0.46, 1.06, 0.07, { top: [0.94, 0.94] }), 'amber', [0, 0.87, -0.26]).add(cbox(1.06, 0.4, 0.26, 0.07), 'coal', [0, 0.86, -0.88]).hazard([0, 0.86, -1.012], 0.8, 0.12, 9, [0, PI, 0]).add(cbox(0.7, 0.14, 0.5, 0.04), 'coal', [0, 1.14, -0.56]).vent([0, 1.215, -0.56], 0.5, 0.34, 6, [-PI / 2, 0, 0]).both(() => b.vent([0.502, 0.87, -0.44], 0.42, 0.22, 4, [0, PI / 2, 0]).add(cbox(0.07, 0.3, 0.4, 0.02), 'coal', [0.5, 0.86, 0.04]).bolts([0.538, 0.86, 0.04], 0.12, 4, 0.02, X)).rod([-0.36, 1.1, -0.68], [-0.38, 1.7, -0.72], 0.06, 'iron', 10).rod([-0.38, 1.67, -0.718], [-0.381, 1.71, -0.721], 0.044, 'lamp', 8).add(ring(0.07, 0.025, 0.12, 10), 'steel', [-0.371, 1.42, -0.702]);
      // sensor tower where a cab would be
      b.on({ k: 6, pv: [0, 1.1, -0.36], q: [0, 0, 0.6, 0.16] }, () => { b.add(drum(0.2, 0.1, 12), 'iron', [0, 1.13, -0.36]).add(cbox(0.56, 0.4, 0.46, 0.06, { top: [0.8, 0.74], lean: -0.03 }), 'shell', [0, 1.38, -0.34]).slit([0, 1.37, -0.115], 0.38, 0.05, 0.05).add(cbox(0.52, 0.05, 0.18, 0.015), 'coal', [0, 1.49, -0.12], [0.18, 0, 0]).both(() => b.add(cbox(0.1, 0.14, 0.14, 0.02), 'coal', [0.31, 1.44, -0.24]).lens([0.31, 1.45, -0.165], 0.04, { n: 9 })).rod([0.16, 1.55, -0.42], [0.2, 1.98, -0.5], 0.01, 'iron', 5).add(drum(0.06, 0.05, 9), 'lamp', [-0.14, 1.6, -0.36]); });
      // the arm: boom, stick, grapple. Each hangs on the one before
      const P1 = [1.05, 0.2], P2 = [2.42, 0.62], P3 = [2.2, 1.3], arm = k => ({ k, pv: [0, ...P1], q: [P2[0], P2[1], 0, 0], end: P3 }), yz = pts => pts.map(([y, z]) => [z, y]), side = [0, -PI / 2, 0];
      b.both(() => b.add(cbox(0.08, 0.34, 0.36, 0.02, { top: [1, 0.6] }), 'coal', [0.17, 1.14, 0.18]));
      b.on(arm(8), () => { b.add(plate(yz([[0.98, 0.1], [0.98, 0.3], [1.7, 0.42], [2.24, 0.72], [2.5, 0.72], [2.52, 0.52], [2.3, 0.36], [1.75, 0.12]]).map(([z, y]) => [z, y]), 0.2, 0.03), 'amber', [0, 0, 0], side).add(drum(0.09, 0.32, 10), 'steel', [0, ...P1], X).add(drum(0.08, 0.28, 10), 'steel', [0, ...P2], X).both(() => b.ram([0.15, 1.02, 0.42], [0.14, 1.78, 0.46], 0.05, 9).add(hose([[0.11, 1.2, 0.14], [0.13, 1.8, 0.16], [0.12, 2.35, 0.42]], 0.018, 8), 'rubber')).ram([0, 1.95, 0.16], [0, 2.56, 0.55], 0.045, 9).hazard([0.103, 2.0, 0.4], 0.22, 0.2, 4, [0, PI / 2, 0]); });
      b.on(arm(9), () => b.add(plate(yz([[2.56, 0.5], [2.6, 0.64], [2.3, 1.36], [2.12, 1.36], [2.14, 1.2], [2.34, 0.58]]), 0.16, 0.025), 'amber', [0, 0, 0], side).add(drum(0.065, 0.24, 9), 'steel', [0, ...P3], X).ram([0, 2.62, 0.7], [0, 2.32, 1.28], 0.034, 8));
      b.on(arm(10), () => { b.add(cbox(0.16, 0.14, 0.16, 0.03), 'coal', [0, 2.1, 1.3]).add(drum(0.13, 0.08, 12), 'steel', [0, 2.0, 1.3]).add(cbox(0.3, 0.1, 0.26, 0.03), 'frame', [0, 1.94, 1.3]);
        for (const f of [1, -1]) for (const x of [-0.13, 0.13]) b.add(plate([[0, 0], [f * 0.1, 0.03], [f * 0.19, -0.1], [f * 0.16, -0.22], [f * 0.04, -0.28], [f * 0.1, -0.19], [f * 0.1, -0.1]], 0.06, 0.014), 'iron', [x, 1.95, 1.3], [0, -PI / 2, 0]).ram([x, 2.03, 1.3 + f * 0.05], [x, 1.86, 1.3 + f * 0.17], 0.018, 6); // four hooked fingers, two on each face of the door
        const D = [0, 1.36, 1.3], r = [0.05, 0.1, 0.07]; b.add(cbox(0.52, 0.94, 0.055, 0.012), 'wood', D, r); const at = (x, y, z) => { const v = new T.Vector3(x, y, z).applyEuler(new T.Euler(...r)); return [D[0] + v.x, D[1] + v.y, D[2] + v.z]; };
        for (const f of [1, -1]) { for (const [x, y, h] of [[-0.115, 0.22, 0.36], [0.115, 0.22, 0.36], [-0.115, -0.23, 0.34], [0.115, -0.23, 0.34]]) b.add(cbox(0.17, h, 0.014, 0.006), 'wood2', at(x, y, f * 0.026), r); b.add(drum(0.022, 0.05, 8), 'brass', at(0.21, -0.01, f * 0.05), [PI / 2 + 0.08, 0, 0]); } b.add(slab(0.09, 0.05, 0.008), 'brass', at(0, 0.0, 0.032), r).add(slab(0.03, 0.16, 0.03), 'steel', at(-0.265, 0.28, 0), r).add(slab(0.03, 0.16, 0.03), 'steel', at(-0.265, -0.28, 0), r); });
      return b;
    },
    auditor() { // the last boss: a command unit on four long legs, a head full of lenses, its count in lit cells across the chest
      const b = new Bot({ bob: 0.06, mid: 1.4, roll: 0.025 }), s = walks('auditor', 0.35);
      b.add(cbox(1.1, 0.24, 0.98, 0.07), 'iron', [0, 1.34, 0]).add(cbox(1.3, 0.14, 1.12, 0.05, { top: 0.92 }), 'coal', [0, 1.49, 0]).add(cbox(1.16, 0.66, 0.84, 0.08, { top: [0.9, 0.86] }), 'wine', [0, 1.88, -0.03]).add(cbox(1.14, 0.1, 0.84, 0.03), 'coal', [0, 2.21, -0.05]).both(() => b.add(plate([[0.44, -0.28], [0.6, -0.3], [0.57, 0.24], [0.42, 0.3]], 0.1, 0.02), 'shell', [0, 1.86, 0.42], [-0.07, 0, 0]).vent([0.555, 1.88, -0.05], 0.44, 0.4, 7, [0, PI / 2, 0]));
      // the count: three rows of cells on polished rails
      b.add(cbox(0.9, 0.58, 0.06, 0.02), 'glass', [0, 1.86, 0.4], [-0.07, 0, 0]);
      for (let r = 0; r < 3; r++) { const y = 1.68 + r * 0.18, z = 0.452 - r * 0.012; b.rod([-0.43, y, z], [0.43, y, z], 0.012, 'chrome', 5); for (let i = 0; i < 6; i++) { const lit = i < 3 + r, x = -0.355 + i * 0.125 + (lit ? 0 : 0.085); b.add(drum(0.056, 0.062, 9), 'steel', [x, y, z], X).add(drum(0.06, 0.03, 9), lit ? 'eye' : 'iron', [x, y, z], X); } }
      // neck and head
      b.add(drum(0.24, 0.12, 14), 'iron', [0, 2.3, 0]).add(drum(0.15, 0.3, 12), 'rubber', [0, 2.44, 0]).both(() => b.ram([0.24, 2.24, 0.1], [0.2, 2.62, 0.08], 0.036, 8).add(hose([[0.2, 2.24, -0.24], [0.3, 2.44, -0.36], [0.22, 2.66, -0.2]], 0.026, 8), 'rubber').add(hose([[0.08, 2.24, -0.28], [0.12, 2.46, -0.42], [0.1, 2.68, -0.24]], 0.022, 8), 'rubber'));
      b.on({ k: 6, pv: [0, 2.6, 0], q: [0, 0, 0.65, 0.13] }, () => { b.add(cbox(0.52, 0.12, 0.42, 0.03), 'iron', [0, 2.62, 0]).add(cbox(0.78, 0.5, 0.5, 0.08, { top: [0.86, 0.86] }), 'shell', [0, 2.9, -0.02]).add(cbox(0.68, 0.42, 0.1, 0.03), 'coal', [0, 2.88, 0.24]).add(plate([[-0.42, 0], [0.42, 0], [0.34, 0.24], [-0.34, 0.24]], 0.05, 0.015), 'ash', [0, 3.13, 0.08], [1.75, 0, 0]);
        for (const [x, y, r] of [[-0.18, 2.94, 0.125], [0.17, 2.97, 0.09], [0.03, 2.76, 0.07], [0.25, 2.77, 0.052], [-0.26, 2.74, 0.044]]) b.lens([x, y, 0.33], r, { n: r > 0.1 ? 24 : r > 0.06 ? 18 : 12 });
        b.both(() => b.add(cbox(0.1, 0.34, 0.34, 0.03, { top: 0.85 }), 'coal', [0.41, 2.9, -0.04]).add(cbox(0.07, 0.2, 0.12, 0.02), 'frame', [0.42, 3.08, -0.16])).rod([0.42, 3.1, -0.16], [0.44, 3.72, -0.26], 0.014, 'steel', 5).rod([0.42, 3.1, -0.2], [0.47, 3.5, -0.34], 0.01, 'iron', 5).add(slab(0.03, 0.04, 0.03), 'eye', [0.44, 3.73, -0.262]).rod([-0.42, 3.1, -0.16], [-0.43, 3.44, -0.2], 0.012, 'steel', 5).add(plate([[-0.09, -0.07], [0.09, -0.07], [0.12, 0], [0.09, 0.07], [-0.09, 0.07], [-0.12, 0]], 0.03, 0.01), 'ash', [-0.43, 3.42, -0.18], [-0.35, 0.3, 0]).vent([0, 2.9, -0.28], 0.44, 0.28, 5, [0, PI, 0]); });
      b.on({ k: 5, pv: [0, 3.2, -0.08], q: [0, 0, 0, 1.6] }, () => b.rod([0, 3.12, -0.08], [0, 3.26, -0.08], 0.03, 'steel', 7).add(cbox(0.5, 0.1, 0.05, 0.015), 'ash', [0, 3.3, -0.08]).add(slab(0.44, 0.05, 0.02), 'iron', [0, 3.3, -0.05]));
      // cooling stack
      b.add(cbox(0.8, 0.62, 0.24, 0.04, { top: 0.88 }), 'coal', [0, 1.88, -0.53]).vent([0, 1.88, -0.66], 0.56, 0.42, 7, [0, PI, 0]).both(() => b.rod([0.28, 2.1, -0.54], [0.33, 2.62, -0.68], 0.05, 'iron', 9).rod([0.328, 2.59, -0.672], [0.332, 2.63, -0.683], 0.036, 'lamp', 8));
      b.both(() => { const S = [0.74, 2.02, 0], E = [0.86, 1.6, 0.06];
        b.add(drum(0.16, 0.26, 12), 'iron', [0.66, 2.02, 0], X);
        b.on({ k: 1, pv: S, q: [E[1], E[2], 0.06, -1.1] }, () => b.add(cbox(0.26, 0.24, 0.42, 0.05, { top: 0.78 }), 'wine', [0.84, 2.12, 0], [0, 0, -0.14]).rod(S, E, 0.075, 'frame', 8, 0.065).ram([0.84, 1.98, 0.13], [0.9, 1.64, 0.14], 0.03, 8));
        b.on({ k: 2, pv: S, q: [E[1], E[2], 0.06, -1.1] }, () => { const F = [0.9, 1.5, 0.62]; b.add(drum(0.1, 0.2, 10), 'iron', E, X).rod(E, F, 0.075, 'frame', 8, 0.06).add(cbox(0.17, 0.17, 0.32, 0.035), 'ash', [0.885, 1.56, 0.3], [0.18, 0, 0]).ram([0.88, 1.72, 0.12], [0.9, 1.62, 0.56], 0.025, 7).add(drum(0.18, 0.44, 14, 0.03), 'iron', [0.9, 1.5, 0.68], X).add(ring(0.172, 0.05, 0.06, 14), 'steel', [1.06, 1.5, 0.68], X).add(ring(0.172, 0.05, 0.06, 14), 'steel', [0.74, 1.5, 0.68], X).add(drum(0.13, 0.5, 12), 'oxide', [0.9, 1.5, 0.68], X); });
        for (const [z, ph] of [[1, 0], [-1, PI]]) { const Hp = [0.5, 1.4, z * 0.36], K = [0.68, 0.98, z * 0.72], A = [0.76, 0.16, z * 0.56];
          b.leg({ hip: Hp, knee: K, ankle: A, ph, stride: s, lift: 0.26 },
            () => b.add(drum(0.14, 0.2, 11), 'iron', [0.52, 1.4, z * 0.36], X).rod(Hp, K, 0.095, 'frame', 8, 0.08).add(cbox(0.2, 0.44, 0.17, 0.04), 'wine', [0.62, 1.22, z * 0.55], [z * -0.7, 0, 0.2]).ram([0.54, 1.24, z * 0.24], [0.66, 0.96, z * 0.58], 0.032, 7),
            () => b.add(drum(0.11, 0.24, 11), 'iron', K, X).rod(K, A, 0.085, 'frame', 8, 0.05).add(cbox(0.17, 0.52, 0.17, 0.035, { top: 1.12 }), 'coal', [0.715, 0.7, z * 0.67], [z * 0.19, 0, 0.1]).add(cbox(0.06, 0.4, 0.1, 0.015), 'shell', [0.81, 0.72, z * 0.675], [z * 0.19, 0, 0.1]).ram([0.69, 0.86, z * 0.56], [0.75, 0.3, z * 0.48], 0.026, 7),
            () => { b.add(drum(0.07, 0.18, 9), 'iron', A, X).add(cbox(0.24, 0.12, 0.24, 0.03, { top: 0.7 }), 'coal', [0.76, 0.08, z * 0.56]); for (const a of [-0.5, 0.5, PI]) b.add(cbox(0.09, 0.07, 0.2, 0.02, { top: 0.7 }), 'steel', [0.76 + Math.sin(a) * 0.16, 0.035, z * 0.56 + Math.cos(a) * 0.16], [0, a, 0]); }); } });
      return b;
    }
  };

  const RIG = `
    attribute vec3 aPv; attribute vec4 aK, aQ, aMt, iAnim, iTint;
    /* iAnim: walk phase, walking 0..1, blow 0..1, flash; iTint: rgb, clock in seconds */
    vec2 at(float a) { return vec2(cos(a), sin(a)); }
    vec2 swing(vec2 v, vec2 c) { return vec2(v.x * c.x - v.y * c.y, v.x * c.y + v.y * c.x); }
    vec2 between(vec2 u, vec2 v) { vec2 q = vec2(dot(u, v), u.x * v.y - u.y * v.x); return q / max(length(q), 1e-5); }
    void bend(inout vec3 p, inout vec3 n, vec2 c, vec2 t) { p.yz = swing(p.yz - c, t) + c; n.yz = swing(n.yz, t); }
    void rig(inout vec3 p, inout vec3 n) {
      float k = aK.x, ph = iAnim.x, go = iAnim.y, hit = iAnim.z, clock = iTint.w, bob = aMt.y, side = aPv.x < 0. ? -1. : 1.;
      float beat = abs(cos(ph - .35)); beat *= beat; beat *= beat;
      vec2 lift = vec2(-bob * (go * beat + hit * .9 + (1. - go) * (.10 + .10 * sin(clock * 1.7))), hit * (bob * 1.1 + step(.001, bob) * .05)); // the whole body: down on every step, forward into a blow
      if (k > 10.5 && k < 13.5) { // a leg: the foot is set down and stays, the knee follows
        float a = ph + aQ.z; vec2 H = aPv.yz, K = aQ.xy, A = aMt.zw, H1 = H + lift, A1 = A + vec2(max(0., sin(a)) * abs(aPv.x), -cos(a) * aQ.w) * go, d = A1 - H1;
        float l1 = length(K - H), l2 = length(A - K), l = min(length(d), (l1 + l2) * .9985); vec2 dir = normalize(d), u = K - H, w = A - H;
        float s = u.x * w.y - u.y * w.x > 0. ? -1. : 1., c = clamp((l1 * l1 + l * l - l2 * l2) / (2. * l1 * l), -1., 1.); vec2 K1 = H1 + l1 * swing(dir, vec2(c, s * sqrt(1. - c * c))), E1 = H1 + dir * l;
        if (k < 11.5) { vec2 t = between(K - H, K1 - H1); p.yz = swing(p.yz - H, t) + H1; n.yz = swing(n.yz, t); }
        else if (k < 12.5) { vec2 t = between(A - K, E1 - K1); p.yz = swing(p.yz - K, t) + K1; n.yz = swing(n.yz, t); }
        else { vec2 t = at(max(0., sin(a)) * .45 * go); p.yz = swing(p.yz - A, t) + E1; n.yz = swing(n.yz, t); }
        return;
      }
      if (k > 13.5 && k < 14.5) { // a track link creeps along its loop by less than one link, then starts over
        float f = fract(ph * aQ.z) * aQ.w;
        if (aQ.x < .5) p.z -= f; else if (aQ.x > 1.5 && aQ.x < 2.5) p.z += f; else bend(p, n, aPv.yz, at(f / aQ.y)); return;
      }
      if (k > .5 && k < 2.5) { float up = 4. * hit * (1. - hit), a = aQ.z * cos(ph) * go * side * (1. - hit) + aQ.w * (1.35 * up + .5 * hit) + .02 * sin(clock * 1.3); if (k > 1.5) bend(p, n, aQ.xy, at(aQ.w * (.5 * up - .62 * hit) - abs(aQ.z) * .5 * go * (1. - hit))); /* the arm goes up on the way, and is down and straight when the blow lands */ bend(p, n, aPv.yz, at(a)); }
      else if (k > 2.5 && k < 3.5) { vec2 t = at(ph * aQ.w + clock * aQ.z); p.xy = swing(p.xy - aPv.xy, t) + aPv.xy; n.xy = swing(n.xy, t); }
      else if (k > 3.5 && k < 4.5) p.z += aQ.w * hit;
      else if (k > 4.5 && k < 6.5) { vec2 t = at(k < 5.5 ? mod(clock * aQ.w, 6.2832) : aQ.w * sin(clock * aQ.z + aQ.x)); p.zx = swing(p.zx - aPv.zx, t) + aPv.zx; n.zx = swing(n.zx, t); }
      else if (k > 6.5 && k < 7.5) bend(p, n, aPv.yz, at(aQ.w * sin(clock * aQ.z) + aQ.y * hit));
      else if (k > 7.5 && k < 10.5) { float a = .62 * hit + .03 * sin(clock * .7), e = -.5 * hit + .05 * sin(clock * .9 + 1.); if (k > 9.5) bend(p, n, aMt.zw, at(-a - e + .07 * sin(clock * 1.4))); if (k > 8.5) bend(p, n, aQ.xy, at(e)); bend(p, n, aPv.yz, at(a)); p.z += hit * .1; return; }
      else if (k > 14.5 && k < 15.5) { // a spider's leg: out, forward and up from the hip
        float a = ph + aQ.z; vec2 up = at(side * .42 * max(0., sin(a)) * go), t = at(side * aQ.w * cos(a) * go);
        p.xy = swing(p.xy - aPv.xy, up) + aPv.xy; n.xy = swing(n.xy, up); p.zx = swing(p.zx - aPv.zx, t) + aPv.zx; n.zx = swing(n.zx, t); p.yz += lift * .5; return;
      }
      else if (k > 15.5 && k < 16.5) bend(p, n, aPv.yz, at(ph * aQ.w));
      else if (k > 16.5) { vec2 t = at(aQ.w * sin(clock * aQ.z)); p.xy = swing(p.xy - aPv.xy, t) + aPv.xy; n.xy = swing(n.xy, t); bend(p, n, aPv.yz, at(-hit * .8)); }
      if (aMt.w != 0.) { vec2 t = at(aMt.w * sin(ph) * go); p.xy = swing(p.xy - vec2(0., aMt.z), t) + vec2(0., aMt.z); n.xy = swing(n.xy, t); }
      if (aK.y > 0.) bend(p, n, vec2(aMt.z, 0.), at(aK.y * go));
      p.yz += lift;
    }`;

  const cache = {}, model = name => cache[name] || (cache[name] = BOTS[name]().geo());
  root.Robots = { paceOf: n => (model(n), pace[n]), kit: { Shape, cbox, slab, plate, turn, drum, ring, hose, X, Z }, model, pace, names: Object.keys(BOTS), has: n => Object.prototype.hasOwnProperty.call(BOTS, n), material: () => root.Surface.robot(RIG), depth: () => root.Surface.figureDepth(RIG), RIG };
})(typeof globalThis !== 'undefined' ? globalThis : this);
