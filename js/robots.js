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
    s.plated = true; return s;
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
    s.plated = true; return s;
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
  const L = { shell: ['#cfccc2', 1], ash: ['#94979a', 1], coal: ['#3b3d42', 1], black: ['#202226', 1], oxide: ['#9c2d22', 1], wine: ['#7a2a36', 1], amber: ['#d29a26', 1], rust: ['#a4552a', 1], frame: ['#55585e', 2], iron: ['#35373c', 2], steel: ['#9a9da2', 2], brass: ['#c09544', 2], chrome: ['#dfe3e8', 3], glass: ['#0b0c10', 3], rubber: ['#1b1c1f', 0], wood: ['#4c86a6', 0], wood2: ['#76acc6', 0], paper: ['#d8d0bd', 0], eye: ['#ff4230', 0, 1], lamp: ['#ffb54a', 0, 1], team: ['#ffffff', 1, 0, 1], hull: ['#242730', 1], plate2: ['#3d424e', 1], trim: ['#c5c8cf', 2], accent: ['#8c2224', 1], spine: ['#16181f', 2], metal: ['#7b8290', 2], visor: ['#090a0e', 3], core: ['#ff3b28', 0, 1], volt: ['#b58cff', 0, 1], weld: ['#8fe4ff', 0, 1], glow2: ['#ff9933', 0, 1] };

  class Bot {
    constructor(o = {}) { this.pos = []; this.nor = []; this.col = []; this.pv = []; this.k = []; this.q = []; this.mt = []; this.parts = []; this.side = 1; this.o = Object.assign({ bob: 0, mid: 0.5, roll: 0, lean: 0 }, o); this.b = { k: 0 }; }
    add(s, look, p = [0, 0, 0], r = [0, 0, 0], sc) {
      this.parts.push(this.pos.length / 3);
      if (s.plated && L[look][1] === 1 && !L[look][2]) s = armor(s);
      const m = r.isMatrix4 ? r : new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), sc ? new T.Vector3(...sc) : new T.Vector3(1, 1, 1)), nm = new T.Matrix3().getNormalMatrix(m), v = new T.Vector3(), [c, mat, glow, tint] = L[look], col = new T.Color(c), f = this.side, b = this.b, O = this.o, pv = b.pv || [0, 0, 0], q = b.q || [0, 0, 0, 0], leg = b.k > 10.5 && b.k < 13.5, chain = b.k > 7.5 && b.k < 10.5;
      for (let i = 0; i < s.p.length; i++) { const j = f > 0 ? i : i - i % 3 + 2 - i % 3; v.set(...s.p[j]).applyMatrix4(m); this.pos.push(v.x * f, v.y, v.z); v.set(...s.n[j]).applyMatrix3(nm).normalize(); this.nor.push(v.x * f, v.y, v.z);
        const lit = s.dim ? s.dim[j] : 1; this.col.push(col.r * lit, col.g * lit, col.b * lit); this.pv.push(pv[0] * f, pv[1], pv[2]); this.k.push(b.k, O.lean, tint || 0, glow || 0); this.q.push(q[0], q[1], q[2] + (f < 0 && b.turn ? PI : 0), q[3]); this.mt.push(mat + s.e[j] * 0.4, b.still ? 0 : O.bob, leg || chain ? b.end[0] : O.mid, leg || chain ? b.end[1] : b.still ? 0 : O.roll); }
      return this;
    }
    on(bone, fn) { const was = this.b; this.b = bone; fn(this); this.b = was; return this; }
    both(fn) { fn(this); this.side = -1; fn(this); this.side = 1; return this; } // the left side is a true mirror of the right
    rod(a, b, r, look = 'steel', n = 6, r2) { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), l = d.length(); return this.add(r2 == null ? drum(r, l, n, 0.001) : turn([[0, -l / 2], [r, -l / 2], [r2, l / 2], [0, l / 2]], n), look, 0, new T.Matrix4().compose(A.add(B).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), new T.Vector3(1, 1, 1))); }
    ram(a, b, r, n = 8) { const at = t => a.map((v, i) => v + (b[i] - v) * t); return this.rod(a, at(0.58), r, 'iron', n).rod(at(0.55), at(0.61), r * 1.22, 'steel', n).rod(at(0.6), b, r * 0.52, 'chrome', 6); } // a hydraulic cylinder and its polished rod
    lens(p, r, o = {}) { const t = o.r || [0, 0, 0], q = new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...t)), new T.Vector3(1, 1, 1)), n = o.n || 12, put = (s, look, z) => this.add(s, look, 0, q.clone().multiply(new T.Matrix4().makeTranslation(0, 0, z)).multiply(new T.Matrix4().makeRotationX(PI / 2)));
      put(turn([[r * 1.35, -r * 0.5], [r * 1.35, r * 0.25, 1], [r * 1.22, r * 0.42], [r, r * 0.42], [r * 0.9, r * 0.1]], n), o.rim || 'iron', 0); put(turn([[r * 0.92, 0], [r * 0.6, r * 0.16], [0, r * 0.24]], n), 'glass', r * 0.05); put(turn([[r * 0.62, 0], [r * 0.4, r * 0.12], [0, r * 0.17]], n), o.glow || 'eye', r * 0.18); return this; }
    slit(p, w, h, d = 0.03) { return this.add(cbox(w * 1.22, h * 2.6, d, 0.008), 'glass', p).add(slab(w, h, d), 'eye', [p[0], p[1], p[2] + d * 0.35]); }
    vent(p, w, h, n, r = [0, 0, 0], look = 'iron') { const q = new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), new T.Vector3(1, 1, 1)); this.add(slab(w, h, 0.02), 'rubber', 0, q); for (let i = 0; i < n; i++) this.add(slab(w * 0.94, h / n * 0.5, 0.05), look, 0, q.clone().multiply(new T.Matrix4().makeTranslation(0, h * ((i + 0.5) / n - 0.5), 0.015)).multiply(new T.Matrix4().makeRotationX(0.6))); return this; }
    hazard(p, w, h, n, r = [0, 0, 0], a = 'amber', b = 'black') { const q = new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), new T.Vector3(1, 1, 1)), s = w / n; for (let i = 0; i < n; i++) { const x = -w / 2 + i * s, k = h * 0.5, sh = new Shape().poly([[Math.max(-w / 2, x - k / 2), -h / 2, 0], [Math.min(w / 2, x + s - k / 2), -h / 2, 0], [Math.min(w / 2, x + s + k / 2), h / 2, 0], [Math.max(-w / 2, x + k / 2), h / 2, 0]], 0, [0, 0, -1]); this.add(sh, i % 2 ? b : a, 0, q); } return this; }
    bolts(p, r, n, s, axis = Z) { for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 2 * PI; this.add(drum(s, s * 1.1, 6, s * 0.2), 'steel', axis === X ? [p[0], p[1] + Math.cos(a) * r, p[2] + Math.sin(a) * r] : [p[0] + Math.sin(a) * r, p[1] + Math.cos(a) * r, p[2]], axis); } return this; }
    // A leg in three pieces. hip, knee and ankle are [x, y, z]; the left one is half a step behind the right.
    leg(o, thigh, shin, foot) { const q = [o.knee[1], o.knee[2], o.ph || 0, o.stride], end = [o.ankle[1], o.ankle[2]], pv = [o.lift, o.hip[1], o.hip[2]], bone = k => ({ k, pv, q, end, turn: true }), f = this.side; this.side = 1; pv[0] = o.lift * f; this.side = f; this.on(bone(11), thigh).on(bone(12), shin).on(bone(13), foot); return this; }
    geo(more) { const g = new T.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new T.Float32BufferAttribute(a, s)); f('position', this.pos, 3); f('normal', this.nor, 3); f('color', this.col, 3); f('aPv', this.pv, 3); f('aK', this.k, 4); f('aQ', this.q, 4); f('aMt', this.mt, 4); if (more) for (const k in more) f(k, more[k], 4); return weld(g); }
  }
  /* Armor: every flat, painted side of a box or plate that is large enough gets a raised panel with a dark seam round it and a rivet in each corner.
     A side is found by its plane. Wide ones are split across, as real plating is. */
  function armor(s) {
    const out = { p: s.p.slice(), n: s.n.slice(), e: s.e.slice(), dim: s.p.map(() => 1) }, sides = new Map(), V = a => new T.Vector3(...a), A = new T.Vector3(), B = new T.Vector3();
    for (let i = 0; i < s.p.length; i += 3) {
      const a = V(s.p[i]), n = A.subVectors(V(s.p[i + 1]), a).cross(B.subVectors(V(s.p[i + 2]), a)).clone(), area = n.length() / 2; if (area < 1e-7) continue; n.normalize();
      const key = [n.x * 50, n.y * 50, n.z * 50, n.dot(a) * 500].map(Math.round).join(), q = sides.get(key) || { n, area: 0, pts: [] }; q.area += area; for (let j = 0; j < 3; j++) q.pts.push(V(s.p[i + j])); sides.set(key, q);
    }
    for (const { n, area, pts } of sides.values()) if (area > 0.002) {
      const long = pts.reduce((m, v) => { const d = v.clone().sub(pts[0]); return d.lengthSq() > m.lengthSq() ? d : m; }, new T.Vector3()).normalize(), side = Math.abs(n.y) > 0.8 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0), u = (Math.abs(side.dot(n)) < 0.95 ? side : long).clone().addScaledVector(n, -side.dot(n)).normalize(), v = n.clone().cross(u), o = pts[0];
      const flat = hull(pts.map(q => { const d = q.clone().sub(o); return [d.dot(u), d.dot(v)]; })); if (Math.abs(size(flat) - area) > area * 0.03) continue; // only sides without dents
      const span = k => { const c = flat.map(q => q[k]); return [Math.min(...c), Math.max(...c)]; }, U = span(0), W = span(1), lu = U[1] - U[0], lw = W[1] - W[0], k = lu > lw ? 0 : 1, [lo, hi] = k ? W : U; if (Math.min(lu, lw) < 0.042) continue;
      const rows = Math.min(3, Math.max(1, Math.round((hi - lo) / 0.3))), gap = Math.min(0.02, Math.min(lu, lw) * 0.12), rise = gap * 0.5, at = (q, h) => o.clone().addScaledVector(u, q[0]).addScaledVector(v, q[1]).addScaledVector(n, h).toArray();
      const tri = (a, b, c, e, dim) => { const m = A.subVectors(V(b), V(a)).cross(B.subVectors(V(c), V(a))).normalize().toArray(); out.p.push(a, b, c); out.n.push(m, m, m); out.e.push(e, e, e); out.dim.push(...dim); };
      for (let r = 0; r < rows; r++) {
        const cut = (hi - lo) / rows, from = lo + r * cut, to = from + cut, part = shrink(clip(clip(flat, k, from, 1), k, to, -1), gap), top = shrink(part, rise * 0.8); if (part.length < 3 || top.length !== part.length || size(top) < 0.0008) continue;
        for (let i = 0; i < part.length; i++) { const j = (i + 1) % part.length, a = at(part[i], 0), b = at(part[j], 0), c = at(top[j], rise), d = at(top[i], rise); tri(a, b, c, 1, [0.3, 0.3, 1.35]); tri(a, c, d, 1, [0.3, 1.35, 1.35]); if (i > 1) tri(at(top[0], rise), at(top[i - 1], rise), at(top[i], rise), 0, [1, 1, 1]); }
        const nails = shrink(top, 0.02); if (nails.length === top.length && size(nails) > 0.002 && nails.length < 7) for (const c of nails) { const R = 0.0075, ring = [0, 1, 2, 3, 4].map(i => [c[0] + Math.cos(i * 1.2566) * R, c[1] + Math.sin(i * 1.2566) * R]); for (let i = 0; i < 5; i++) tri(at(ring[i], rise), at(ring[(i + 1) % 5], rise), at(c, rise + 0.006), 1, [0.4, 0.4, 1.25]); }
      }
    }
    return out;
  }
  // Flat outlines, counter-clockwise: the area, the outline round some points, one side of a line, and the same outline drawn further in.
  const size = q => q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
  function hull(pts) { const q = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = l => { const h = []; for (const c of l) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (c[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (c[0] - h[h.length - 2][0]) < 1e-7) h.pop(); h.push(c); } h.pop(); return h; }; return half(q).concat(half(q.reverse())); }
  function clip(q, k, at, way) { const out = []; q.forEach((a, i) => { const b = q[(i + 1) % q.length], x = (a[k] - at) * way, y = (b[k] - at) * way; if (x >= 0) out.push(a); if (x * y < -1e-12) { const t = x / (x - y); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }); return hull(out); }
  function shrink(q, by) { // move every side in; an outline too thin for that comes back empty
    const n = q.length, L = q.map((a, i) => { const b = q[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; return [nx, ny, nx * a[0] + ny * a[1] + by]; });
    const out = L.map((a, i) => { const b = L[(i + n - 1) % n], d = b[0] * a[1] - b[1] * a[0]; return Math.abs(d) < 1e-4 ? null : [(b[2] * a[1] - b[1] * a[2]) / d, (b[0] * a[2] - b[2] * a[0]) / d]; }); return out.every(c => c && L.every(l => l[0] * c[0] + l[1] * c[1] > l[2] - 1e-6)) ? out : [];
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
    courier() { // never stops: one big wheel, a hunched frame over it, parcels strapped behind, a headlamp
      const b = new Bot({ bob: 0.018, mid: 0.36, roll: 0.05, lean: 0.26 }), W = [0, 0.37, 0]; pace.courier = 2;
      b.on({ k: 16, pv: W, q: [0, 0, 0, 1.2], still: true }, () => { b.add(ring(0.315, 0.11, 0.15, 20), 'rubber', W, X).add(ring(0.25, 0.035, 0.17, 16), 'steel', W, X).add(drum(0.075, 0.2, 10), 'iron', W, X); for (let i = 0; i < 5; i++) { const a = i * PI * 0.4; b.rod([0, W[1], 0], [0, W[1] + Math.cos(a) * 0.25, Math.sin(a) * 0.25], 0.02, 'frame', 5); } for (let i = 0; i < 12; i++) { const a = i * PI / 6; b.add(slab(0.16, 0.03, 0.05), 'iron', [0, W[1] + Math.cos(a) * 0.372, Math.sin(a) * 0.372], [a, 0, 0]); } });
      b.both(() => { b.add(plate([[-0.1, -0.06], [0.08, -0.08], [0.2, 0.3], [0.16, 0.46], [0.02, 0.46], [-0.02, 0.3]], 0.045, 0.012), 'ash', [0.145, 0.4, 0], [0, -PI / 2, 0]).ram([0.16, 0.42, -0.05], [0.13, 0.78, -0.2], 0.02, 6).add(drum(0.05, 0.07, 8), 'steel', [0.16, W[1], 0], X); });
      b.add(plate([[-0.34, 0.0], [0.22, -0.02], [0.4, 0.1], [0.36, 0.24], [0.12, 0.34], [-0.3, 0.24]], 0.26, 0.035), 'shell', [0, 0.78, 0], [0, -PI / 2, 0]).add(cbox(0.2, 0.05, 0.4, 0.015), 'coal', [0, 1.1, -0.02], [0.18, 0, 0]).both(() => b.add(slab(0.012, 0.03, 0.26), 'oxide', [0.137, 0.98, 0.04], [0.1, 0, 0]).add(cbox(0.05, 0.1, 0.3, 0.015), 'frame', [0.15, 0.84, 0.02]));
      b.lens([0, 0.93, 0.385], 0.075, { n: 12, glow: 'lamp' }).add(cbox(0.2, 0.035, 0.12, 0.01), 'iron', [0, 1.03, 0.37], [0.2, 0, 0]).both(() => b.add(slab(0.03, 0.02, 0.02), 'eye', [0.09, 0.84, 0.375]).rod([0.12, 0.98, 0.26], [0.27, 1.06, 0.3], 0.014, 'steel', 5).add(drum(0.026, 0.1, 7), 'rubber', [0.3, 1.075, 0.305], X));
      b.add(cbox(0.36, 0.3, 0.26, 0.03), 'wood', [0, 1.08, -0.4], [-0.12, 0, 0]).add(cbox(0.28, 0.16, 0.22, 0.02), 'paper', [0.02, 1.31, -0.41], [-0.12, 0.15, 0]).add(slab(0.37, 0.31, 0.035), 'rubber', [0, 1.08, -0.4], [-0.12, 0, 0]).add(slab(0.05, 0.312, 0.268), 'rubber', [0.08, 1.08, -0.4], [-0.12, 0, 0]).add(cbox(0.4, 0.03, 0.3, 0.01), 'frame', [0, 0.915, -0.38], [-0.12, 0, 0]).rod([-0.1, 1.05, -0.24], [-0.13, 1.55, -0.42], 0.008, 'iron', 4).add(slab(0.03, 0.03, 0.03), 'eye', [-0.13, 1.56, -0.42]);
      return b;
    },
    clerk() { // the one that mends: a stooped walker with a toolbox for a chest, spare plates on its back and a torch on a long arm
      const b = new Bot({ bob: 0.025, mid: 0.7, roll: 0.025, lean: 0.08 }), s = walks('clerk', 0.2);
      b.add(cbox(0.24, 0.12, 0.2, 0.025), 'frame', [0, 0.62, -0.02]).add(drum(0.08, 0.12, 9), 'rubber', [0, 0.73, 0]).add(cbox(0.4, 0.32, 0.26, 0.035, { top: [0.92, 1], lean: 0.05 }), 'amber', [0, 0.94, 0]).hazard([0, 0.83, 0.142], 0.34, 0.06, 7).add(cbox(0.3, 0.05, 0.05, 0.012), 'steel', [0, 0.99, 0.16]).add(cbox(0.1, 0.07, 0.04, 0.01), 'coal', [0, 0.95, 0.165]).both(() => b.add(drum(0.03, 0.03, 7), 'steel', [0.15, 1.05, 0.165], Z));
      [[-0.09, 'ash', 0.04], [-0.02, 'shell', 0], [0.06, 'ash', -0.05]].forEach(([x, look, t], i) => b.add(cbox(0.3, 0.42, 0.035, 0.012), look, [x * 0.5, 1.0 + i * 0.02, -0.19 - i * 0.05], [-0.1, 0, t * 3])); b.add(cbox(0.36, 0.05, 0.18, 0.012), 'iron', [0, 0.79, -0.23]).add(hose([[-0.16, 0.8, -0.2], [-0.32, 0.9, -0.12], [-0.3, 1.08, 0.02]], 0.022, 7), 'rubber');
      b.on({ k: 6, pv: [0, 1.12, 0.05], q: [0, 0, 1.6, 0.28] }, () => b.rod([0, 1.08, 0.03], [0, 1.22, 0.08], 0.035, 'rubber', 7).add(cbox(0.24, 0.15, 0.2, 0.03, { top: [0.85, 0.8] }), 'coal', [0, 1.29, 0.1]).add(plate([[-0.13, -0.07], [0.13, -0.07], [0.15, 0.05], [0.08, 0.11], [-0.08, 0.11], [-0.15, 0.05]], 0.03, 0.01), 'ash', [0, 1.3, 0.21], [-0.18, 0, 0]).add(slab(0.17, 0.045, 0.02), 'weld', [0, 1.305, 0.232], [-0.18, 0, 0]).rod([0.1, 1.34, 0.02], [0.12, 1.5, -0.03], 0.008, 'iron', 4).add(slab(0.03, 0.03, 0.03), 'weld', [0.12, 1.51, -0.03]));
      { const S = [0.27, 1.03, 0.02], E = [0.36, 0.98, 0.32], F = [0.3, 1.2, 0.62]; b.on({ k: 7, pv: [0, S[1], S[2]], q: [0, -0.35, 2.3, 0.12] }, () => b.add(drum(0.07, 0.12, 9), 'iron', S, X).rod(S, E, 0.04, 'frame', 6).add(drum(0.05, 0.08, 8), 'steel', E, X).rod(E, F, 0.032, 'ash', 6).ram([0.36, 1.05, 0.22], [0.32, 1.16, 0.5], 0.014, 5).add(turn([[0, -0.06], [0.035, -0.05], [0.035, 0.03], [0.018, 0.08], [0, 0.08]], 8), 'brass', [0.3, 1.23, 0.67], [1.1, 0, 0]).add(turn([[0, 0], [0.022, 0.02], [0, 0.12]], 7), 'weld', [0.3, 1.27, 0.73], [1.1, 0, 0]).add(hose([[0.24, 1.0, -0.08], [0.46, 0.88, 0.12], [0.4, 0.92, 0.36], [0.31, 1.14, 0.58]], 0.016, 9), 'oxide')); }
      { const S = [-0.26, 1.02, 0.02], E = [-0.32, 0.78, 0.02]; b.on({ k: 2, pv: S, q: [E[1], E[2], 0.4, -0.4] }, () => b.rod(S, E, 0.036, 'frame', 6).add(drum(0.045, 0.08, 7), 'iron', E, X).rod(E, [-0.31, 0.74, 0.26], 0.03, 'ash', 6)).on({ k: 2, pv: S, q: [E[1], E[2], 0.4, -0.4] }, () => b.add(cbox(0.2, 0.26, 0.02, 0.006), 'wood', [-0.27, 0.8, 0.32], [-0.9, 0, 0]).add(slab(0.16, 0.2, 0.012), 'paper', [-0.27, 0.812, 0.328], [-0.9, 0, 0])); }
      b.both(() => b.leg({ hip: [0.11, 0.6, 0], knee: [0.13, 0.34, 0.09], ankle: [0.13, 0.07, -0.02], stride: s, lift: 0.12 }, () => b.add(drum(0.055, 0.09, 8), 'iron', [0.11, 0.6, 0], X).rod([0.11, 0.6, 0], [0.13, 0.34, 0.09], 0.05, 'ash', 7, 0.042), () => b.add(drum(0.045, 0.1, 8), 'steel', [0.13, 0.34, 0.09], X).rod([0.13, 0.34, 0.09], [0.13, 0.08, -0.02], 0.036, 'frame', 7, 0.03).ram([0.15, 0.32, 0.03], [0.14, 0.12, -0.05], 0.013, 5), () => b.add(cbox(0.13, 0.06, 0.24, 0.018, { top: [0.8, 0.8] }), 'coal', [0.13, 0.03, 0.03])));
      return b;
    },
    mortar() { // squat and slow: four braced legs, a turntable, one short fat barrel pointed at the sky, shells racked behind
      const b = new Bot({ bob: 0.02, mid: 0.4 }), s = walks('mortar', 0.15);
      b.both(() => { for (const [z, i] of [[1, 0], [-1, 1]]) b.on({ k: 15, pv: [0.2, 0.34, z * 0.2], q: [0, 0, i * PI, s * 1.4], turn: true }, () => { const K = [0.46, 0.42, z * 0.4], F = [0.56, 0.05, z * 0.5]; b.rod([0.18, 0.34, z * 0.17], K, 0.07, 'frame', 7, 0.055).add(drum(0.075, 0.13, 8), 'iron', K, [PI / 2, 0, z * -0.8]).add(cbox(0.13, 0.34, 0.13, 0.025, { top: 0.85 }), 'ash', [0.52, 0.24, z * 0.46], [z * 0.2, 0, 0.26]).ram([0.3, 0.3, z * 0.28], [0.5, 0.16, z * 0.45], 0.022, 6).add(cbox(0.2, 0.06, 0.2, 0.02, { top: 0.75 }), 'coal', [0.565, 0.03, z * 0.5], [0, z * PI / 4, 0]); }); });
      b.add(cbox(0.56, 0.2, 0.6, 0.05, { top: 0.85 }), 'coal', [0, 0.38, 0]).add(drum(0.27, 0.08, 16), 'steel', [0, 0.51, 0]).hazard([0, 0.38, 0.305], 0.44, 0.09, 7, [-0.12, 0, 0]);
      b.on({ k: 6, pv: [0, 0.5, 0], q: [0, 0, 0.6, 0.06] }, () => { b.both(() => b.add(plate([[-0.22, 0], [0.24, 0], [0.18, 0.28], [0.04, 0.4], [-0.1, 0.36]], 0.07, 0.018), 'shell', [0.24, 0.54, 0], [0, -PI / 2, 0]).add(drum(0.075, 0.1, 10), 'iron', [0.27, 0.82, 0.04], X).bolts([0.32, 0.82, 0.04], 0.05, 5, 0.012, X)).add(cbox(0.5, 0.24, 0.16, 0.03), 'ash', [0, 0.66, -0.32]).vent([0, 0.67, -0.405], 0.3, 0.13, 4, [0, PI, 0]); for (let i = 0; i < 4; i++) b.add(turn([[0, -0.11], [0.05, -0.11], [0.052, 0.05], [0.03, 0.11], [0, 0.125]], 9), i % 2 ? 'oxide' : 'brass', [-0.18 + i * 0.12, 0.87, -0.32]); b.add(cbox(0.14, 0.1, 0.1, 0.02), 'coal', [-0.2, 0.68, 0.28]).lens([-0.2, 0.685, 0.335], 0.04, { n: 10 }).slit([0.1, 0.62, 0.27], 0.18, 0.025); });
      b.on({ k: 4, pv: [0, 0.82, 0], q: [0, 0, 0, -0.16] }, () => { const t = [0.62, 0, 0], at = d => [0, 0.82 + Math.cos(0.62) * d, 0.04 + Math.sin(0.62) * d]; b.add(turn([[0, -0.24], [0.16, -0.22, 1], [0.19, -0.14], [0.19, 0.1, 1], [0.165, 0.14], [0.165, 0.4, 1], [0.2, 0.42], [0.2, 0.52, 1], [0.185, 0.54], [0.135, 0.54], [0.12, 0.2], [0, 0.2]], 16), 'iron', at(0), t).add(ring(0.185, 0.03, 0.05, 16), 'amber', at(0.24), t).add(ring(0.2, 0.025, 0.03, 16), 'steel', at(0.04), t).add(drum(0.1, 0.02, 12), 'eye', at(0.22), t).both(() => b.ram([0.17, 0.72, 0.2], [0.13, 1.06, 0.36], 0.026, 7)); });
      return b;
    },
    puller() { // broad and stooped, a coil humming on its back, a two-pronged fork for each hand: it takes the power out of what it comes near
      const b = new Bot({ bob: 0.04, mid: 0.75, roll: 0.04, lean: 0.1 }), s = walks('puller', 0.23);
      b.add(cbox(0.36, 0.16, 0.26, 0.03), 'iron', [0, 0.66, 0]).add(drum(0.13, 0.12, 10), 'rubber', [0, 0.78, 0]).add(cbox(0.66, 0.44, 0.42, 0.06, { top: [1.14, 0.92], lean: 0.05 }), 'coal', [0, 1.04, 0]).add(cbox(0.38, 0.3, 0.08, 0.03), 'frame', [0, 1.02, 0.24]).both(() => { b.add(slab(0.05, 0.22, 0.03), 'volt', [0.1, 1.02, 0.283]).add(slab(0.02, 0.24, 0.05), 'iron', [0.145, 1.02, 0.285]).add(plate([[0.02, -0.2], [0.2, -0.16], [0.26, 0.1], [0.14, 0.2], [0.02, 0.18]], 0.05, 0.014), 'wine', [0.16, 1.05, 0.23], [-0.06, 0.35, 0]); }).add(slab(0.03, 0.24, 0.05), 'iron', [0, 1.02, 0.285]);
      b.add(cbox(0.4, 0.1, 0.24, 0.02), 'iron', [0, 1.27, -0.18]); for (let i = 0; i < 5; i++) b.add(ring(0.15 - i * 0.012, 0.05, 0.05, 14), i % 2 ? 'brass' : 'oxide', [0, 1.36 + i * 0.075, -0.2]); b.rod([0, 1.3, -0.2], [0, 1.76, -0.2], 0.05, 'steel', 8).add(turn([[0, -0.08], [0.09, -0.05], [0.11, 0.02], [0.07, 0.09], [0, 0.11]], 12), 'volt', [0, 1.8, -0.2]).both(() => b.rod([0.18, 1.3, -0.2], [0.2, 1.6, -0.22], 0.02, 'iron', 6).add(drum(0.04, 0.05, 8), 'volt', [0.2, 1.62, -0.22]));
      b.on({ k: 6, pv: [0, 1.24, 0.16], q: [0, 0, 0.9, 0.18] }, () => b.add(cbox(0.26, 0.15, 0.22, 0.035, { top: [0.8, 0.7] }), 'ash', [0, 1.31, 0.2]).slit([0, 1.31, 0.31], 0.17, 0.028).add(cbox(0.3, 0.04, 0.14, 0.012), 'coal', [0, 1.385, 0.22]));
      b.both(() => { const S = [0.44, 1.18, 0], E = [0.54, 0.84, 0.02]; b.on({ k: 1, pv: S, q: [E[1], E[2], 0.5, -0.8] }, () => b.add(cbox(0.24, 0.2, 0.28, 0.04, { top: 0.8 }), 'wine', [0.46, 1.24, 0]).rod(S, E, 0.075, 'frame', 8, 0.06)).on({ k: 2, pv: S, q: [E[1], E[2], 0.5, -0.8] }, () => { b.add(drum(0.08, 0.13, 9), 'steel', E, X).add(cbox(0.17, 0.32, 0.18, 0.03, { top: 0.85 }), 'ash', [0.55, 0.7, 0.16], [-0.95, 0, 0]).add(hose([[0.47, 1.1, -0.12], [0.68, 0.92, -0.1], [0.62, 0.74, 0.1]], 0.024, 8), 'rubber').add(cbox(0.2, 0.09, 0.1, 0.02), 'iron', [0.555, 0.61, 0.32]); for (const x of [-0.06, 0.06]) b.add(cbox(0.035, 0.05, 0.3, 0.01, { top: 0.8 }), 'brass', [0.555 + x, 0.61, 0.5]).add(slab(0.02, 0.03, 0.06), 'volt', [0.555 + x, 0.61, 0.66]); }); });
      b.both(() => b.leg({ hip: [0.17, 0.62, 0], knee: [0.2, 0.36, 0.1], ankle: [0.2, 0.09, -0.03], stride: s, lift: 0.12 }, () => b.add(drum(0.085, 0.12, 9), 'iron', [0.17, 0.62, 0], X).add(cbox(0.17, 0.28, 0.19, 0.03), 'coal', [0.19, 0.49, 0.05], [-0.37, 0, 0]), () => b.add(drum(0.07, 0.17, 9), 'steel', [0.2, 0.36, 0.1], X).add(cbox(0.17, 0.28, 0.18, 0.03, { top: 0.85 }), 'ash', [0.2, 0.22, 0.05], [0.42, 0, 0]), () => b.add(cbox(0.22, 0.09, 0.32, 0.025, { top: 0.78 }), 'coal', [0.2, 0.045, 0.03]).add(drum(0.05, 0.18, 7), 'iron', [0.2, 0.1, -0.03], X)));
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
    bailiff() { // boss: heavy alien mecha dreadnought with a spinning gyro-plasma chest core and dorsal wing pylons
      const b = new Bot({ bob: 0.065, mid: 1.05, roll: 0.045, lean: 0.08 }), s = walks('bailiff', 0.42), C = [0, 1.44, 0.44];
      b.add(cbox(0.58, 0.24, 0.46, 0.05, { top: [0.85, 0.85] }), 'spine', [0, 0.90, -0.04]).add(turn([[0.18, -0.14], [0.24, -0.06, 1], [0.21, 0.12, 1], [0.28, 0.22]], 10), 'metal', [0, 1.08, -0.04]).add(plate([[-0.18, 0.18], [0.18, 0.18], [0.11, -0.22], [0, -0.30], [-0.11, -0.22]], 0.11, 0.02), 'hull', [0, 0.86, 0.25], [0.16, 0, 0]).add(slab(0.055, 0.22, 0.03), 'core', [0, 0.86, 0.31], [0.16, 0, 0]);
      b.both(() => b.add(plate([[0.22, 0.12], [0.46, 0.02], [0.40, -0.26], [0.20, -0.18]], 0.08, 0.018), 'plate2', [0, 0.92, 0.05], [0, -0.25, 0.15]).ram([0.20, 0.96, 0.12], [0.30, 1.24, 0.16], 0.03, 7).ram([0.22, 0.96, -0.16], [0.28, 1.24, -0.22], 0.03, 7));
      b.add(cbox(0.86, 0.72, 0.74, 0.08, { top: [1.34, 1.04], lean: 0.08 }), 'hull', [0, 1.50, -0.02]).add(cbox(0.64, 0.22, 0.62, 0.05, { top: [1.22, 1.1] }), 'spine', [0, 1.14, -0.02]);
      b.both(() => b.add(plate([[0.26, -0.34], [0.68, -0.16], [0.74, 0.28], [0.42, 0.42], [0.24, 0.22], [0.38, 0.0]], 0.13, 0.025), 'plate2', [0, 1.50, 0.34], [-0.12, 0.18, 0]).add(plate([[0.36, -0.22], [0.62, -0.08], [0.66, 0.22], [0.44, 0.30]], 0.05, 0.012), 'accent', [0, 1.52, 0.42], [-0.12, 0.22, 0]).add(slab(0.032, 0.28, 0.03), 'glow2', [0.54, 1.50, 0.44], [-0.12, 0.22, -0.14]).add(plate([[0.18, 0], [0.46, 0.06], [0.40, 0.30], [0.20, 0.22]], 0.08, 0.016), 'trim', [0, 1.84, 0.12], [0.22, 0.35, -0.12]));
      // gyro-plasma chest core
      b.add(turn([[0.22, -0.08], [0.38, -0.08], [0.38, 0.02, 1], [0.33, 0.06], [0.25, 0.04]], 18), 'spine', C, Z).add(turn([[0, -0.02], [0.22, 0.0], [0.22, 0.07], [0.16, 0.10], [0, 0.10]], 16), 'visor', C, Z).add(ring(0.18, 0.045, 0.035, 16), 'core', [0, C[1], C[2] + 0.075], Z).add(turn([[0, 0.02], [0.09, 0.05], [0.11, 0.11], [0.06, 0.16], [0, 0.18]], 12), 'glow2', [0, C[1], C[2] + 0.04], Z);
      b.on({ k: 3, pv: C, q: [0, 0, 1.4, 0.9] }, () => { b.add(ring(0.31, 0.045, 0.06, 12), 'trim', [0, C[1], C[2] + 0.11], Z); for (let i = 0; i < 4; i++) { const a = i * PI / 2; b.add(cbox(0.06, 0.13, 0.07, 0.015), 'hull', [Math.sin(a) * 0.29, C[1] + Math.cos(a) * 0.29, C[2] + 0.13], [0, 0, -a]).add(cbox(0.026, 0.12, 0.04, 0.008), 'spine', [Math.sin(a) * 0.20, C[1] + Math.cos(a) * 0.20, C[2] + 0.12], [0, 0, -a]).add(slab(0.022, 0.07, 0.03), 'core', [Math.sin(a) * 0.26, C[1] + Math.cos(a) * 0.26, C[2] + 0.15], [0, 0, -a]); } });
      // dorsal wing pylons and thrusters
      b.add(cbox(0.68, 0.62, 0.32, 0.06, { top: [0.86, 0.8] }), 'spine', [0, 1.56, -0.46]);
      b.both(() => b.add(plate([[0.12, -0.10], [0.46, 0.04], [0.92, 0.88], [0.68, 0.96], [0.28, 0.34]], 0.08, 0.018), 'hull', [0, 1.72, -0.52], [-0.36, -0.22, -0.12]).add(plate([[0.22, 0.06], [0.42, 0.14], [0.80, 0.84], [0.66, 0.88]], 0.035, 0.01), 'accent', [0, 1.74, -0.48], [-0.36, -0.22, -0.12]).add(slab(0.035, 0.68, 0.035), 'core', [0.54, 2.16, -0.68], [-0.36, -0.22, -0.48]).add(turn([[0.09, -0.16], [0.13, -0.06, 1], [0.11, 0.14], [0, 0.14]], 10), 'metal', [0.26, 1.46, -0.66], [-0.4, 0, 0]).add(drum(0.075, 0.04, 10), 'core', [0.26, 1.34, -0.72], [-0.4, 0, 0]).add(hose([[0.30, 1.24, -0.56], [0.52, 1.18, -0.44], [0.46, 1.26, -0.16]], 0.026, 8), 'spine'));
      // horned V-visor helm
      b.on({ k: 6, pv: [0, 1.98, 0.10], q: [0, 0, 0.8, 0.24] }, () => b.add(drum(0.14, 0.14, 10), 'spine', [0, 1.94, 0.08]).add(plate([[-0.18, -0.08], [0.18, -0.08], [0.24, 0.06], [0.14, 0.22], [-0.14, 0.22], [-0.24, 0.06]], 0.44, 0.035), 'hull', [0, 2.12, 0.12], [0.14, 0, 0]).add(cbox(0.32, 0.12, 0.30, 0.025, { top: [0.75, 0.7] }), 'visor', [0, 2.10, 0.24], [0.14, 0, 0]).both(() => b.add(slab(0.16, 0.032, 0.04), 'core', [0.085, 2.11, 0.39], [0.12, 0.28, 0.22]).add(plate([[0.12, 0], [0.22, 0.04], [0.36, 0.44], [0.24, 0.48], [0.10, 0.14]], 0.045, 0.01), 'trim', [0, 2.22, 0.06], [-0.42, -0.18, -0.14])).add(plate([[0, 0], [0.05, 0.04], [0, 0.36], [-0.05, 0.04]], 0.32, 0.012), 'accent', [0, 2.24, 0.08], [-0.35, 0, 0]));
      // pauldrons, plasma-blade gauntlets, and armored legs
      b.both(() => { const S = [0.84, 1.72, 0.0], E = [0.96, 1.18, -0.08];
        b.add(drum(0.20, 0.30, 12), 'spine', [0.70, 1.72, 0.0], X);
        b.on({ k: 1, pv: S, q: [E[1], E[2], 0.12, -1.05] }, () => b.add(plate([[-0.14, -0.12], [0.34, -0.04], [0.44, 0.24], [0.20, 0.38], [-0.18, 0.24]], 0.56, 0.04), 'hull', [0.80, 1.80, 0.0], [0, 0, -0.22]).add(plate([[0.02, 0.02], [0.36, 0.10], [0.40, 0.26], [0.12, 0.32]], 0.42, 0.02), 'accent', [0.88, 1.86, 0.0], [0, 0, -0.22]).add(slab(0.04, 0.04, 0.42), 'core', [1.16, 1.86, 0.0], [0, 0, -0.22]).rod(S, E, 0.11, 'spine', 8, 0.095).add(cbox(0.20, 0.38, 0.24, 0.04), 'plate2', [0.90, 1.44, -0.04], [0.10, 0, 0]).ram([0.92, 1.62, 0.14], [0.96, 1.24, 0.06], 0.038, 8));
        b.on({ k: 2, pv: S, q: [E[1], E[2], 0.12, -1.05] }, () => { const F = [0.98, 0.86, 0.38]; b.add(drum(0.14, 0.30, 10), 'metal', E, X).rod(E, F, 0.13, 'spine', 8, 0.11).add(cbox(0.32, 0.30, 0.54, 0.05, { top: [0.82, 0.92] }), 'hull', [0.98, 0.96, 0.22], [0.62, 0, 0]).add(cbox(0.36, 0.10, 0.44, 0.02), 'trim', [0.98, 1.06, 0.24], [0.62, 0, 0]).add(slab(0.06, 0.04, 0.40), 'core', [0.98, 1.11, 0.28], [0.62, 0, 0]).add(plate([[0, -0.08], [0.06, 0.08], [0.62, 0.02], [0.46, -0.14]], 0.045, 0.01), 'trim', [1.10, 0.82, 0.46], [0.35, -PI / 2, 0]).add(plate([[0, -0.06], [0.04, 0.06], [0.58, 0.0], [0.44, -0.11]], 0.022, 0.005), 'core', [1.13, 0.82, 0.50], [0.35, -PI / 2, 0]).add(plate([[0, -0.08], [0.06, 0.08], [0.54, 0.02], [0.38, -0.14]], 0.045, 0.01), 'plate2', [0.86, 0.82, 0.46], [0.35, -PI / 2, 0]).ram([1.08, 1.14, -0.02], [1.10, 0.86, 0.34], 0.028, 7); });
        b.leg({ hip: [0.42, 0.90, -0.04], knee: [0.50, 0.52, 0.22], ankle: [0.50, 0.16, -0.08], stride: s, lift: 0.22 },
          () => b.add(drum(0.15, 0.20, 10), 'metal', [0.40, 0.90, -0.04], X).rod([0.42, 0.90, -0.04], [0.50, 0.52, 0.22], 0.11, 'spine', 8, 0.09).add(cbox(0.28, 0.44, 0.30, 0.05, { top: [1.15, 0.9] }), 'hull', [0.49, 0.72, 0.10], [-0.58, 0, 0]).add(slab(0.04, 0.28, 0.04), 'glow2', [0.63, 0.72, 0.12], [-0.58, 0, 0]).ram([0.48, 0.82, -0.22], [0.50, 0.50, 0.02], 0.042, 8),
          () => b.add(drum(0.12, 0.28, 10), 'metal', [0.50, 0.52, 0.22], X).add(plate([[-0.12, -0.14], [0.12, -0.14], [0.15, 0.08], [0, 0.24], [-0.15, 0.08]], 0.10, 0.02), 'accent', [0.50, 0.56, 0.34], [-0.18, 0, 0]).add(cbox(0.28, 0.44, 0.30, 0.05, { top: [0.85, 0.72] }), 'plate2', [0.50, 0.34, 0.08], [0.58, 0, 0]).add(slab(0.05, 0.26, 0.03), 'core', [0.50, 0.35, 0.23], [0.58, 0, 0]).ram([0.50, 0.42, -0.06], [0.50, 0.16, -0.18], 0.032, 7),
          () => { b.add(drum(0.09, 0.26, 10), 'metal', [0.50, 0.16, -0.08], X).add(cbox(0.32, 0.12, 0.34, 0.035, { top: 0.78 }), 'hull', [0.50, 0.07, -0.04]); for (const [dx, a] of [[-0.12, -0.22], [0.12, 0.22]]) b.add(cbox(0.13, 0.10, 0.30, 0.03, { top: [0.65, 0.5], lean: -0.06 }), 'trim', [0.50 + dx, 0.05, 0.22], [0, a, 0]); b.add(cbox(0.16, 0.09, 0.22, 0.025, { top: [0.7, 0.5], lean: 0.04 }), 'trim', [0.50, 0.045, -0.26]); }); });
      return b;
    },
    eviction() { // boss: six-legged alien hexapod war-strider with a tri-optic mandible prow and overhead scorpion plasma-scythe tail
      const b = new Bot({ bob: 0.045, mid: 0.72, roll: 0.03 }), s = walks('eviction', 0.26);
      b.add(cbox(0.84, 0.32, 1.24, 0.06, { top: [0.82, 0.92] }), 'spine', [0, 0.68, -0.06]).add(cbox(0.96, 0.22, 0.96, 0.06, { top: [0.76, 0.85], lean: -0.08 }), 'hull', [0, 0.90, -0.04]);
      [[0.48, 0.22, 0.34, 'hull'], [0.54, 0.26, 0.02, 'plate2'], [0.50, 0.28, -0.32, 'hull'], [0.40, 0.24, -0.64, 'accent']].forEach(([w, h, z, look]) => b.add(plate([[-w, -0.06], [-w * 0.92, h * 0.65], [-w * 0.42, h], [w * 0.42, h], [w * 0.92, h * 0.65], [w, -0.06]], 0.26, 0.028), look, [0, 0.92, z], [0.24, 0, 0]));
      b.both(() => { for (const z of [0.28, 0.04, -0.20, -0.44]) b.add(slab(0.04, 0.07, 0.14), 'core', [0.47, 0.84, z], [0, 0, -0.25]); b.add(plate([[0.36, -0.10], [0.62, -0.04], [0.56, 0.16], [0.34, 0.14]], 0.72, 0.025), 'trim', [0, 0.76, 0.02], [0, 0, -0.15]).add(hose([[0.28, 0.84, -0.58], [0.46, 0.78, -0.78], [0.26, 0.70, -0.88]], 0.026, 8), 'spine'); });
      b.add(turn([[0.12, -0.22], [0.28, -0.12, 1], [0.32, 0.06, 1], [0.20, 0.24], [0, 0.24]], 14), 'spine', [0, 0.88, -0.82], [PI / 2 - 0.18, 0, 0]).add(turn([[0, -0.02], [0.16, 0.04], [0.18, 0.14], [0, 0.20]], 12), 'core', [0, 0.85, -0.98], [-PI / 2 - 0.18, 0, 0]).add(ring(0.24, 0.035, 0.04, 14), 'trim', [0, 0.86, -0.96], [PI / 2 - 0.18, 0, 0]);
      // tri-optic prow head and twin energy mandibles
      b.on({ k: 7, pv: [0, 0.74, 0.56], q: [0, 0.28, 1.4, 0.07] }, () => b.add(plate([[-0.32, -0.14], [0.32, -0.14], [0.40, 0.06], [0.24, 0.22], [-0.24, 0.22], [-0.40, 0.06]], 0.46, 0.035), 'hull', [0, 0.74, 0.76], [0.22, 0, 0]).add(cbox(0.56, 0.14, 0.26, 0.025, { top: 0.75 }), 'visor', [0, 0.78, 0.90], [0.22, 0, 0]).lens([0, 0.80, 1.02], 0.068, { n: 14, rim: 'trim', glow: 'core' }).both(() => b.add(slab(0.14, 0.028, 0.04), 'glow2', [0.19, 0.76, 1.00], [0.18, 0.42, -0.15]).add(plate([[0.12, 0], [0.28, 0.06], [0.42, 0.32], [0.24, 0.62], [0.14, 0.54], [0.24, 0.32], [0.12, 0.16]], 0.065, 0.014), 'trim', [0, 0.60, 0.84], [PI / 2 + 0.1, 0, 0]).add(slab(0.024, 0.36, 0.024), 'core', [0.26, 0.56, 1.18], [PI / 2 + 0.1, 0, 0.36])));
      // six splayed hexapod legs
      b.both(() => { for (const lg of [{ i: 0, hz: 0.42, kz: 0.76, fz: 1.02, kx: 0.96, fx: 1.24, ky: 1.12 }, { i: 1, hz: -0.02, kz: -0.04, fz: -0.06, kx: 1.08, fx: 1.38, ky: 1.18 }, { i: 2, hz: -0.48, kz: -0.84, fz: -1.12, kx: 0.94, fx: 1.20, ky: 1.12 }]) { const H = [0.44, 0.68, lg.hz], K = [lg.kx, lg.ky, lg.kz], F = [lg.fx, 0.04, lg.fz];
        b.on({ k: 15, pv: H, q: [0, 0, lg.i % 2 ? PI : 0, s * 1.45], turn: true }, () => b.add(drum(0.11, 0.16, 8), 'metal', H, Z).rod(H, K, 0.075, 'spine', 7, 0.062).add(cbox(0.16, 0.46, 0.14, 0.03), 'hull', [(H[0] + K[0]) / 2, (H[1] + K[1]) / 2 + 0.06, (H[2] + K[2]) / 2], [0, 0, -0.78]).ram([H[0], H[1] - 0.10, H[2]], [K[0] - 0.12, K[1] - 0.14, K[2]], 0.026, 6).add(drum(0.095, 0.15, 9), 'trim', K, Z).add(drum(0.055, 0.17, 8), 'core', K, Z).rod(K, F, 0.082, 'plate2', 6, 0.024).rod([K[0] + (F[0] - K[0]) * 0.08, K[1] + (F[1] - K[1]) * 0.08, K[2] + (F[2] - K[2]) * 0.08], [K[0] + (F[0] - K[0]) * 0.55, K[1] + (F[1] - K[1]) * 0.55, K[2] + (F[2] - K[2]) * 0.55], 0.108, 'accent', 5, 0.056).add(drum(0.06, 0.06, 7), 'trim', [F[0], 0.03, F[2]])); } });
      // articulated scorpion plasma-scythe tail
      const P1 = [1.06, -0.34], P2 = [2.46, -0.02], P3 = [2.28, 0.98], arm = k => ({ k, pv: [0, ...P1], q: [P2[0], P2[1], 0, 0], end: P3 }), yz = pts => pts.map(([y, z]) => [z, y]), side = [0, -PI / 2, 0];
      b.add(drum(0.24, 0.18, 12), 'metal', [0, 1.04, -0.34]).both(() => b.add(plate([[-0.22, 0], [0.22, 0], [0.14, 0.30], [-0.16, 0.30]], 0.07, 0.015), 'plate2', [0.18, 1.02, -0.34], side));
      b.on(arm(8), () => { b.add(plate(yz([[0.98, -0.46], [1.66, -0.48], [2.28, -0.24], [2.54, 0.02], [2.44, 0.16], [2.12, -0.04], [1.58, -0.22], [0.98, -0.20]]), 0.22, 0.03), 'hull', [0, 0, 0], side).add(drum(0.11, 0.34, 10), 'trim', [0, ...P1], X).add(drum(0.10, 0.30, 10), 'trim', [0, ...P2], X).add(drum(0.055, 0.34, 8), 'core', [0, ...P2], X); for (const [y, z, ang] of [[1.48, -0.44, -0.45], [1.86, -0.42, -0.15], [2.22, -0.28, 0.32]]) b.add(cbox(0.26, 0.14, 0.16, 0.025), 'accent', [0, y, z], [ang, 0, 0]).add(slab(0.05, 0.16, 0.06), 'core', [0, y + 0.04, z - 0.07], [ang, 0, 0]); b.both(() => b.ram([0.16, 1.08, -0.16], [0.15, 1.88, -0.22], 0.042, 8)); });
      b.on(arm(9), () => b.add(plate(yz([[2.56, -0.12], [2.62, 0.10], [2.38, 1.04], [2.16, 1.02], [2.18, 0.84], [2.36, 0.04]]), 0.18, 0.025), 'plate2', [0, 0, 0], side).add(drum(0.085, 0.28, 10), 'trim', [0, ...P3], X).add(drum(0.048, 0.32, 8), 'core', [0, ...P3], X).add(slab(0.05, 0.05, 0.78), 'glow2', [0, 2.48, 0.48], [0.22, 0, 0]).ram([0, 2.66, 0.16], [0, 2.42, 0.94], 0.036, 8));
      b.on(arm(10), () => b.add(cbox(0.32, 0.22, 0.34, 0.04), 'hull', [0, 2.18, 1.06], [0.25, 0, 0]).add(turn([[0, -0.14], [0.12, -0.09], [0.15, 0], [0.12, 0.09], [0, 0.14]], 14), 'core', [0, 1.96, 1.18]).add(ring(0.20, 0.03, 0.04, 14), 'trim', [0, 2.04, 1.14], [0.4, 0, 0]).both(() => b.add(plate([[0, 0.10], [0.18, 0.06], [0.26, -0.26], [0.16, -0.78], [0.02, -1.04], [0.06, -0.62], [0.10, -0.24]], 0.065, 0.014), 'trim', [0.18, 2.16, 1.08], [0.28, -PI / 2, 0]).add(plate([[0.02, -0.18], [0.14, -0.24], [0.12, -0.74], [0.0, -1.06], [0.02, -0.62]], 0.028, 0.006), 'core', [0.18, 2.16, 1.14], [0.28, -PI / 2, 0]).add(cbox(0.08, 0.22, 0.26, 0.02), 'accent', [0.17, 2.18, 1.06], [0.25, 0, -0.12])));
      return b;
    },
    auditor() { // the last boss: towering four-legged alien command strider with a crystal monolith core, floating EMP halo crown, and twin plasma lances
      const b = new Bot({ bob: 0.055, mid: 1.5, roll: 0.022 }), s = walks('auditor', 0.36);
      b.add(turn([[0.32, -0.18], [0.56, -0.06, 1], [0.62, 0.12, 1], [0.46, 0.28]], 8), 'spine', [0, 1.44, 0]).add(cbox(0.86, 0.16, 0.80, 0.04, { top: 0.84 }), 'plate2', [0, 1.60, 0]).add(plate([[-0.22, 0.20], [0.22, 0.20], [0.14, -0.36], [0, -0.52], [-0.14, -0.36]], 0.10, 0.02), 'hull', [0, 1.24, 0.36], [0.12, 0, 0]).add(slab(0.05, 0.38, 0.03), 'core', [0, 1.22, 0.42], [0.12, 0, 0]);
      b.add(cbox(0.92, 0.86, 0.72, 0.08, { top: [1.18, 0.90], lean: 0.04 }), 'hull', [0, 2.08, -0.04]).add(cbox(0.70, 0.24, 0.58, 0.04), 'spine', [0, 1.72, -0.04]);
      // vertical crystalline chest core
      b.add(cbox(0.48, 0.76, 0.16, 0.03), 'visor', [0, 2.08, 0.30], [-0.06, 0, 0]).add(turn([[0, -0.34], [0.15, -0.18], [0.20, 0.0], [0.15, 0.22], [0, 0.36]], 6), 'core', [0, 2.10, 0.37], [-0.06, 0, 0]).add(turn([[0, -0.22], [0.07, -0.10], [0.10, 0.0], [0.07, 0.12], [0, 0.24]], 6), 'glow2', [0, 2.10, 0.42], [-0.06, 0, 0]);
      for (const y of [1.86, 2.08, 2.30]) b.add(cbox(0.56, 0.042, 0.08, 0.01), 'trim', [0, y, 0.43], [-0.06, 0, 0]);
      b.both(() => b.add(plate([[0.26, -0.38], [0.60, -0.24], [0.68, 0.34], [0.36, 0.46], [0.22, 0.26], [0.34, 0.0]], 0.12, 0.024), 'plate2', [0, 2.08, 0.28], [-0.06, 0.22, 0]).add(plate([[0.36, -0.24], [0.58, -0.12], [0.62, 0.26], [0.40, 0.34]], 0.05, 0.012), 'accent', [0, 2.10, 0.36], [-0.06, 0.24, 0]).add(slab(0.03, 0.36, 0.03), 'glow2', [0.50, 2.10, 0.38], [-0.06, 0.24, -0.10]));
      // dorsal command pylons
      b.add(cbox(0.64, 0.72, 0.28, 0.05, { top: 0.82 }), 'spine', [0, 2.10, -0.46]).both(() => b.add(plate([[0.10, -0.10], [0.38, 0.04], [0.84, 1.18], [0.60, 1.24], [0.24, 0.42]], 0.075, 0.018), 'hull', [0, 2.28, -0.50], [-0.30, -0.20, -0.12]).add(slab(0.035, 0.92, 0.035), 'core', [0.50, 2.86, -0.66], [-0.30, -0.20, -0.40]).add(hose([[0.22, 1.82, -0.54], [0.38, 2.24, -0.68], [0.24, 2.66, -0.34]], 0.026, 8), 'spine'));
      // neck, horned command head, and floating EMP stun halo
      b.add(drum(0.18, 0.16, 12), 'metal', [0, 2.58, 0.02]).add(drum(0.12, 0.26, 10), 'spine', [0, 2.72, 0.04]).both(() => b.ram([0.20, 2.52, 0.10], [0.16, 2.84, 0.08], 0.03, 7));
      b.on({ k: 6, pv: [0, 2.86, 0.04], q: [0, 0, 0.7, 0.16] }, () => b.add(plate([[-0.22, -0.10], [0.22, -0.10], [0.30, 0.08], [0.18, 0.34], [-0.18, 0.34], [-0.30, 0.08]], 0.48, 0.04), 'hull', [0, 3.04, 0.08], [0.10, 0, 0]).add(cbox(0.40, 0.22, 0.24, 0.03, { top: [0.78, 0.72] }), 'visor', [0, 3.02, 0.24], [0.10, 0, 0]).add(turn([[0, -0.06], [0.05, 0], [0, 0.07]], 4), 'glow2', [0, 3.16, 0.37], [PI / 2, 0, 0]).both(() => b.add(slab(0.19, 0.036, 0.04), 'core', [0.10, 3.02, 0.37], [0.08, 0.26, 0.26]).add(plate([[0.12, 0], [0.24, 0.05], [0.38, 0.44], [0.24, 0.48], [0.10, 0.18]], 0.045, 0.012), 'trim', [0, 3.16, 0.02], [-0.36, -0.16, -0.18]).add(plate([[0.18, -0.06], [0.30, -0.02], [0.26, -0.28], [0.14, -0.20]], 0.04, 0.01), 'accent', [0, 2.94, 0.14], [0.12, 0.24, 0])));
      b.on({ k: 5, pv: [0, 3.78, 0.02], q: [0, 0, 0, 1.9] }, () => { b.add(ring(0.50, 0.055, 0.055, 18), 'trim', [0, 3.78, 0.02]).add(ring(0.38, 0.028, 0.028, 18), 'core', [0, 3.78, 0.02]); for (let i = 0; i < 6; i++) { const a = i * PI / 3, x = Math.sin(a) * 0.52, z = 0.02 + Math.cos(a) * 0.52; b.add(cbox(0.07, 0.14, 0.12, 0.016), 'accent', [x, 3.80, z], [0, a, 0]).add(slab(0.03, 0.18, 0.03), 'glow2', [Math.sin(a) * 0.56, 3.84, 0.02 + Math.cos(a) * 0.56], [0, a, 0]); } });
      // plasma-lance arms and four splayed strider legs
      b.both(() => { const S = [0.76, 2.24, 0.0], E = [0.92, 1.72, 0.08];
        b.add(drum(0.16, 0.26, 10), 'metal', [0.64, 2.24, 0.0], X);
        b.on({ k: 1, pv: S, q: [E[1], E[2], 0.08, -1.1] }, () => b.add(plate([[-0.10, -0.06], [0.32, 0.02], [0.56, 0.42], [0.30, 0.48], [-0.14, 0.22]], 0.48, 0.035), 'hull', [0.80, 2.34, 0.0], [0, 0, -0.18]).add(plate([[0.04, 0.06], [0.34, 0.14], [0.50, 0.40], [0.24, 0.42]], 0.34, 0.018), 'accent', [0.86, 2.40, 0.0], [0, 0, -0.18]).add(slab(0.04, 0.04, 0.36), 'core', [1.14, 2.54, 0.0], [0, 0, -0.18]).rod(S, E, 0.085, 'spine', 8, 0.07).ram([0.84, 2.16, 0.14], [0.94, 1.76, 0.16], 0.028, 7));
        b.on({ k: 2, pv: S, q: [E[1], E[2], 0.08, -1.1] }, () => { const F = [0.96, 1.60, 0.88]; b.add(drum(0.11, 0.22, 10), 'metal', E, X).rod(E, F, 0.075, 'spine', 8, 0.055).add(cbox(0.22, 0.22, 0.42, 0.04), 'hull', [0.94, 1.66, 0.36], [0.16, 0, 0]).rod([0.96, 1.60, 0.48], [0.98, 1.50, 1.38], 0.036, 'core', 8, 0.012).add(plate([[0, 0.06], [0.08, 0.10], [0.88, 0.03], [0.68, -0.05]], 0.036, 0.008), 'trim', [0.97, 1.68, 0.56], [0.12, -PI / 2, 0]).add(plate([[0, -0.06], [0.08, -0.10], [0.88, -0.03], [0.68, 0.05]], 0.036, 0.008), 'trim', [0.97, 1.50, 0.56], [0.12, -PI / 2, 0]).add(ring(0.12, 0.03, 0.04, 10), 'accent', [0.96, 1.58, 0.68], Z); });
        for (const [z, ph] of [[1, 0], [-1, PI]]) { const Hp = [0.46, 1.48, z * 0.36], K = [0.74, 1.06, z * 0.78], A = [0.82, 0.14, z * 0.58];
          b.leg({ hip: Hp, knee: K, ankle: A, ph, stride: s, lift: 0.28 },
            () => b.add(drum(0.13, 0.20, 10), 'metal', [0.48, 1.48, z * 0.36], X).rod(Hp, K, 0.088, 'spine', 8, 0.072).add(cbox(0.20, 0.52, 0.18, 0.04, { top: [1.1, 0.85] }), 'hull', [0.62, 1.28, z * 0.58], [z * -0.72, 0, 0.24]).add(slab(0.04, 0.34, 0.03), 'glow2', [0.73, 1.28, z * 0.60], [z * -0.72, 0, 0.24]).ram([0.52, 1.32, z * 0.22], [0.70, 1.02, z * 0.62], 0.03, 7),
            () => b.add(drum(0.11, 0.24, 10), 'trim', K, X).add(drum(0.06, 0.27, 8), 'core', K, X).rod(K, A, 0.082, 'spine', 8, 0.038).add(cbox(0.18, 0.68, 0.16, 0.035, { top: [1.18, 0.9] }), 'plate2', [0.78, 0.66, z * 0.70], [z * 0.22, 0, 0.08]).add(plate([[-0.05, -0.34], [0.06, -0.34], [0.12, 0.28], [-0.04, 0.42]], 0.05, 0.01), 'accent', [0.88, 0.70, z * 0.71], [z * 0.22, 0, 0.08]).ram([0.74, 0.92, z * 0.60], [0.80, 0.30, z * 0.50], 0.025, 7),
            () => { b.add(drum(0.075, 0.18, 9), 'metal', A, X).add(cbox(0.22, 0.11, 0.22, 0.03, { top: 0.72 }), 'hull', [0.82, 0.075, z * 0.58]); for (const a of [-0.55, 0.55, PI]) b.add(cbox(0.085, 0.065, 0.24, 0.02, { top: [0.6, 0.5], lean: -0.04 }), 'trim', [0.82 + Math.sin(a) * 0.17, 0.035, z * 0.58 + Math.cos(a) * 0.17], [0, a, 0]); }); } });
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

  /* ---- a boss that falls: the same robot, still in one piece until iTint.x goes above 0. Then every part flies off on its own, drops, bounces once and lies still.
     iTint: x  -1 to 0: how far the knees have given way; above 0: seconds since it broke   y, z  how far it leans forward and sideways   w  the clock
     aC: a part's middle and how hard this robot breaks   aS: two random numbers, how deep it can sink, and when the part lets go ---- */
  const WRECK = '\nattribute vec4 aC, aS;\n' + RIG.replace('vec2 at(float a)', 'float sink() { return aS.z * clamp(iTint.x > 0. ? 1. : -iTint.x, 0., 1.); }\n    vec2 at(float a)').replace('void rig(inout', 'void rig0(inout').replace('vec2 lift = vec2(', 'vec2 lift = vec2(-sink() ').replace('max(0., sin(a)) * go), t = at(', 'max(0., sin(a)) * go + side * .62 * sink()), t = at(') + `
    vec3 about(vec3 v, vec3 a, float t) { float c = cos(t), s = sin(t); return v * c + cross(a, v) * s + a * dot(a, v) * (1. - c); }
    void lean(inout vec3 p, inout vec3 n) { float side = iTint.z < 0. ? -.45 : .45; bend(p, n, vec2(0., .55), at(iTint.y)); vec2 t = at(-iTint.z), c = vec2(side, 0.); p.xy = swing(p.xy - c, t) + c; n.xy = swing(n.xy, t); }
    void rig(inout vec3 p, inout vec3 n) {
      rig0(p, n); lean(p, n); float t = iTint.x - aS.w; if (t <= 0.) return;
      vec3 c = aC.xyz, m = vec3(0., 1.25, .1), k = vec3(0., 1., 0.); rig0(c, k); lean(c, k); k = vec3(0., 1., 0.); lean(m, k);
      vec3 d = normalize(c - m + vec3(aS.x - .5, .2, aS.y - .5) * .7); float rest = .05 + .09 * aS.x; const float G = 9.8;
      vec3 v = vec3(d.x * (1.1 + 2.3 * aS.y), 1.3 + 2.6 * aS.x + 1.6 * max(0., d.y), d.z * (1.1 + 2.3 * aS.y)) * aC.w; if (v.z > 0.) v.z *= .4; /* not into the camera */
      float land = (v.y + sqrt(v.y * v.y + 2. * G * max(0., c.y - rest))) / G, u = min(t, land), after = max(0., t - land), hop = (.22 + .12 * aS.y) * abs(v.y - G * land), q = min(after, 2. * hop / G);
      vec3 to = vec3(c.x + v.x * (u + .16 * (1. - exp(-3.5 * after))), max(rest, c.y + v.y * u - .5 * G * u * u) + hop * q - .5 * G * q * q, c.z + v.z * (u + .16 * (1. - exp(-3.5 * after))));
      vec3 a = normalize(vec3(aS.y - .5, .35 * (aS.x - .5), .5 - aS.x) + .001); float turn = (4. + 9. * fract(aS.x * 7.3)) * (u + .10 * (1. - exp(-4. * after)));
      p = about(p - c, a, turn) + to; n = about(n, a, turn);
    }`;
  const SINK = { bailiff: [0.46, 1.05], eviction: [0.34, 1.0], auditor: [0.5, 1.15] }; // how deep the knees give, and how hard it breaks
  // Every part that was put on is one piece. Bolts, lenses and trim stay with the nearest big part of the same limb.
  function wreck(name) {
    const b = BOTS[name](), n = b.pos.length / 3, [deep, hard] = SINK[name], list = b.parts.map((from, i) => { const to = b.parts[i + 1] || n, lo = [9, 9, 9], hi = [-9, -9, -9]; for (let j = from; j < to; j++) for (let k = 0; k < 3; k++) { const v = b.pos[j * 3 + k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); } return { from, to, c: lo.map((v, k) => (v + hi[k]) / 2), r: Math.hypot(...lo.map((v, k) => hi[k] - v)) / 2, limb: [b.k[from * 4], ...b.pv.slice(from * 3, from * 3 + 3), b.q[from * 4 + 2]].join() }; }).filter(p => p.to > p.from);
    const big = list.filter(p => p.r > 0.2), C = new Float32Array(n * 4), A = new Float32Array(n * 4); let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    big.forEach(p => { p.a = rnd(); p.b = rnd(); p.late = 0.05 + Math.min(0.32, Math.abs(p.c[1] - 1.25) * 0.14 + rnd() * 0.08); });
    for (const p of list) { let host = p, best = 9; if (!big.includes(p)) { for (const q of big) if (q.limb === p.limb) { const d = Math.hypot(q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]); if (d < best) { best = d; host = q; } } if (host === p) { p.a = rnd(); p.b = rnd(); p.late = 0.05; } } for (let j = p.from; j < p.to; j++) { C.set([...host.c, hard], j * 4); A.set([host.a, host.b, deep, host.late], j * 4); } }
    for (let i = 0; i < n; i++) b.k[i * 4 + 2] = 0; // no team colors here: iTint holds the fall
    return b.geo({ aC: C, aS: A });
  }
  let wreckMat = null; const wreckLook = () => wreckMat || (wreckMat = [root.Surface.robot(WRECK), root.Surface.figureDepth(WRECK)]);

  const cache = {}, wrecks = {}, model = name => cache[name] || (cache[name] = BOTS[name]().geo());
  root.Robots = { paceOf: n => (model(n), pace[n]), kit: { Shape, cbox, slab, plate, turn, drum, ring, hose, X, Z }, model, pace, names: Object.keys(BOTS), has: n => Object.prototype.hasOwnProperty.call(BOTS, n), wreck: name => wrecks[name] || (wrecks[name] = wreck(name)), wreckLook, material: () => root.Surface.robot(RIG), depth: () => root.Surface.figureDepth(RIG), RIG };
})(typeof globalThis !== 'undefined' ? globalThis : this);
