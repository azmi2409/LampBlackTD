/* Lampblack: how the living are made. Fighters and hired creatures are modelled like clay in sculpt/ (written in Blood): soft shapes are melted together,
   Bloodshot cuts the surface out of them, and shade is baked into the folds. Every point hangs on two bones of a real skeleton.
   body        one finished piece of clay, unpacked from sculpt.js
   Figure      collects clay and hard parts, poses the arms so both hands hold the gear, and gives one geometry
   RIG         the skeleton in the graphics chip: planted feet, bent knees, hands that stay on the weapon, breathing, cloth
   Attributes: aB (bone, second bone, how much of the second) and aM (material, glow, level tint, level needed).
   Materials:  0 skin, 1 cloth, 2 leather and rubber, 3 metal, 4 glass and polish, 5 wax and bone, 6 wood */
(function (root) {
  'use strict';
  const T = root.THREE, PI = Math.PI, K = root.Robots.kit, { X, Z } = K;
  const BONE = { hips: 0, chest: 1, head: 2, armR: 3, foreR: 4, handR: 5, armL: 6, foreL: 7, handL: 8, thighR: 9, shinR: 10, footR: 11, thighL: 12, shinL: 13, footL: 14, skirt: 15, spin: 16, flap: 17, swing: 18,
    body: 0, snout: 1, legFR: 2, legFL: 3, legBR: 4, legBL: 5, wingR: 6, wingL: 7, tipR: 8, tipL: 9, tail: 10 }; // the last row is for creatures, which have a rig of their own
  const MAT = { skin: 0, cloth: 1, leather: 2, metal: 3, glass: 4, wax: 5, wood: 6 };
  const hex = {}, rgb = c => hex[c] || (hex[c] = (q => [q.r, q.g, q.b])(new T.Color(c)));
  const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  /* ---- bodies: sculpted ahead of time in Blood (see sculpt/), kept in sculpt.js as packed points ---- */
  const bodies = {};
  function body(name) { // every point: place, direction, color, two bones with the share of the second, material
    if (bodies[name]) return bodies[name];
    const [n, tris, src] = root.Sculpted[name], out = { pos: [], nor: [], col: [], bone: [], mat: [], idx: [] };
    let d;
    if (src instanceof Uint8Array) d = new DataView(src.buffer, src.byteOffset, src.byteLength);
    else { const raw = atob(src); d = new DataView(new ArrayBuffer(raw.length)); for (let i = 0; i < raw.length; i++) d.setUint8(i, raw.charCodeAt(i)); }
    const three = f => [f(0), f(1), f(2)], N = n * 6, C = n * 9, B = n * 12, I = n * 16;
    for (let i = 0; i < n; i++) {
      out.pos.push(three(q => (d.getUint16(i * 6 + q * 2, true) - 32768) / 16000)); out.nor.push(unit(three(q => d.getUint8(N + i * 3 + q) / 127.5 - 1))); out.col.push(three(q => d.getUint8(C + i * 3 + q) / 255));
      out.bone.push([d.getUint8(B + i * 4), d.getUint8(B + i * 4 + 1), d.getUint8(B + i * 4 + 2) / 255]); out.mat.push(d.getUint8(B + i * 4 + 3)); }
    for (let i = 0; i < tris * 3; i++) out.idx.push(d.getUint16(I + i * 2, true));
    return (bodies[name] = out);
  }

  /* ---- a figure: clay and hard parts on one skeleton ---- */
  const L = { // finishes for hard parts: [color, material, glow, tint]
    trim: ['#ffffff', 'metal', 0, 1], iron: ['#3a3a40', 'metal'], dark: ['#24232a', 'metal'], steel: ['#9a9da4', 'metal'], brass: ['#b98a3e', 'metal'], copper: ['#b0633c', 'metal'], rust: ['#7e4a30', 'metal'], red: ['#96312a', 'metal'], yellow: ['#dba32c', 'metal'], teal: ['#3c6f6c', 'metal'], white: ['#ddd8cb', 'metal'],
    wood: ['#7a5236', 'wood'], pale: ['#a88a62', 'wood'], coffin: ['#59402f', 'wood'], leather: ['#5a3d2a', 'leather'], strap: ['#2e2420', 'leather'], rubber: ['#1d1d21', 'leather'], canvas: ['#8d7a5a', 'cloth'], rag: ['#8f4a62', 'cloth'], paper: ['#e6dabc', 'cloth'], seal: ['#b02c40', 'wax'], wax: ['#efe2c4', 'wax'], bone: ['#d9cba6', 'wax'], leaf: ['#7fae3c', 'skin'],
    glass: ['#a9c98e', 'glass'], pane: ['#6f9a78', 'glass'], blue: ['#7fb4bd', 'glass'], black: ['#0c0c10', 'glass'], eye: ['#e9e4da', 'glass'],
    ember: ['#ff8a3c', 'skin', 1], coal: ['#ff5a22', 'skin', 1], gold: ['#ffd98a', 'skin', 1], lime: ['#cfe86a', 'skin', 1], shine: ['#dff59a', 'glass', 0.55], bulb: ['#fff3c4', 'skin', 1], flare: ['#ff6a4a', 'skin', 1], green: ['#a6f0a0', 'skin', 1], pink: ['#ff86a8', 'skin', 1], mint: ['#c8f59a', 'skin', 1], steam: ['#d8f0c0', 'skin', 0.9], cyan: ['#a8ecff', 'skin', 1], amber: ['#ffc24a', 'cloth', 0.55], hi: ['#e8c02e', 'cloth', 0.22]
  };
  class Figure {
    constructor(S) { this.S = S; this.pos = []; this.nor = []; this.col = []; this.bn = []; this.mt = []; this.idx = []; this.bone = 0; this.lv = 0; this.w = null; }
    on(b, fn, lv = 0) { const was = [this.bone, this.lv]; this.bone = BONE[b]; this.lv = lv || this.lv; fn(this); [this.bone, this.lv] = was; return this; }
    // move: an optional matrix, or a function that places each point (the arms)
    clay(m, o = {}) { const base = this.pos.length / 3, M = o.move; m.pos.forEach((p, i) => { let n = m.nor[i]; if (M) [p, n] = M(p, n, m.bone[i]); this.pos.push(...p); this.nor.push(...n); this.col.push(...m.col[i]); const b = o.bone ? o.bone(m.bone[i]) : m.bone[i]; this.bn.push(b[0], b[1], b[2]); this.mt.push(m.mat[i], 0, 0, this.lv); }); for (let i = 0; i < m.idx.length; i++) this.idx.push(base + m.idx[i]); return this; }
    // Work along a handle: inside fn, y runs along dir from the point at.
    grip(at, dir, fn, roll = 0) { const was = this.M; this.M = new T.Matrix4().compose(new T.Vector3(...at), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...unit(dir))), new T.Vector3(1, 1, 1)).multiply(new T.Matrix4().makeRotationY(roll)); fn(this); this.M = was; return this; }
    add(s, look, p = [0, 0, 0], r = [0, 0, 0], sc) { // a hard part, as the robots have them
      const m = r.isMatrix4 ? r : new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), sc ? new T.Vector3(...sc) : new T.Vector3(1, 1, 1)); if (this.M) m.premultiply(this.M); const nm = new T.Matrix3().getNormalMatrix(m), v = new T.Vector3(), [c, mat, glow, tint] = Array.isArray(look) ? look : L[look], C = rgb(c), flip = m.determinant() < 0, seen = [];
      for (let i = 0; i < s.p.length; i++) { const j = flip ? i - i % 3 + 2 - i % 3 : i, a = s.p[j], n = s.n[j]; let hit = -1; for (let q = seen.length - 1; q >= 0 && q > seen.length - 9; q--) { const [w, at] = seen[q]; if (w === j || s.p[w] === a && s.n[w] === n || Math.abs(s.p[w][0] - a[0]) + Math.abs(s.p[w][1] - a[1]) + Math.abs(s.p[w][2] - a[2]) + Math.abs(s.n[w][0] - n[0]) + Math.abs(s.n[w][1] - n[1]) + Math.abs(s.n[w][2] - n[2]) < 1e-5 && s.e[w] === s.e[j]) { hit = at; break; } }
        if (hit < 0) { hit = this.pos.length / 3; seen.push([j, hit]); v.set(...a).applyMatrix4(m); this.pos.push(v.x, v.y, v.z); v.set(...n).applyMatrix3(nm).normalize(); this.nor.push(v.x, v.y, v.z); this.col.push(...C); this.bn.push(this.bone, this.bone, 0); this.mt.push(MAT[mat] + s.e[j] * 0.4, glow || 0, tint || 0, this.lv); } this.idx.push(hit); }
      return this;
    }
    both(fn) { fn(1, 'R'); fn(-1, 'L'); return this; }
    rod(a, b, r, look = 'steel', n = 8, r2) { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), l = d.length(), t = r2 == null ? r : r2, c = Math.min(r, t) * 0.3; return this.add(K.turn([[0, -l / 2], [r - c, -l / 2, 1], [r, -l / 2 + c], [t, l / 2 - c, 1], [t - c, l / 2], [0, l / 2]], n), look, 0, new T.Matrix4().compose(A.add(B).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), new T.Vector3(1, 1, 1))); }
    lamp(p, r, look = 'bulb', o = {}) { return this.add(K.turn([[r * 1.3, -r * 0.7], [r * 1.35, r * 0.3, 1], [r * 1.2, r * 0.45], [r, r * 0.45], [r * 0.95, r * 0.2]], 12), o.rim || 'steel', p, o.r || Z).add(K.turn([[r, r * 0.2], [r * 0.7, r * 0.42], [0, r * 0.55]], 12), look, p, o.r || Z); }
    geo() { const g = new T.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new T.Float32BufferAttribute(a, s)); f('position', this.pos, 3); f('normal', this.nor, 3); f('color', this.col, 3); f('aB', this.bn, 3); f('aM', this.mt, 4); g.setIndex(this.idx); return g; }

    /* arms: one straight arm in clay per people, bent here so that each hand reaches its grip.
       grip: { at, axis, from } where the fist closes, along which way the handle runs, and where the elbow points */
    arm(side, arm, hand, g) {
      const S = this.S, L_ = side > 0 ? 'R' : 'L', sh = [S.sh[0] * side, S.sh[1], S.sh[2]], l1 = S.la, l2 = S.lf, ax = unit(g.axis || [side, 0, 0]);
      const reach = S.hand || 0.05; let at = g.at, dir = unit(sub(at, sh)), wrist; // the wrist sits just behind the fist
      const solve = w => { let d = sub(w, sh), l = len(d); const u = unit(d), m = Math.min(l, (l1 + l2) * 0.995); const a = (l1 * l1 + m * m - l2 * l2) / (2 * m), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)); let p = g.elbow || [side * 0.6, -0.8, -0.5]; p = unit(add3(p, u, -dot(p, u))); return [add3(add3(sh, u, a), p, h), add3(sh, u, m), p]; };
      let E, W, P; for (let i = 0; i < 4; i++) { wrist = add3(at, dir, -reach); [E, W, P] = solve(wrist); let f = unit(sub(W, E)); f = add3(f, ax, -dot(f, ax)); dir = unit(len(f) < 0.05 ? cross(ax, P) : f); }
      if (len(sub(W, wrist)) > 0.012) this.short = Math.max(this.short || 0, len(sub(W, wrist))); S['el' + L_] = E; S['wr' + L_] = W;
      const nrm = unit(cross(unit(sub(W, sh)), P)), frame = (a, b) => { const y = unit(sub(a, b)); const x = nrm, z = cross(x, y); return [x, y, z]; }, F1 = frame(sh, E), F2 = frame(E, W), put = (F, o, q) => [0, 1, 2].map(i => o[i] + F[0][i] * q[0] + F[1][i] * q[1] + F[2][i] * q[2]);
      this.clay(arm, { bone: b => { const t = q => q === 3 ? BONE['arm' + L_] : q === 4 ? BONE['fore' + L_] : q; return [t(b[0]), t(b[1]), b[2]]; }, move: (p, n, b) => { const w = b[0] === 4 ? 1 - (b[1] === 4 ? 0 : b[2]) : b[1] === 4 ? b[2] : 0, a = put(F1, sh, p), c = put(F2, E, [p[0], p[1] + l1, p[2]]), u = put(F1, [0, 0, 0], n), v = put(F2, [0, 0, 0], n); return [a.map((q, i) => q + (c[i] - q) * w), unit(u.map((q, i) => q + (v[i] - q) * w))]; } });
      const z = unit(sub(at, W)), zz = unit(add3(z, ax, -dot(z, ax))), y = cross(zz, ax); const hb = BONE['hand' + (g.hold || L_)];
      return this.clay(hand, { bone: () => [hb, hb, 0], move: (p, n) => [[0, 1, 2].map(i => at[i] + ax[i] * p[0] + y[i] * p[1] + zz[i] * p[2]), [0, 1, 2].map(i => ax[i] * n[0] + y[i] * n[1] + zz[i] * n[2])] });
    }
  }

  /* ---- the skeleton in the graphics chip ----
     uS: 0 hip, 1 knee, 2 ankle, 3 shoulder, 4 5 right elbow and wrist, 6 7 left elbow and wrist, 8 neck, 9 waist, 10 weapon pivot,
         11 stride, lift, lean, bob   12 the blow: style, reach, turn, lunge   13 gear pivot   14 gear: speed, amount, turn on a blow, held in the hand */
  const RIG = `
    attribute vec3 aB; attribute vec4 aM, iAnim, iTint; uniform vec4 uS[15];
    /* iAnim: walk phase, walking 0..1, blow 0..1, level * 2 + flash; iTint: rgb, clock in seconds */
    mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
    mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
    mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
    mat3 aim(vec3 u, vec3 v) { u = normalize(u); v = normalize(v); float c = dot(u, v), k = 1. / max(1. + c, .02); vec3 w = cross(u, v); return mat3(w.x*w.x*k+c, w.x*w.y*k+w.z, w.x*w.z*k-w.y, w.x*w.y*k-w.z, w.y*w.y*k+c, w.y*w.z*k+w.x, w.x*w.z*k+w.y, w.y*w.z*k-w.x, w.z*w.z*k+c); }
    float gPh, gGo, gHit, gUp, gT; vec3 gOff; mat3 gC;
    float level() { return floor(iAnim.w * .5); }
    void stance() {
      gPh = iAnim.x; gGo = iAnim.y; gHit = iAnim.z; gUp = 4. * gHit * (1. - gHit); gT = iTint.w; vec4 M = uS[11], A = uS[12];
      gOff = vec3(-sin(gPh) * M.w * .55 * gGo + .006 * sin(gT * .8) * (1. - gGo), -M.w * (gGo * (.5 + .5 * cos(2. * gPh)) + .12 * (1. - gGo) * (1. + sin(gT * 1.7)) + .5 * gHit), A.w * (gHit - .35 * gUp));
      gC = ry(-.2 * cos(gPh) * gGo + A.z * (gHit - .8 * gUp)) * rz(.05 * sin(gPh) * gGo) * rx(M.z * gGo + .16 * abs(A.w) * 4. * gHit - .10 * gUp + .012 * sin(gT * 1.7));
    }
    vec3 chest(vec3 p) { return gC * (p - uS[9].xyz) + uS[9].xyz + gOff; }
    /* where the gear is during a blow. Both hands hang on it, and the arms follow. */
    vec3 gear(vec3 p, float side, out mat3 R) {
      vec4 A = uS[12]; vec3 P = uS[10].xyz; float s = A.x; R = mat3(1.); p.y += .012 * sin(gPh * 2.) * gGo;
      if (s < 1.5) { R = rx(.10 * gHit); p.z += A.y * (gHit - .45 * gUp); }                                                      /* shove */
      else if (s < 2.5) { P.x *= side; float h = side > 0. ? 1. : .72; R = rz(-side * .35 * gHit) * rx(A.y * h * (-1.25 * gUp + .55 * gHit) - side * .28 * cos(gPh) * gGo); } /* one in each hand */
      else if (s < 3.5) { R = rx(-.35 * A.y * gHit); p.z -= A.y * gHit; }                                                        /* recoil */
      else if (s < 4.5) R = rx(A.y * (-1.2 * gUp + .75 * gHit));                                                                 /* overhead */
      else if (s < 5.5) { R = rx(-.12 * gUp); p.z += A.y * (gHit - .7 * gUp); }                                                  /* thrust */
      else { R = rx(-.5 * A.y * gHit + .03 * sin(gT * 1.3)); p.y += .12 * A.y * gHit + .008 * sin(gT * 1.3); }                    /* raise */
      p = R * (p - P) + P; R = gC * R; return chest(p);
    }
    void leg(float b, vec3 p, out vec3 q, out mat3 R) { // hip, knee and a foot that is set down and stays
      float side = b > 11.5 ? -1. : 1., a = gPh + (side < 0. ? 3.14159 : 0.), part = b - (side < 0. ? 12. : 9.); vec4 M = uS[11]; vec2 H = uS[0].yz, K = uS[1].yz, A = uS[2].yz, H1 = H + gOff.yz, A1 = A + vec2(max(0., sin(a)) * M.y, -cos(a) * M.x) * gGo + vec2(0., side * uS[12].w * .5 * gHit), d = A1 - H1;
      float l1 = length(K - H), l2 = length(A - K), l = min(length(d), (l1 + l2) * .999); vec2 u = normalize(d); float c = clamp((l1 * l1 + l * l - l2 * l2) / (2. * l1 * l), -1., 1.), s = sqrt(1. - c * c); vec2 K1 = H1 + l1 * vec2(u.x * c + u.y * s, u.y * c - u.x * s), E = H1 + u * l;
      if (part < .5) { R = aim(vec3(0., K - H), vec3(0., K1 - H1)); q = R * (p - vec3(0., H)) + vec3(0., H1); } else if (part < 1.5) { R = aim(vec3(0., A - K), vec3(0., E - K1)); q = R * (p - vec3(0., K)) + vec3(0., K1); }
      else { R = rx((.85 * max(0., sin(a + .5)) - .35 * max(0., -cos(a)) * step(0., sin(a))) * gGo); q = R * (p - vec3(0., A)) + vec3(0., E); }
      q.x += gOff.x * clamp((p.y - A.x) / (H.x - A.x), 0., 1.);
    }
    void bone(float b, vec3 p, out vec3 q, out mat3 R) {
      if (b < .5) { R = ry(.14 * cos(gPh) * gGo); q = R * p + gOff; }
      else if (b < 1.5) { R = gC; q = chest(p); }
      else if (b < 2.5) { mat3 L = ry(.17 * cos(gPh) * gGo + .22 * sin(gT * .55 + sin(gT * .31) * 2.) * (1. - gGo) * (1. - gHit)) * rx(-uS[11].z * .75 * gGo + .05 * sin(gT * .9)); R = gC * L; q = chest(L * (p - uS[8].xyz) + uS[8].xyz); }
      else if (b > 4.5 && b < 5.5) q = gear(p, 1., R);
      else if (b > 7.5 && b < 8.5) q = gear(p, -1., R);
      else if (b < 8.5) { /* an arm: find the hand, then bend the elbow to reach it */
        float side = b > 5.5 ? -1. : 1.; vec3 S = uS[3].xyz * vec3(side, 1., 1.), E = side > 0. ? uS[4].xyz : uS[6].xyz, W = side > 0. ? uS[5].xyz : uS[7].xyz, S1 = chest(S), W1 = gear(W, side, R), D = W1 - S1, e = gC * (E - S);
        float l1 = length(E - S), l2 = length(W - E), l = clamp(length(D), abs(l1 - l2) + .01, (l1 + l2) * .999); vec3 d = normalize(D), n = e - d * dot(e, d); n = normalize(n + vec3(1e-4)); float c = (l1 * l1 + l * l - l2 * l2) / (2. * l1 * l); vec3 E1 = S1 + (d * c + n * sqrt(max(0., 1. - c * c))) * l1;
        if (mod(b, 3.) < .5) { R = aim(e, E1 - S1) * gC; q = R * (p - S) + S1; } else { R = aim(gC * (W - E), S1 + d * l - E1) * gC; q = R * (p - E) + E1; }
      }
      else if (b < 14.5) leg(b, p, q, R);
      else if (b < 15.5) { vec3 H = vec3(0., uS[0].y, 0.); R = rx(-.22 * gGo - .07 * sin(gPh * 2.) * gGo + .02 * sin(gT * 1.1)); q = R * (p - H) + H + gOff; }
      else { vec3 P = uS[13].xyz; vec4 G = uS[14]; mat3 L; float side = 1.;
        if (b < 16.5) L = ry(mod(gT * G.x, 6.28318)); else if (b < 17.5) { L = mat3(1.); p = P + (p - P) * (1. + G.y * sin(gT * G.x)); } else L = rx(G.y * sin(gT * G.x) + G.z * (gHit - gUp) + .25 * sin(gPh * 2.) * gGo * G.y) * rz(G.y * .6 * sin(gT * G.x * .7 + 1.));
        p = L * (p - P) + P; if (G.w > .5) q = gear(p, side, R); else { R = gC; q = chest(p); } R = R * L; }
    }
    void rig(inout vec3 p, inout vec3 n, out mat3 R) {
      R = mat3(1.); if (aM.w > level() + .5) { p = vec3(0., .3, 0.); return; }
      stance(); vec3 a; bone(aB.x, p, a, R); if (aB.z > .004) { vec3 b; mat3 Q; bone(aB.y, p, b, Q); a = mix(a, b, aB.z); R = R * (1. - aB.z) + Q * aB.z; } p = a; n = R * n;
    }`;

  /* Creatures on four legs or two wings. uS: 0 front leg, 1 back leg, 2 head, 3 wing, 4 tail, 5 wing joint, 6 swing, lift, bob, wing beat, 7 the blow: reach, rear up, nod */
  const BEAST = RIG.slice(0, RIG.indexOf('float gPh')) + `
    float level() { return floor(iAnim.w * .5); }
    void rig(inout vec3 p, inout vec3 n, out mat3 R) {
      float b = aB.x, ph = iAnim.x, go = iAnim.y, hit = iAnim.z, up = 4. * hit * (1. - hit), t = iTint.w; vec4 M = uS[6], A = uS[7]; R = mat3(1.); vec3 v = p; mat3 Q = mat3(1.);
      if (aM.w > level() + .5) { p = vec3(0., .3, 0.); return; }
      float beat = sin(t * M.w); mat3 G = rx(-A.y * up + .08 * sin(ph * 2.) * go) * rz(.05 * sin(ph) * go); vec3 C = vec3(0., uS[1].y, uS[1].z), off = vec3(0., M.z * (abs(sin(ph)) * go - .25 * (1. - go) * (1. + sin(t * 2.1))) - beat * .035 * step(.1, M.w), A.x * (hit - .5 * up));
      if (b > 1.5 && b < 5.5) { /* legs: opposite corners move together */
        float side = mod(b, 2.) < .5 ? 1. : -1., back = b > 3.5 ? 1. : 0., a = ph + (side * (1. - 2. * back) > 0. ? 0. : 3.14159); vec3 P = back > .5 ? uS[1].xyz : uS[0].xyz; P.x *= side; float k = clamp((P.y - v.y) / P.y, 0., 1.);
        Q = rx(M.x * cos(a) * go * k); v = Q * (v - P) + P; v.y += M.y * max(0., sin(a)) * go * k; vec3 g = G * (P - C) + C + off - P; v += g * (1. - k); n = Q * n; R = Q; p = v; return; }
      if (b > .5 && b < 1.5) { Q = ry(.2 * sin(t * .7 + sin(t * .4) * 2.) * (1. - go)) * rx(A.z * (hit - .6 * up) + .06 * sin(ph * 2. + .6) * go + .05 * sin(t * 1.3)); v = Q * (v - uS[2].xyz) + uS[2].xyz; }
      else if (b > 5.5 && b < 9.5) { float side = mod(b, 2.) < .5 ? 1. : -1.; if (b > 7.5) { vec3 J = uS[5].xyz * vec3(side, 1., 1.); Q = rz(side * (.55 * sin(t * M.w - 1.1) - .1)); v = Q * (v - J) + J; } vec3 P = uS[3].xyz * vec3(side, 1., 1.); mat3 W = rz(side * (.62 * beat + .12)); v = W * (v - P) + P; Q = W * Q; }
      else if (b > 9.5) { float d = max(0., uS[4].z - v.z); v.x += sin(ph * .8 + t * 1.6 - d * 6.) * d * .32; v.y += sin(t * 1.1 - d * 4.) * d * .14; }
      p = G * (v - C) + C + off; R = G * Q; n = R * n;
    }`;

  const MODELS = {}, FORM = {}, cache = {};
  const model = name => cache[name] || (cache[name] = MODELS[name]());
  const style = S => [S.hip, S.knee, S.ankle, S.sh, S.elR, S.wrR, S.elL, S.wrL, S.neck, S.waist, S.pivot || [0, S.sh[1], S.sh[2]], [S.stride, S.lift, S.lean, S.bob], [S.blow || 1, S.reach || 0.1, S.turn || 0, S.lunge || 0], S.gear || [0, 1, 0], S.play || [0, 0, 0, 0]].map(v => new T.Vector4(v[0], v[1], v[2], v[3] || 0));
  const skins = {};
  const skin = name => { if (skins[name]) return skins[name]; const f = model(name), beast = f.S.beast, u = { value: beast ? Array.from({ length: 15 }, (_, i) => { const v = beast[i] || [0, 0, 0]; return new T.Vector4(v[0], v[1], v[2], v[3] || 0); }) : style(f.S) }, rig = beast ? BEAST : RIG; return (skins[name] = { mat: root.Surface.living(rig, u), depth: root.Surface.livingDepth(rig, u) }); };
  root.Figures = { body, Figure, BONE, L, MODELS, FORM, RIG, model, skin, has: n => Object.prototype.hasOwnProperty.call(MODELS, n), get names() { return Object.keys(MODELS).filter(n => !/_path/.test(n)); }, pace: name => PI / (2 * model(name).S.stride) };
})(typeof globalThis !== 'undefined' ? globalThis : this);
