/* Lampblack: the robots. Geometry is baked in Blood (sculpt/src/robots.blood, sculpt/src/bosses.blood -> js/sculpt.js).
   One geometry per robot, one material for all of them. Every vertex says which joint it hangs on:
     aPv  the joint's place             aQ   a second joint (y, z), a phase, and how far it moves
     aK   (joint kind, lean, team tint, glow)   aMt  (material + worn edge, bob, and for legs the ankle, for the rest the roll)
   Materials: 0 rubber and wood, 1 painted armor, 2 bare steel, 3 polished rods and black glass.
   Legs bend by real two-bone math in RIG, and view.js drives the walk by the distance covered, so feet never slide. */
(function (root) {
  'use strict';
  const T = root.THREE, PI = Math.PI, X = [0, 0, -PI / 2], Z = [PI / 2, 0, 0];

  /* ---- shape helpers still shared with fighters.js gear attachments ---- */
  class Shape {
    constructor() { this.p = []; this.n = []; this.e = []; }
    poly(pts, edge, mid) {
      const [a, b, c] = pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l);
      if (mid) { const o = [0, 1, 2].map(i => pts.reduce((s, p) => s + p[i], 0) / pts.length - mid[i]); if (o[0] * n[0] + o[1] * n[1] + o[2] * n[2] < 0) { n = n.map(q => -q); pts = pts.slice().reverse(); } }
      for (let i = 1; i < pts.length - 1; i++) for (const q of [pts[0], pts[i], pts[i + 1]]) { this.p.push(q); this.n.push(n); this.e.push(edge || 0); } return this;
    }
  }
  function cbox(w, h, d, c, o = {}) {
    const s = new Shape(), [tx, tz] = o.top ? (typeof o.top === 'number' ? [o.top, o.top] : o.top) : [1, 1], lean = o.lean || 0, W = w / 2, H = h / 2, D = d / 2; c = Math.min(c == null ? 0.02 : c, W * 0.8, H * 0.8, D * 0.8);
    const warp = p => { const t = p[1] / h + 0.5; return [p[0] * (1 + (tx - 1) * t), p[1], p[2] * (1 + (tz - 1) * t) + lean * t]; }, mid = [0, 0, lean / 2];
    const px = (a, b, e) => warp([a * W, b * (H - c), e * (D - c)]), py = (a, b, e) => warp([a * (W - c), b * H, e * (D - c)]), pz = (a, b, e) => warp([a * (W - c), b * (H - c), e * D]);
    for (const q of [-1, 1]) { s.poly([px(q, -1, -1), px(q, 1, -1), px(q, 1, 1), px(q, -1, 1)], 0, mid).poly([py(-1, q, -1), py(1, q, -1), py(1, q, 1), py(-1, q, 1)], 0, mid).poly([pz(-1, -1, q), pz(1, -1, q), pz(1, 1, q), pz(-1, 1, q)], 0, mid);
      for (const r of [-1, 1]) { s.poly([px(q, r, -1), px(q, r, 1), py(q, r, 1), py(q, r, -1)], 1, mid).poly([px(q, -1, r), px(q, 1, r), pz(q, 1, r), pz(q, -1, r)], 1, mid).poly([py(-1, q, r), py(1, q, r), pz(1, q, r), pz(-1, q, r)], 1, mid); for (const t of [-1, 1]) s.poly([px(q, r, t), py(q, r, t), pz(q, r, t)], 1, mid); } }
    s.plated = true; return s;
  }
  const slab = (w, h, d) => { const s = new Shape(), W = w / 2, H = h / 2, D = d / 2, m = [0, 0, 0]; for (const q of [-1, 1]) s.poly([[q * W, -H, -D], [q * W, H, -D], [q * W, H, D], [q * W, -H, D]], 0, m).poly([[-W, q * H, -D], [W, q * H, -D], [W, q * H, D], [-W, q * H, D]], 0, m).poly([[-W, -H, q * D], [W, -H, q * D], [W, H, q * D], [-W, H, q * D]], 0, m); return s; };
  function plate(pts, d, c = 0.02) {
    const s = new Shape(), n = pts.length, D = d / 2, area = pts.reduce((a, p, i) => { const q = pts[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0); if (area < 0) pts = pts.slice().reverse();
    const inn = pts.map((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]), l2 = Math.hypot(b[0] - p[0], b[1] - p[1]), n1 = [-(p[1] - a[1]) / l1, (p[0] - a[0]) / l1], n2 = [-(b[1] - p[1]) / l2, (b[0] - p[0]) / l2], k = c / Math.max(0.3, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k]; });
    const tri = T.ShapeUtils.triangulateShape(inn.map(p => new T.Vector2(p[0], p[1])), []);
    for (const q of [-1, 1]) { for (const t of tri) { const f = t.map(i => [inn[i][0], inn[i][1], q * D]); s.poly(f, 0, [f[0][0], f[0][1], 0]); }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = pts[i], b = pts[j], z = q * (D - c), f = [[a[0], a[1], z], [b[0], b[1], z], [inn[j][0], inn[j][1], q * D], [inn[i][0], inn[i][1], q * D]]; s.poly(q > 0 ? f : f.reverse(), 1); } }
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; s.poly([[a[0], a[1], -D + c], [b[0], b[1], -D + c], [b[0], b[1], D - c], [a[0], a[1], D - c]], 0); }
    s.plated = true; return s;
  }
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

  /* ---- pace: radians of the walk for each unit covered (one step is PI) ---- */
  const walks = stride => PI / (2 * stride * 1.14);
  const pace = {
    tick: walks(0.15), runner: walks(0.3), eye: 3, shutter: walks(0.16), stamp: walks(0.19),
    courier: 2, clerk: walks(0.2), mortar: walks(0.15), puller: walks(0.23), wrecker: walks(0.3),
    bailiff: walks(0.42), eviction: walks(0.26), auditor: walks(0.36)
  };
  const NAMES = Object.keys(pace);

  /* ---- unpack a Blood-baked robot or boss wreck from globalThis.SculptedRobots ---- */
  function unpackBot(name) {
    const [n, tris, isWreck, src] = root.SculptedRobots[name];
    const d = src instanceof Uint8Array ? src : Uint8Array.from(atob(src), c => c.charCodeAt(0));
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength), g = new T.BufferGeometry();
    const nb = v.getUint16(0, true), nw = v.getUint16(2, true);
    let off = 4;
    const bPv = new Float32Array(nb * 3), bK = new Float32Array(nb * 4), bQ = new Float32Array(nb * 4), bMt = new Float32Array(nb * 4);
    for (let i = 0; i < nb; i++) {
      for (let j = 0; j < 3; j++) { bPv[i * 3 + j] = (v.getUint16(off, true) - 32768) / 8000; off += 2; }
      bK[i * 4] = d[off++]; bK[i * 4 + 1] = d[off++] / 255 - 0.5; bK[i * 4 + 2] = d[off++] / 255; bK[i * 4 + 3] = d[off++] / 255;
      for (let j = 0; j < 4; j++) { bQ[i * 4 + j] = (v.getUint16(off, true) - 32768) / 800; off += 2; }
      for (let j = 0; j < 4; j++) { bMt[i * 4 + j] = (v.getUint16(off, true) - 32768) / 4000; off += 2; }
    }
    let wC = null, wS = null;
    if (isWreck) {
      wC = new Float32Array(nw * 4); wS = new Float32Array(nw * 4);
      for (let i = 0; i < nw; i++) {
        for (let j = 0; j < 4; j++) { wC[i * 4 + j] = (v.getUint16(off, true) - 32768) / 4000; off += 2; }
        for (let j = 0; j < 4; j++) { wS[i * 4 + j] = (v.getUint16(off, true) - 32768) / 4000; off += 2; }
      }
    }
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const pv = new Float32Array(n * 3), k = new Float32Array(n * 4), q = new Float32Array(n * 4), mt = new Float32Array(n * 4);
    for (let i = 0; i < n * 3; i++) { pos[i] = (v.getUint16(off, true) - 32768) / 8000; off += 2; }
    for (let i = 0; i < n * 3; i++) nor[i] = d[off++] / 127.5 - 1;
    for (let i = 0; i < n * 3; i++) col[i] = d[off++] / 127.5;
    for (let i = 0; i < n; i++) {
      const bi = v.getUint16(off, true); off += 2;
      pv[i * 3] = bPv[bi * 3]; pv[i * 3 + 1] = bPv[bi * 3 + 1]; pv[i * 3 + 2] = bPv[bi * 3 + 2];
      for (let j = 0; j < 4; j++) { k[i * 4 + j] = bK[bi * 4 + j]; q[i * 4 + j] = bQ[bi * 4 + j]; mt[i * 4 + j] = bMt[bi * 4 + j]; }
    }
    let aC = null, aS = null;
    if (isWreck) {
      aC = new Float32Array(n * 4); aS = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const wi = v.getUint16(off, true); off += 2;
        for (let j = 0; j < 4; j++) { aC[i * 4 + j] = wC[wi * 4 + j]; aS[i * 4 + j] = wS[wi * 4 + j]; }
      }
    }
    const idx = new Uint16Array(tris * 3);
    for (let i = 0; i < tris * 3; i++) { idx[i] = v.getUint16(off, true); off += 2; }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setAttribute('aPv', new T.BufferAttribute(pv, 3));
    g.setAttribute('aK', new T.BufferAttribute(k, 4)); g.setAttribute('aQ', new T.BufferAttribute(q, 4));
    g.setAttribute('aMt', new T.BufferAttribute(mt, 4));
    if (isWreck) { g.setAttribute('aC', new T.BufferAttribute(aC, 4)); g.setAttribute('aS', new T.BufferAttribute(aS, 4)); }
    g.setIndex(new T.BufferAttribute(idx, 1));
    return g;
  }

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
      vec2 lift = vec2(-bob * (go * beat + hit * .9 + (1. - go) * (.10 + .10 * sin(clock * 1.7))), hit * (bob * 1.1 + step(.001, bob) * .05));
      if (k > 10.5 && k < 13.5) {
        float a = ph + aQ.z; vec2 H = aPv.yz, K = aQ.xy, A = aMt.zw, H1 = H + lift, A1 = A + vec2(max(0., sin(a)) * abs(aPv.x), -cos(a) * aQ.w) * go, d = A1 - H1;
        float l1 = length(K - H), l2 = length(A - K), l = min(length(d), (l1 + l2) * .9985); vec2 dir = normalize(d), u = K - H, w = A - H;
        float s = u.x * w.y - u.y * w.x > 0. ? -1. : 1., c = clamp((l1 * l1 + l * l - l2 * l2) / (2. * l1 * l), -1., 1.); vec2 K1 = H1 + l1 * swing(dir, vec2(c, s * sqrt(1. - c * c))), E1 = H1 + dir * l;
        if (k < 11.5) { vec2 t = between(K - H, K1 - H1); p.yz = swing(p.yz - H, t) + H1; n.yz = swing(n.yz, t); }
        else if (k < 12.5) { vec2 t = between(A - K, E1 - K1); p.yz = swing(p.yz - K, t) + K1; n.yz = swing(n.yz, t); }
        else { vec2 t = at(max(0., sin(a)) * .45 * go); p.yz = swing(p.yz - A, t) + E1; n.yz = swing(n.yz, t); }
        return;
      }
      if (k > 13.5 && k < 14.5) {
        float f = fract(ph * aQ.z) * aQ.w;
        if (aQ.x < .5) p.z -= f; else if (aQ.x > 1.5 && aQ.x < 2.5) p.z += f; else bend(p, n, aPv.yz, at(f / aQ.y)); return;
      }
      if (k > .5 && k < 2.5) { float up = 4. * hit * (1. - hit), a = aQ.z * cos(ph) * go * side * (1. - hit) + aQ.w * (1.35 * up + .5 * hit) + .02 * sin(clock * 1.3); if (k > 1.5) bend(p, n, aQ.xy, at(aQ.w * (.5 * up - .62 * hit) - abs(aQ.z) * .5 * go * (1. - hit))); bend(p, n, aPv.yz, at(a)); }
      else if (k > 2.5 && k < 3.5) { vec2 t = at(ph * aQ.w + clock * aQ.z); p.xy = swing(p.xy - aPv.xy, t) + aPv.xy; n.xy = swing(n.xy, t); }
      else if (k > 3.5 && k < 4.5) p.z += aQ.w * hit;
      else if (k > 4.5 && k < 6.5) { vec2 t = at(k < 5.5 ? mod(clock * aQ.w, 6.2832) : aQ.w * sin(clock * aQ.z + aQ.x)); p.zx = swing(p.zx - aPv.zx, t) + aPv.zx; n.zx = swing(n.zx, t); }
      else if (k > 6.5 && k < 7.5) bend(p, n, aPv.yz, at(aQ.w * sin(clock * aQ.z) + aQ.y * hit));
      else if (k > 7.5 && k < 10.5) { float a = .62 * hit + .03 * sin(clock * .7), e = -.5 * hit + .05 * sin(clock * .9 + 1.); if (k > 9.5) bend(p, n, aMt.zw, at(-a - e + .07 * sin(clock * 1.4))); if (k > 8.5) bend(p, n, aQ.xy, at(e)); bend(p, n, aPv.yz, at(a)); p.z += hit * .1; return; }
      else if (k > 14.5 && k < 15.5) {
        float a = ph + aQ.z; vec2 up = at(side * .42 * max(0., sin(a)) * go), t = at(side * aQ.w * cos(a) * go);
        p.xy = swing(p.xy - aPv.xy, up) + aPv.xy; n.xy = swing(n.xy, up); p.zx = swing(p.zx - aPv.zx, t) + aPv.zx; n.zx = swing(n.zx, t); p.yz += lift * .5; return;
      }
      else if (k > 15.5 && k < 16.5) bend(p, n, aPv.yz, at(ph * aQ.w));
      else if (k > 16.5) { vec2 t = at(aQ.w * sin(clock * aQ.z)); p.xy = swing(p.xy - aPv.xy, t) + aPv.xy; n.xy = swing(n.xy, t); bend(p, n, aPv.yz, at(-hit * .8)); }
      if (aMt.w != 0.) { vec2 t = at(aMt.w * sin(ph) * go); p.xy = swing(p.xy - vec2(0., aMt.z), t) + vec2(0., aMt.z); n.xy = swing(n.xy, t); }
      if (aK.y > 0.) bend(p, n, vec2(aMt.z, 0.), at(aK.y * go));
      p.yz += lift;
    }`;

  const WRECK = '\nattribute vec4 aC, aS;\n' + RIG.replace('vec2 at(float a)', 'float sink() { return aS.z * clamp(iTint.x > 0. ? 1. : -iTint.x, 0., 1.); }\n    vec2 at(float a)').replace('void rig(inout', 'void rig0(inout').replace('vec2 lift = vec2(', 'vec2 lift = vec2(-sink() ').replace('max(0., sin(a)) * go), t = at(', 'max(0., sin(a)) * go + side * .62 * sink()), t = at(') + `
    vec3 about(vec3 v, vec3 a, float t) { float c = cos(t), s = sin(t); return v * c + cross(a, v) * s + a * dot(a, v) * (1. - c); }
    void lean(inout vec3 p, inout vec3 n) { float side = iTint.z < 0. ? -.45 : .45; bend(p, n, vec2(0., .55), at(iTint.y)); vec2 t = at(-iTint.z), c = vec2(side, 0.); p.xy = swing(p.xy - c, t) + c; n.xy = swing(n.xy, t); }
    void rig(inout vec3 p, inout vec3 n) {
      rig0(p, n); lean(p, n); float t = iTint.x - aS.w; if (t <= 0.) return;
      vec3 c = aC.xyz, m = vec3(0., 1.25, .1), k = vec3(0., 1., 0.); rig0(c, k); lean(c, k); k = vec3(0., 1., 0.); lean(m, k);
      vec3 d = normalize(c - m + vec3(aS.x - .5, .2, aS.y - .5) * .7); float rest = .05 + .09 * aS.x; const float G = 9.8;
      vec3 v = vec3(d.x * (1.1 + 2.3 * aS.y), 1.3 + 2.6 * aS.x + 1.6 * max(0., d.y), d.z * (1.1 + 2.3 * aS.y)) * aC.w; if (v.z > 0.) v.z *= .4;
      float land = (v.y + sqrt(v.y * v.y + 2. * G * max(0., c.y - rest))) / G, u = min(t, land), after = max(0., t - land), hop = (.22 + .12 * aS.y) * abs(v.y - G * land), q = min(after, 2. * hop / G);
      vec3 to = vec3(c.x + v.x * (u + .16 * (1. - exp(-3.5 * after))), max(rest, c.y + v.y * u - .5 * G * u * u) + hop * q - .5 * G * q * q, c.z + v.z * (u + .16 * (1. - exp(-3.5 * after))));
      vec3 a = normalize(vec3(aS.y - .5, .35 * (aS.x - .5), .5 - aS.x) + .001); float turn = (4. + 9. * fract(aS.x * 7.3)) * (u + .10 * (1. - exp(-4. * after)));
      p = about(p - c, a, turn) + to; n = about(n, a, turn);
    }`;

  let wreckMat = null; const wreckLook = () => wreckMat || (wreckMat = [root.Surface.robot(WRECK), root.Surface.figureDepth(WRECK)]);
  const cache = {}, wrecks = {}, model = name => cache[name] || (cache[name] = unpackBot(name));
  root.Robots = { paceOf: n => pace[n], kit: { Shape, cbox, slab, plate, turn, drum, ring, hose, X, Z }, model, pace, names: NAMES, has: n => Object.prototype.hasOwnProperty.call(pace, n), wreck: name => wrecks[name] || (wrecks[name] = unpackBot(name + '_wreck')), wreckLook, material: () => root.Surface.robot(RIG), depth: () => root.Surface.figureDepth(RIG), RIG };
})(typeof globalThis !== 'undefined' ? globalThis : this);
