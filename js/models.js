/* Lampblack: the oil pump, and a few simple shapes that the city is built from too. Fighters are in figures.js and fighters.js, robots in robots.js. */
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

  function unpackModel(name) {
    const [n, tris, src] = root.SculptedModels[name];
    const d = src instanceof Uint8Array ? src : Uint8Array.from(atob(src), c => c.charCodeAt(0));
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength), g = new T.BufferGeometry();
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), sm = new Float32Array(n * 3), pv = new Float32Array(n * 3), k = new Float32Array(n * 4), mt = new Float32Array(n);
    const oNor = n * 6, oSm = n * 9, oCol = n * 12, oPv = n * 15, oK = n * 21, oMt = n * 25;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) {
        pos[i * 3 + j] = (v.getUint16((i * 3 + j) * 2, true) - 32768) / 8000;
        nor[i * 3 + j] = d[oNor + i * 3 + j] / 127.5 - 1;
        col[i * 3 + j] = d[oCol + i * 3 + j] / 255;
        sm[i * 3 + j] = d[oSm + i * 3 + j] / 127.5 - 1;
        pv[i * 3 + j] = (v.getUint16(oPv + (i * 3 + j) * 2, true) - 32768) / 8000;
      }
      k[i * 4] = d[oK + i * 4]; k[i * 4 + 1] = d[oK + i * 4 + 1]; k[i * 4 + 2] = d[oK + i * 4 + 2] / 255; k[i * 4 + 3] = d[oK + i * 4 + 3] / 255;
      mt[i] = d[oMt + i] / 255;
    }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setAttribute('aSm', new T.BufferAttribute(sm, 3));
    g.setAttribute('aPv', new T.BufferAttribute(pv, 3)); g.setAttribute('aK', new T.BufferAttribute(k, 4));
    g.setAttribute('aMt', new T.BufferAttribute(mt, 1));
    return g;
  }
  const cache = {}, model = name => cache[name] || (cache[name] = unpackModel(name));

  const RIG = `
    attribute vec3 aSm, aPv; attribute vec4 aK; attribute vec4 iAnim; attribute vec4 iTint;
    mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
    /* iAnim: phase, walking 0..1, attack 0..1, flash; iTint: rgb, level */
    void rig(inout vec3 p, inout vec3 n){
      float k = aK.x, ph = iAnim.x; mat3 m = mat3(1.);
      if (aK.y > iTint.w + .5) { p = vec3(0.,.3,0.); return; }
      vec3 off = vec3(0.);
      if (k < .5) return;
      m = rx(sin(ph * .5) * .3); /* the nodding beam */
      p = m * (p - aPv) + aPv + off; n = m * n;
    }`;

  const creatureMaterial = () => root.Surface.figure(RIG), creatureDepth = () => root.Surface.figureDepth(RIG);
  const outlineMaterial = () => new T.ShaderMaterial({
    side: T.BackSide, uniforms: { ink: { value: new T.Color(INK) }, w: { value: 0.022 } },
    vertexShader: RIG + ' uniform float w; void main(){ vec3 p = position, n = aSm; rig(p, n); p += n * w; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.); }',
    fragmentShader: 'uniform vec3 ink; void main(){ gl_FragColor = vec4(ink, 1.); }'
  });

  root.Models = { model, Build, names: ['mill'], creatureMaterial, creatureDepth, outlineMaterial, sph, dome, cyl, cone, box, tor, lathe, INK };
})(typeof globalThis !== 'undefined' ? globalThis : this);
