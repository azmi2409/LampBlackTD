/* Lampblack: the weather and what it leaves on the roofs. It only reads the match, so nothing here changes the rules.
   Flood  shallow water: one map says how deep it stands on every roof, for the eye and for the feet,
   Spill  rain, rings in the water, flying drops, and the oil and blood that stay on the tiles until the rain takes them. */
(function (root) {
  'use strict';
  const T = root.THREE, C = root.Sim.CFG, W = root.World, SX = 6.4, SY = 21.4, NX = 96, NY = 160, TOP = 0.095;

  // Where water stands: a stream across the road, where every machine has to wade, and pools between the tiles. [x, y, half width, half length] in lane space.
  const POOLS = {
    kiln: { stream: [6.9, 1.25, 0.5], pools: [[-2.9, 13.5, 1.8, 1.4], [3.1, 16.8, 1.6, 1.1]], tint: [0.036, 0.080, 0.072] },
    glass: { stream: [7.2, 1.35, 0.7], pools: [[2.5, 12.3, 2.0, 1.6], [-3.2, 16.4, 1.4, 1.3]], tint: [0.03, 0.105, 0.075] },
    night: { stream: [6.8, 1.2, 0.3], pools: [[-3.3, 11.6, 1.2, 1.7], [1.2, 15.6, 2.2, 1.1]], tint: [0.03, 0.07, 0.115] },
    due: { stream: [7.1, 1.3, 0.6], pools: [[0.2, 13.1, 1.7, 1.8], [3.7, 10.4, 1.0, 0.9], [-3.6, 16.9, 1.4, 0.9]], tint: [0.075, 0.06, 0.12] }
  };
  // What runs out of whom: oil from the machines, blood from the living, sap from the elves of the greenhouse and a violet damp from the undead.
  const FLUID = { oil: '#0b090d', blood: '#7c1218', kiln: '#6b1a10', night: '#7c1218', glass: '#45601c', due: '#4c2b66', water: '#a9c0c6' };

  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), p = hash(i, j), q = hash(i + 1, j), r = hash(i, j + 1), s = hash(i + 1, j + 1); return (p + (q - p) * a) * (1 - b) + (r + (s - r) * a) * b; }
  const ease = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  function depthOf(who, lane, x, y) {
    const P = POOLS[who], [sy, sw, wave] = P.stream, s = lane * 7.3; let f = 1 - Math.abs(y - sy - Math.sin(x * 0.75 + s) * wave) / sw;
    for (const [px, py, rx, ry] of P.pools) f = Math.max(f, 1 - Math.hypot((x - px) / rx, (y - py) / ry));
    f += (noise(x * 0.9 + s, y * 0.9) - 0.5) * 0.55 + (noise(x * 2.3 - s, y * 2.3) - 0.5) * 0.25; return ease(0.02, 0.5, f);
  }

  // The same place in every shader: from the world to a lane's own square of the map.
  const POOL = `uniform sampler2D tPool;
    vec3 laneOf(vec2 p) { float t = step(p.y, ${W.MID.toFixed(1)}); p = mix(p, vec2(-p.x, ${(2 * W.MID).toFixed(1)} - p.y), t); float r = step(0., p.x); return vec3((p.x - (r * 2. - 1.) * ${W.LANE_X.toFixed(2)} + ${SX.toFixed(2)}) / ${(SX * 2).toFixed(2)}, (p.y - (${W.Z0.toFixed(2)})) / ${SY.toFixed(2)}, t * 2. + r); }
    float inside(vec3 l) { return step(0., l.x) * step(l.x, 1.) * step(0., l.y) * step(l.y, 1.); }
    float pool(vec2 p) { vec3 l = laneOf(p); return texture2D(tPool, vec2((l.z + clamp(l.x, .008, .992)) * .25, l.y)).r * inside(l); }\n`;
  const map = new T.DataTexture(new Uint8Array(NX * 4 * NY * 4), NX * 4, NY, T.RGBAFormat); map.magFilter = map.minFilter = T.LinearFilter; map.wrapS = map.wrapT = T.ClampToEdgeWrapping;
  const shared = { tPool: { value: map }, rain: { value: 1 } };

  /* ---- the water itself: one flat sheet over the wet part of each roof, clear from above and a mirror along it, dimpled by the rain ---- */
  function flood(scene) {
    const U = root.Surface.uniforms(), tint = { value: [0, 1, 2, 3].map(() => new T.Vector3()) }, v = new T.Vector3(), g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0], 3));
    const mesh = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: T.DoubleSide, uniforms: { tWater: U.tWater, tMirror: U.tMirror, mirrorOn: U.mirrorOn, time: U.time, aoRes: U.aoRes, tPool: shared.tPool, rain: shared.rain, tint },
      vertexShader: 'varying vec3 w; void main(){ w = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: POOL + `varying vec3 w; uniform sampler2D tWater, tMirror; uniform float mirrorOn, time, rain; uniform vec2 aoRes; uniform vec3 tint[4];
        vec2 toss(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
        vec2 rings(vec2 p, float t) { // one drop at a time in each cell, somewhere new every time
          vec2 i = floor(p), f = p - i; vec2 h = toss(i); float q = t + h.x * 7., n = floor(q), a = q - n; vec2 d = f - .5 - (toss(i + n * 19.7) - .5) * .5; float r = length(d), k = r - a * .42;
          return d / max(r, .02) * sin(k * 46.) * smoothstep(.10, 0., abs(k)) * (1. - a) * smoothstep(.5, .4, r); }
        void main() {
          float d = pool(w.xz); if (d < .015) discard; vec3 l = laneOf(w.xz);
          vec2 a = texture2D(tWater, w.xz * .19 + time * vec2(.010, .016)).rg + texture2D(tWater, w.zx * .37 - time * vec2(.018, .008)).rg - 1.; a *= .55;
          if (rain > 0.) a += (rings(w.xz * 1.35, time * 1.5) + rings(w.zx * 1.9 + 7.3, time * 1.9)) * rain;
          vec3 n = normalize(vec3(a.x * .34, 1., a.y * .34)), v = normalize(cameraPosition - w), body = l.z < .5 ? tint[0] : l.z < 1.5 ? tint[1] : l.z < 2.5 ? tint[2] : tint[3];
          float f = .55 + .45 * pow(1. - max(0., dot(n, v)), 5.); vec3 sky = mix(vec3(.032,.028,.036), vec3(.22,.06,.028), pow(1. - max(0., n.y * v.y), 2.));
          vec3 seen = mix(sky, pow(texture2D(tMirror, vec2(1. - gl_FragCoord.x / aoRes.x, gl_FragCoord.y / aoRes.y) + a * vec2(.020, .034)).rgb, vec3(2.2)), mirrorOn);
          seen /= 1. + 14. * min(seen.r, min(seen.g, seen.b)); // the gray sky is dimmed, fires and lamps are not
          vec2 c = w.xz + a * .3; float net = min(texture2D(tWater, c * .26 + time * vec2(.017, .011)).b, texture2D(tWater, c.yx * .33 - time * vec2(.013, .019)).b);
          float in_ = smoothstep(.10, .30, d), glint = pow(max(0., dot(n, normalize(v + vec3(.53, .73, .43)))), 240.), lap = smoothstep(.10, .20, d) * smoothstep(.42, .24, d) * (.45 + a.x * 1.6);
          vec3 col = seen * mix(vec3(1.), .35 + 1.3 * body / max(body.r, max(body.g, body.b)), .85) * f * 1.9 + pow(body * (2.0 + d * 1.2), vec3(2.2)) * (1. - .6 * f) + (vec3(.02) + body) * 2.4 * net * net * (1. - .5 * in_ * d) * (1. - f) + vec3(1., .72, .45) * glint * 2.4 + vec3(.12, .13, .13) * max(0., lap) * .5 + vec3(.22, .28, .32) * max(0., a.x + a.y) * .16;
          float thick = mix(.30, .52 + .34 * d + f * .5, in_); gl_FragColor = vec4(pow(col, vec3(1. / 2.2)) * in_, min(1., thick) * smoothstep(.015, .10, d)); // the rim is only a dark, wet edge
        }` }));
    mesh.frustumCulled = false; mesh.renderOrder = -3; scene.add(mesh);
    const F = { mesh, turn: 0,
      dress(peoples) { // peoples[i] lives on roof i
        const D = map.image.data; peoples.forEach((who, lane) => { tint.value[lane].fromArray(POOLS[who].tint); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = (j * NX * 4 + lane * NX + i) * 4; D[k] = depthOf(who, lane, (i + 0.5) / NX * SX * 2 - SX, (j + 0.5) / NY * SY) * 255; D[k + 3] = 255; } });
        map.needsUpdate = true; F.turn++;
        // Only squares of the roof that hold water are drawn, so the dry ones cost nothing.
        const pos = [], B = 4, wet = (lane, a, b) => { for (let j = b - 1; j <= b + B; j++) for (let i = a - 1; i <= a + B; i++) if (i >= 0 && j >= 0 && i < NX && j < NY && D[(j * NX * 4 + lane * NX + i) * 4] > 2) return true; return false; };
        for (let lane = 0; lane < 4; lane++) for (let b = 0; b < NY; b += B) for (let a = 0; a < NX; a += B) { if (!wet(lane, a, b)) continue; const q = [[a, b], [a + B, b], [a + B, b + B], [a, b + B]].map(([i, j]) => W.toWorld(lane, i / NX * SX * 2 - SX, j / NY * SY, v).toArray()); for (const i of [0, 2, 1, 0, 3, 2]) pos.push(q[i][0], TOP, q[i][2]); }
        g.dispose(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); F.share = pos.length / 18 / (4 * NX * NY / B / B);
      },
      depth(lane, x, y) { const i = Math.floor((x + SX) / SX / 2 * NX), j = Math.floor(y / SY * NY); return i < 0 || j < 0 || i >= NX || j >= NY ? 0 : map.image.data[(j * NX * 4 + lane * NX + i) * 4] / 255; } };
    return F;
  }

  /* ---- everything that falls, splashes and stains ---- */
  const send = (a, n) => { if (n) { a.updateRange.count = n * a.itemSize; a.needsUpdate = true; } }; // only the part in use goes to the graphics chip
  const DROPS = 640, RINGS = 90, STAINS = 110, RAIN = 520, TAPS = 170;
  class Spill {
    constructor(scene) {
      const U = root.Surface.uniforms(), flat = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), up = new T.PlaneGeometry(1, 1);
      const many = (g, sets, n) => { const q = new T.InstancedBufferGeometry(); q.index = g.index; q.setAttribute('position', g.attributes.position); q.setAttribute('uv', g.attributes.uv); const out = sets.map(([name, size]) => { const a = new T.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(T.DynamicDrawUsage); q.setAttribute(name, a); return a; }); q.instanceCount = 0; return [q, ...out]; };
      const show = (g, mat, order) => { const m = new T.Mesh(g, new T.ShaderMaterial(Object.assign({ transparent: true, depthWrite: false }, mat))); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
      this.rings = []; this.stains = []; this.busy = 0; this.sI = 0; this.focus = new T.Vector3();
      const LAY = 'varying vec2 q, w; void main(){ q = uv * 2. - 1.; vec3 p = vec3(iA.x, HIGH, iA.y) + position * iA.z; w = p.xz; GO; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }';
      // Oil and blood: a blot with ragged edges and loose spots. In water it thins out and spreads.
      let g; [g, this.stA, this.stC] = many(flat, [['iA', 4], ['iC', 4]], STAINS);
      this.stain = show(g, { uniforms: { tPool: shared.tPool, tWater: U.tWater },
        vertexShader: 'attribute vec4 iA, iC; varying vec4 c; varying float age;' + LAY.replace('HIGH', '.117').replace('GO', 'c = iC; age = iA.w'),
        fragmentShader: POOL + `varying vec2 q, w; varying vec4 c; varying float age; uniform sampler2D tWater;
          void main() {
            float r = length(q), s = c.a * 17.3, wet = smoothstep(.1, .4, pool(w)), n = texture2D(tWater, q * .12 + s).a, m = texture2D(tWater, q * .38 + s * 1.7).a, e = r * mix(1., .8, wet) + (n - .5) * 1.3 + (m - .5) * .55;
            float body = smoothstep(.60, .52, e), spots = smoothstep(.70, .75, m) * smoothstep(1., .55, r), a = max(body, spots) * smoothstep(1., .88, r) * (1. - smoothstep(.55, 1., age)) * mix(.88, .5, wet); if (a < .01) discard;
            float h = smoothstep(.60, .15, e), oil = step(dot(c.rgb, vec3(1.)), .2), lamp = smoothstep(.56, .70, texture2D(tWater, w * .33 + n * .1).a);
            vec3 sheen = (.5 + .5 * cos(6.28 * (h * 1.6 + n * 1.5 + vec3(0., .33, .67)))) * oil * mix(.07, .30, wet);
            gl_FragColor = vec4(c.rgb * (1.25 - h * .5) + vec3(.50, .32, .24) * lamp * h * .34 + sheen, a);
          }` }, -2);
      // Rings where a foot or a drop meets the water. On dry tiles they are not drawn.
      [g, this.riA] = many(flat, [['iA', 4]], RINGS);
      this.ring = show(g, { uniforms: { tPool: shared.tPool },
        vertexShader: 'attribute vec4 iA; varying float age;' + LAY.replace('HIGH', '.119').replace('GO', 'age = iA.w'),
        fragmentShader: POOL + `varying vec2 q, w; varying float age; void main() {
            float r = length(q), k = r - .12 - age * .74, d = smoothstep(.08, .35, pool(w)), foam = smoothstep(.52, .1, r) * pow(max(0., 1. - age * 2.6), 2.); if (d <= 0. || r > 1.) discard; float wave = sin(k * 24.) * smoothstep(.26, 0., abs(k)), s = wave * (.55 + .45 * dot(q / max(r, .01), vec2(.77, .63)));
            gl_FragColor = vec4(mix(vec3(.03, .035, .04), vec3(.92, .90, .84), max(step(0., s), step(.05, foam))), max(abs(s) * (1. - age), foam * .8) * d * .9); }` }, -1);
      // Drops in the air: small lit beads.
      this.sp = Array.from({ length: DROPS }, () => ({ l: 0 })); const pg = new T.BufferGeometry(); this.dP = new T.BufferAttribute(new Float32Array(DROPS * 3), 3).setUsage(T.DynamicDrawUsage); this.dC = new T.BufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(T.DynamicDrawUsage); pg.setAttribute('position', this.dP); pg.setAttribute('aC', this.dC);
      this.drops = new T.Points(pg, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 600 } },
        vertexShader: 'attribute vec4 aC; varying vec3 c; uniform float k; void main(){ c = aC.rgb; vec4 p = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = max(1.5, min(aC.w / -p.z, .012) * k); }',
        fragmentShader: 'varying vec3 c; void main(){ vec2 u = gl_PointCoord * 2. - 1.; float r = dot(u, u); if (r > 1.) discard; float l = dot(vec3(u, sqrt(1. - r)), vec3(-.42, -.62, .66)); gl_FragColor = vec4(c * (.6 + .7 * max(0., l)) + vec3(.95, .85, .75) * smoothstep(.86, .97, l) * .7, .92); }' })); this.drops.frustumCulled = false; this.drops.renderOrder = 1; scene.add(this.drops);
      // Rain. The graphics chip moves every streak by itself, so it costs the game nothing per drop.
      const seeds = (a, n) => { for (let i = 0; i < n; i++) a.setXYZ(i, Math.random(), Math.random(), Math.random()); }, air = { t: { value: 0 }, c: { value: this.focus }, wide: { value: 30 } }; let s; this.air = air;
      [g, s] = many(up, [['iS', 3]], RAIN); seeds(s, RAIN);
      this.rain = show(g, { uniforms: air, side: T.DoubleSide,
        vertexShader: `attribute vec3 iS; varying vec2 u; varying float a; uniform float t, wide; uniform vec3 c; void main() {
          vec3 box = vec3(wide, 14., wide * 1.1), fall = vec3(-2.4, -20., 1.6) * (.85 + .3 * iS.x), p = (fract(iS + fall * t / box - vec3(c.x, 0., c.z) / box) - vec3(.5, 0., .5)) * box + vec3(c.x, 0., c.z);
          vec3 side = normalize(cross(fall, cameraPosition - p)); u = uv; a = (.45 + .55 * iS.z) * smoothstep(0., 1.2, p.y); p += normalize(fall) * position.y * -1.7 + side * position.x * .04; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
        fragmentShader: 'varying vec2 u; varying float a; void main(){ gl_FragColor = vec4(.80, .80, .84, a * .62 * (1. - abs(u.x * 2. - 1.)) * smoothstep(0., .5, u.y) * smoothstep(1., .7, u.y)); }' }, 4);
      // Where it lands on the dry tiles: a quick little ring. The water draws its own.
      [g, s] = many(flat, [['iS', 3]], TAPS); seeds(s, TAPS);
      this.taps = show(g, { uniforms: Object.assign({ tPool: shared.tPool }, air),
        vertexShader: POOL.replace('uniform sampler2D tPool;', '').replace(/float pool[^\n]*\n/, '') + `attribute vec3 iS; varying vec2 q, w; varying float a; uniform float t, wide; uniform vec3 c; void main() {
          float k = t * 2.2 + iS.z * 11., n = floor(k); a = k - n; vec2 box = vec2(wide, wide * 1.1) * .8, h = fract(iS.xy + n * vec2(.754877, .569840)); vec2 p = (fract(h - c.xz / box) - .5) * box + c.xz; q = uv * 2. - 1.; vec3 o = vec3(p.x, .121, p.y) + position * .15 * inside(laneOf(p)); w = p; gl_Position = projectionMatrix * viewMatrix * vec4(o, 1.); }`,
        fragmentShader: POOL + 'varying vec2 q, w; varying float a; void main(){ float r = length(q), k = abs(r - .15 - a * .8); if (pool(w) > .2) discard; gl_FragColor = vec4(.86, .82, .78, smoothstep(.2, 0., k) * (1. - a) * .5); }' }, 1);
      this.rain.geometry.instanceCount = RAIN; this.taps.geometry.instanceCount = TAPS;
    }
    clear() { this.rings = []; this.stains = []; for (const s of this.sp) s.l = 0; }
    // Drops thrown up from p. push sends them all a little one way.
    toss(p, color, n, out, up, size) {
      const c = color.isColor ? color : new T.Color(color);
      for (let i = 0; i < n; i++) { const s = this.sp[this.sI = (this.sI + 1) % DROPS], a = Math.random() * 6.283, v = out * (0.35 + Math.random() * 0.65); s.x = p.x + Math.cos(a) * 0.1; s.y = p.y; s.z = p.z + Math.sin(a) * 0.1; s.vx = Math.cos(a) * v; s.vz = Math.sin(a) * v; s.vy = up * (0.45 + Math.random() * 0.75); s.l = 1.4; s.s = size * (0.55 + Math.random() * 0.8); s.r = c.r; s.g = c.g; s.b = c.b; }
    }
    pulse(x, z, size, dur) { if (this.rings.length < RINGS) this.rings.push({ x, z, size, dur, t: 0 }); }
    // A step in the water. A big one throws more.
    splash(p, big) { if (this.busy > 9) return; this.busy++; this.pulse(p.x, p.z, 0.55 + big * 0.75, 0.75 + big * 0.2); this.toss({ x: p.x, y: 0.12, z: p.z }, WATER, Math.min(18, Math.round(5 + big * 5)), 0.9 + big * 0.6, 2.3 + big * 0.7, 0.10 + big * 0.025); }
    // Something was hit: a few drops, and now and then a spot on the ground.
    hurt(p, fluid) { if (this.busy > 9) return; this.busy++; this.toss({ x: p.x, y: p.y + 0.5, z: p.z }, INK[fluid], 3, 1.5, 2.0, 0.10); if (Math.random() < 0.16) this.blot(p, fluid, 0.34 + Math.random() * 0.2); }
    // Something fell: a burst and a blot under it.
    burst(p, fluid, r) { this.toss({ x: p.x, y: p.y + 0.45, z: p.z }, INK[fluid], Math.min(46, Math.round(7 + r * 11)), 1.7 + r * 1.2, 2.4 + r * 0.9, 0.12 + r * 0.04); this.blot(p, fluid, 0.6 + r * 1.25); }
    blot(p, fluid, size) { if (p.y > 1.4) return; const c = INK[fluid]; if (this.stains.length >= STAINS) this.stains.shift(); this.stains.push({ x: p.x + (Math.random() - 0.5) * 0.3, z: p.z + (Math.random() - 0.5) * 0.3, size, c, seed: Math.random(), t: 0, dur: 9 + size * 3 }); }
    draw(dt, t, at, k, o) { // o: calm (nothing fights, so the rain rinses faster), still (reduced motion), level
      this.busy = 0; this.focus.set(at.x, 0, at.z); this.air.t.value = t; this.air.wide.value = at.wide; this.rain.visible = this.taps.visible = !o.still; shared.rain.value = o.still || o.level < 1 ? 0 : 1;
      this.rain.geometry.instanceCount = o.level < 2 ? RAIN >> 1 : RAIN; this.taps.geometry.instanceCount = o.level < 2 ? TAPS >> 2 : TAPS; this.drops.material.uniforms.k.value = k;
      let n = 0; this.stains = this.stains.filter(s => { s.t += dt / s.dur * (o.calm ? 4 : 1); if (s.t >= 1) return false; this.stA.array.set([s.x, s.z, s.size * (0.55 + 0.45 * Math.min(1, s.t * s.dur * 4)) * (1 + s.t * 0.12), s.t], n * 4); this.stC.array.set([s.c.r, s.c.g, s.c.b, s.seed], n++ * 4); return true; }); this.stain.geometry.instanceCount = n; this.stain.visible = n > 0; send(this.stA, n); send(this.stC, n);
      n = 0; this.rings = this.rings.filter(s => { s.t += dt / s.dur; if (s.t >= 1) return false; this.riA.array.set([s.x, s.z, s.size, s.t], n++ * 4); return true; }); this.ring.geometry.instanceCount = n; this.ring.visible = n > 0; send(this.riA, n);
      let live = 0; for (let i = 0; i < DROPS; i++) { const s = this.sp[i]; if (s.l > 0) { s.l -= dt; s.vy -= 11 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.y < 0.1) s.l = 0; } if (s.l > 0) { this.dP.setXYZ(live, s.x, s.y, s.z); this.dC.setXYZW(live++, s.r, s.g, s.b, s.s); } } this.drops.geometry.setDrawRange(0, live); this.drops.visible = live > 0; send(this.dP, live); send(this.dC, live);
    }
  }
  const INK = {}; for (const k in FLUID) INK[k] = new T.Color(FLUID[k]); const WATER = INK.water;

  root.Wet = { flood, Spill, POOLS, FLUID };
})(typeof globalThis !== 'undefined' ? globalThis : this);
