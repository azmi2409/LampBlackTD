/* Lampblack: draws a match. Reads the state, never changes it. */
(function (root) {
  'use strict';
  const T = root.THREE, S_ = root.Sim, C = S_.CFG, M = root.Models, B = root.Robots, FG = root.Figures, W = root.World;
  const TRIM = ['#9aa6ad', '#dd9450', '#ffdc78', '#b9dce5', '#dcc0ff'].map(c => new T.Color(c)), TEAM = ['#4fb3a1', '#c05a83'].map(c => new T.Color(c));
  const SIZE = [0.95, 1.04, 1.13, 1.22, 1.31], TALL = 1.12, ELEMENT = { Fire: '#ff8a5a', Leaf: '#b8d98a', Air: '#b9dce5', Rock: '#c6aa88', Thunder: '#dcc0ff', Water: '#72b8e0' };
  const FLY = { eye: 0.75, bat: 0.7 }, OILY = new Set(['wrecker']), FOE = new T.Color('#ff3b30'), DARED = new T.Color('#d65cff'), HIRE = new T.Color('#ffb03c'), STUN = new T.Color('#f1e7d2'), HERO = new T.Color('#ffd98a'), GRAVE = new T.Color('#ff86a8'), RISEN = new T.Color(1, 2, 1), // RISEN: the robots' paint reads green above 1.5 as "called back"
     BEAM = new T.Color('#e8ffb8'), SHELL = new T.Color('#ffb45a'), CAP = 120;

  const FALL = new T.Color(), FLARE = new T.Color('#ffb060').convertSRGBToLinear();
  class View {
    constructor(canvas, opts) {
      const r = this.r = new T.WebGLRenderer(Object.assign({ canvas, antialias: typeof WebGL2RenderingContext === 'undefined', powerPreference: 'high-performance' }, opts));
      r.outputEncoding = T.LinearEncoding;
      this.scene = new T.Scene(); this.scene.fog = new T.Fog('#4a2a22', 30, 0.0075); // where the haze starts and how thick it is: see surface.js
      this.cam = new T.PerspectiveCamera(36, 1, 0.5, 420);
      this.scene.add(new T.HemisphereLight(new T.Color('#c2bccb').convertSRGBToLinear(), new T.Color('#7a5444').convertSRGBToLinear(), 0.50));
      // One low sun throws soft shadows. Its box follows the camera, so the shadow map stays sharp where you look.
      const sun = this.sun = new T.DirectionalLight(new T.Color('#ffc592').convertSRGBToLinear(), 2.05), sh = sun.shadow; sun.castShadow = true; sh.mapSize.set(1024, 1024); sh.camera.near = 1; sh.camera.far = 90; sh.bias = -0.0012; sh.normalBias = 0.035; this.scene.add(sun, sun.target);
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; this.sunDir = new T.Vector3(8, 11, 6.5).normalize(); sun.position.copy(this.sunDir);
      this.scene.traverse(o => { if (o.isLight) o.layers.enable(2); }); this.world = W.build(this.scene);
      this.t = 0; this.look = new Map(); this.ghosts = []; this.lead = 0; this.beams = []; this.waves = []; this.shake = 0;
      this.mat = M.creatureMaterial(); this.matDepth = M.creatureDepth(); this.ink = M.outlineMaterial(); this.metal = B.material(); this.metalDepth = B.depth(); this.kinds = {}; this.ao = new root.Surface.Occlusion(r);
      // The finishing steps need a buffer that can hold more than white. Without one the game still runs, drawn straight to the screen.
      const L = root.Light, type = L.format(r); if (type) { this.film = new L.Film(r, type, this.ao.depth.texture); this.mirror = new L.Mirror(r, type); this.fog = new L.Fog(r, type, this.ao.depth.texture, sun, this.sunDir); this.mirror.off(); } this.top = this.level = type ? 5 : 2;
      this.initExtras(); this.ash(); this.wet = new root.Wet.Spill(this.scene);
      this.rect = { x: 0, y: 0, w: 1, h: 1 }; this.pan = { x: 0, z: 0, zoom: 1 }; this.spot = 'mine'; this.goal = null; this.at = null;
      this.dpr = 1; this.slow = 0;
    }
    kind(name) {
      if (this.kinds[name]) return this.kinds[name];
      const dead = name.endsWith('!'), bot = dead || B.has(name), live = !dead && FG.has(name), g = (dead ? B.wreck(name.slice(0, -1)) : (bot ? B : live ? FG : M).model(name, 1)).clone(), anim = new T.InstancedBufferAttribute(new Float32Array(CAP * 4), 4), tint = new T.InstancedBufferAttribute(new Float32Array(CAP * 4), 4), skin = live && FG.skin(name), depth = dead ? B.wreckLook()[1] : bot ? this.metalDepth : live ? skin.depth : this.matDepth;
      anim.setUsage(T.DynamicDrawUsage); tint.setUsage(T.DynamicDrawUsage); g.setAttribute('iAnim', anim); g.setAttribute('iTint', tint);
      const a = new T.InstancedMesh(g, dead ? B.wreckLook()[0] : bot ? this.metal : live ? skin.mat : this.mat, CAP), b = bot || live ? null : new T.InstancedMesh(g, this.ink, CAP); a.instanceMatrix.setUsage(T.DynamicDrawUsage); // robots and people go without the drawn outline
      a.frustumCulled = false; a.castShadow = a.receiveShadow = true; a.customDepthMaterial = depth; a.layers.enable(1); a.layers.enable(2); this.world.solids.push([a, depth]); this.scene.add(a);
      if (b) { b.instanceMatrix = a.instanceMatrix; b.frustumCulled = false; b.renderOrder = -1; this.scene.add(b); }
      return (this.kinds[name] = { a, b, anim, tint, live, n: 0 });
    }
    initExtras() {
      const inst = (g, mat, n) => { const m = new T.InstancedMesh(g, mat, n); m.frustumCulled = false; m.count = 0; this.scene.add(m); return m; }, tinted = (...a) => { const m = inst(...a); m.setColorAt(0, STUN); return m; }; // the colors have to be there before the first frame, or the shader is built without them
      const flatRing = (a, b) => new T.RingGeometry(a, b, 36).rotateX(-Math.PI / 2);
      this.shadow = inst(new T.CircleGeometry(1, 18).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#0b090c', transparent: true, opacity: 0.2, depthWrite: false }), 420); // contact only: the sun and ambient occlusion do the rest
      this.tiles = inst(new T.PlaneGeometry(1.14, 1.14).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#c8f07a', transparent: true, opacity: 0.42, depthWrite: false }), 42);
      this.scorch = tinted(new T.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.36, depthWrite: false }), 420);
      this.shields = inst(new T.SphereGeometry(1, 12, 8), new T.MeshBasicMaterial({ color: '#a8dfea', transparent: true, opacity: 0.22, wireframe: true, depthWrite: false }), 420);
      this.scorchColor = new T.Color();
      // Every fighter and machine stands on a ring in its side's color, so both read at a glance in the dark
      this.pads = tinted(flatRing(0.82, 1), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false }), 420);
      this.pick = new T.Mesh(flatRing(0.56, 0.7), new T.MeshBasicMaterial({ color: '#c8f07a', transparent: true, opacity: 0.95, depthWrite: false })); this.reach = new T.Mesh(flatRing(0.965, 1), new T.MeshBasicMaterial({ color: '#f1e7d2', transparent: true, opacity: 0.7, depthWrite: false }));
      this.aggro = new T.Mesh(flatRing(0.975, 1), new T.MeshBasicMaterial({ color: '#ffb03c', transparent: true, opacity: 0.6, depthWrite: false })); // how near a melee fighter lets machines come before it moves
      this.pick.visible = this.reach.visible = this.aggro.visible = false; this.scene.add(this.pick, this.reach, this.aggro);
      this.corks = inst(M.cyl(0.09, 0.13, 0.26, 8).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: '#ffc86a' }), 160);
      this.orbs = inst(M.sph(0.14, 9, 7), new T.MeshBasicMaterial({ color: '#b8f5a0' }), 80);
      this.notes = inst(M.tor(0.2, 0.05, Math.PI * 2, 14).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: '#dff59a' }), 80);
      this.spools = inst(M.cyl(0.14, 0.14, 0.12, 8), new T.MeshBasicMaterial({ color: '#ff5a48' }), 100);
      this.crates = inst(new T.BoxGeometry(0.36, 0.36, 0.36), new T.MeshBasicMaterial({ color: '#ff8a5a' }), 60);
      this.guards = tinted(new T.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, wireframe: true, depthWrite: false }), 240); // a closed shell: hits do little until a Breaker opens it
      this.herds = inst(new T.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#7fc4ff', transparent: true, opacity: 0.2, depthWrite: false }), 240); // Ticks close enough together to cover one another stand on one blue patch
      this.cones = inst(new T.CylinderGeometry(0.16, 0.72, 2.6, 14, 1, true).translate(0, 1.3, 0), new T.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.26, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }), 90);
      this.beam = tinted(M.cyl(0.07, 0.07, 1, 6), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 }), 24);
      for (const [m, k] of [[this.corks, 1.9], [this.orbs, 1.7], [this.notes, 1.6], [this.spools, 2], [this.crates, 1.9], [this.beam, 1.9]]) { if (this.film) m.material.color.multiplyScalar(k); m.layers.enable(2); } // shots burn brighter than white
      // Health bars: camera-facing quads
      const q = new T.PlaneGeometry(1, 1), g = new T.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
      this.hpA = new T.InstancedBufferAttribute(new Float32Array(420 * 4), 4); this.hpB = new T.InstancedBufferAttribute(new Float32Array(420 * 2), 2); g.setAttribute('iA', this.hpA); g.setAttribute('iB', this.hpB);
      this.hp = new T.Mesh(g, new T.ShaderMaterial({ depthTest: false, transparent: true,
        vertexShader: 'attribute vec4 iA; attribute vec2 iB; varying vec2 u; varying vec2 k; void main(){ u = uv; k = vec2(iA.w, iB.y); vec4 p = modelViewMatrix * vec4(iA.xyz, 1.); p.xy += position.xy * vec2(iB.x, .15); gl_Position = projectionMatrix * p; }',
        fragmentShader: 'varying vec2 u; varying vec2 k; void main(){ vec2 e = min(u, 1. - u); float b = step(.18, e.y) * step(.035, e.x); vec3 on = k.y > .5 ? vec3(.42,.85,.70) : vec3(1.,.33,.26); vec3 c = mix(vec3(.03,.025,.035), u.x < k.x ? on : vec3(.26,.22,.25), b); gl_FragColor = vec4(c, .95); }' }));
      this.hp.frustumCulled = false; this.hp.renderOrder = 20; this.scene.add(this.hp);
      // One batch of camera-facing roof arrows; neutral matchups have no marker.
      const ag = new T.InstancedBufferGeometry(); ag.index = q.index; ag.setAttribute('position', q.attributes.position); ag.setAttribute('uv', q.attributes.uv);
      this.arrowA = new T.InstancedBufferAttribute(new Float32Array(420 * 4), 4).setUsage(T.DynamicDrawUsage); ag.setAttribute('iA', this.arrowA);
      this.arrows = new T.Mesh(ag, new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
        vertexShader: 'attribute vec4 iA; varying vec2 u; varying float sign; void main(){ u = uv * 2. - 1.; sign = iA.w; vec4 p = modelViewMatrix * vec4(iA.xyz, 1.); p.xy += position.xy * vec2(.34,.42); gl_Position = projectionMatrix * p; }',
        fragmentShader: 'varying vec2 u; varying float sign; void main(){ vec2 p = vec2(u.x, u.y * sign); bool head = p.y > 0. && abs(p.x) < 1. - p.y; bool stem = p.y <= 0. && abs(p.x) < .3; if (!head && !stem) { if (abs(p.x) > .48 && (p.y < -.16 || abs(p.x) > 1.22 - p.y)) discard; gl_FragColor = vec4(.06,.04,.04,.85); } else gl_FragColor = vec4(sign > 0. ? vec3(.722,.851,.541) : vec3(1.,.541,.353),1.); }' }));
      this.arrows.frustumCulled = false; this.arrows.renderOrder = 21; this.scene.add(this.arrows);
      // Where a boss is about to strike: a circle or a strip on the ground that fills up until it lands
      const mg = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), g3 = new T.InstancedBufferGeometry(); g3.index = mg.index; g3.setAttribute('position', mg.attributes.position); g3.setAttribute('uv', mg.attributes.uv);
      this.mA = new T.InstancedBufferAttribute(new Float32Array(16 * 4), 4).setUsage(T.DynamicDrawUsage); this.mB = new T.InstancedBufferAttribute(new Float32Array(16 * 4), 4).setUsage(T.DynamicDrawUsage); g3.setAttribute('iA', this.mA); g3.setAttribute('iB', this.mB);
      this.marks = new T.Mesh(g3, new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        vertexShader: 'attribute vec4 iA, iB; varying vec2 u; varying vec2 size; varying float full; varying float gold; void main(){ gold = iB.w; u = vec2(uv.x * 2. - 1., 1. - uv.y); size = iB.xy; full = iB.z; vec2 p = vec2(position.x * iB.x, position.z * iB.y); float c = cos(iA.w), s = sin(iA.w); gl_Position = projectionMatrix * viewMatrix * vec4(iA.x + p.x * c + p.y * s, iA.y, iA.z - p.x * s + p.y * c, 1.); }',
        fragmentShader: 'varying vec2 u; varying vec2 size; varying float full; varying float gold; void main(){ bool strip = size.y > size.x * 1.5; float edge, in_; if (strip) { vec2 d = vec2((1. - abs(u.x)) * size.x, min(u.y, 1. - u.y) * size.y * 2.); edge = min(d.x, d.y); in_ = u.y; } else { float r = length(vec2(u.x, u.y * 2. - 1.)); if (r > 1.) discard; edge = (1. - r) * size.x; in_ = r; } float line = 1. - smoothstep(.07, .13, edge), fill = 1. - smoothstep(full - .02, full, in_), bars = strip ? step(.5, fract((u.y * size.y * 2. + abs(u.x) * size.x) * .8)) : step(.5, fract(in_ * size.x * .9)); gl_FragColor = vec4(mix(mix(vec3(1., .2, .1), vec3(1., .68, .12), gold), mix(vec3(1., .72, .35), vec3(1., .95, .7), gold), line), max(line * .95, fill * (.34 + .16 * bars) + .1)); }' }));
      this.marks.frustumCulled = false; this.marks.renderOrder = 2; this.scene.add(this.marks);
      // Shockwave rings
      const rg = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), g2 = new T.InstancedBufferGeometry(); g2.index = rg.index; g2.setAttribute('position', rg.attributes.position); g2.setAttribute('uv', rg.attributes.uv);
      this.rA = new T.InstancedBufferAttribute(new Float32Array(60 * 4), 4); this.rB = new T.InstancedBufferAttribute(new Float32Array(60 * 4), 4); g2.setAttribute('iA', this.rA); g2.setAttribute('iB', this.rB);
      this.ring = new T.Mesh(g2, new T.ShaderMaterial({ transparent: true, depthWrite: false,
        vertexShader: 'attribute vec4 iA, iB; varying vec2 u; varying vec4 k; void main(){ u = uv * 2. - 1.; k = iB; gl_Position = projectionMatrix * viewMatrix * vec4(iA.xyz + position * iA.w, 1.); }',
        fragmentShader: 'varying vec2 u; varying vec4 k; void main(){ float r = length(u), p = k.w; float a = smoothstep(p, p - .1, r) * smoothstep(p - .42, p, r); gl_FragColor = vec4(k.rgb, a * (1.05 - p)); }' }));
      this.ring.frustumCulled = false; this.scene.add(this.ring);
      // Sparks
      const n = this.sparkN = 520, pg = new T.BufferGeometry(); this.sp = Array.from({ length: n }, () => ({ l: 0 })); this.sI = 0;
      this.sP = new T.BufferAttribute(new Float32Array(n * 3), 3); this.sC = new T.BufferAttribute(new Float32Array(n * 4), 4); pg.setAttribute('position', this.sP); pg.setAttribute('aC', this.sC);
      this.sparks = new T.Points(pg, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 600 } },
        vertexShader: 'attribute vec4 aC; varying vec3 c; uniform float k; void main(){ c = aC.rgb; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(aC.w / -p.z, .02) * k; }',
        fragmentShader: 'varying vec3 c; void main(){ vec2 u = gl_PointCoord - .5; if (dot(u, u) > .24) discard; gl_FragColor = vec4(c * (dot(u, u) > .13 ? .8 : 1.) * mix(1., 1.8, smoothstep(.12, .5, max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)))), 1.); }' }));
      this.sparks.frustumCulled = false; this.scene.add(this.sparks);
    }
    ash() { const n = 90, g = new T.BufferGeometry(), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([Math.random(), Math.random(), Math.random()], i * 3); g.setAttribute('position', new T.BufferAttribute(a, 3)); this.dust = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, c: { value: new T.Vector3() }, k: { value: 600 } },
        vertexShader: 'uniform float t, k; uniform vec3 c; varying float a; void main(){ vec3 p = position; p = fract(p + vec3(t * .012 + sin(t * .3 + p.y * 9.) * .01, t * .03, t * .008)); vec3 w = c + (p - vec3(.5, 0., .5)) * vec3(26., 11., 30.); a = sin(p.y * 3.14) * (.35 + .65 * fract(position.x * 7.)); vec4 q = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * q; gl_PointSize = .09 * k / -q.z; }',
        fragmentShader: 'varying float a; void main(){ vec2 u = gl_PointCoord - .5; gl_FragColor = vec4(1.7, .8, .35, smoothstep(.25, .05, dot(u, u)) * a * .8); }' })); this.dust.frustumCulled = false; this.scene.add(this.dust); }
    spark(p, color, n, sp, size, up) {
      const c = new T.Color(color);
      for (let i = 0; i < n; i++) { const s = this.sp[this.sI = (this.sI + 1) % this.sparkN], a = Math.random() * 6.28, v = sp * (0.4 + Math.random() * 0.6); Object.assign(s, { x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v, vy: (up || 2.5) * (0.4 + Math.random()), vz: Math.sin(a) * v, l: 0.45 + Math.random() * 0.35, s: size * (0.6 + Math.random() * 0.7), r: c.r, g: c.g, b: c.b }); }
    }
    wave(p, color, rad, dur, y) { if (this.waves.length < 60) this.waves.push({ x: p.x, y: y || 0.16, z: p.z, c: new T.Color(color), rad, dur, t: 0 }); }

    /* ---- camera ---- */
    resize(w, h, rect, dpr) {
      this.w = w; this.h = h; this.rect = rect; this.dpr = dpr || this.dpr; this.cam.fov = 36;
      this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false); const pw = Math.floor(w * this.dpr), ph = Math.floor(h * this.dpr); this.ao.size(pw, ph); if (this.film) { this.film.size(pw, ph); this.mirror.size(pw, ph); this.fog.size(this.ao.depth.width, this.ao.depth.height); } this.cam.aspect = w / h;
      this.cam.setViewOffset(w, h, w / 2 - (rect.x + rect.w / 2), h / 2 - (rect.y + rect.h / 2), w, h); this.cam.updateProjectionMatrix();
      this.sparks.material.uniforms.k.value = h * this.dpr / (2 * Math.tan(this.cam.fov * Math.PI / 360)); this.goal = this.fit(this.spot);
      if (!this.at) this.at = { ...this.goal };
    }
    fit(name) { // on a short screen, give up some of the path so the tiles stay big enough to tap
      if (!['mine', 'ally', 'rival1', 'rival2'].includes(name)) return this.fitTo(name, 0);
      const tall = this.rect.h > this.rect.w * 1.05; let g;
      // How much of the path to show; the tiles start at GRID_Y. On small screens the tiles come first: nothing walks the path while you build.
      const ahead = this.rect.phone ? this.rect.battle ? [2.6, 3.4, 4.2, 5, 5.8] : [8] : tall ? [-0.5, 1.5, 3.5, 5.5] : [2.6, 4.6, 6.4];
      for (const y0 of ahead) { g = this.fitTo(name, y0, tall); const px = C.CELL * this.h / (2 * Math.tan(this.cam.fov * Math.PI / 360) * g.d); if (px >= (this.rect.phone ? 44 : 46)) break; }
      return g;
    }
    fitTo(name, y0, tall) { // closest camera that keeps the chosen place inside the free part of the screen
      const lane = { mine: 0, ally: 1, rival1: 2, rival2: 3 }[name], pts = [], v = new T.Vector3();
      let cx, cz, pitch, yaw = 0;
      if (lane != null) {
        const phone = this.rect.phone, side = phone ? 4.25 : 4.5, back = phone ? 0.3 : tall ? 1.3 : 0.6;
        for (const x of [-side, side]) for (const y of [y0, C.GRID_Y + C.ROWS * C.CELL + back]) pts.push(W.toWorld(lane, x, y));
        if (phone && this.rect.battle) pts.push(W.toWorld(lane, 0, y0).setY(1.4)); // boxes sit right above the roof: keep the heads in front of the first row clear of them
        pitch = tall ? 0.98 : 0.86; if (lane > 1) yaw = Math.PI;
      } else {
        const team = name === 'core2' ? 1 : 0, c = W.corePos(team), s = team ? -1 : 1; if (team) yaw = Math.PI;
        for (const x of [-6, 6]) for (const z of [-7, 4.5]) pts.push(new T.Vector3(c.x + x, z > 0 ? 0 : 0, c.z + z * s)); pts.push(new T.Vector3(c.x, 7.4, c.z)); pitch = 0.62;
      }
      cx = (Math.min(...pts.map(p => p.x)) + Math.max(...pts.map(p => p.x))) / 2; cz = (Math.min(...pts.map(p => p.z)) + Math.max(...pts.map(p => p.z))) / 2;
      const cam = this.cam.clone(), R = this.rect, ok = d => {
        this.place(cam, { x: cx, z: cz, d, pitch, yaw }); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
        let lo = 1e9, hi = -1e9; const fine = pts.every(p => { v.copy(p).project(cam); const x = (v.x + 1) / 2 * this.w, y = (1 - v.y) / 2 * this.h; lo = Math.min(lo, y); hi = Math.max(hi, y); return x > R.x + 2 && x < R.x + R.w - 2; });
        return { fine: fine && hi - lo < R.h - 4, mid: (lo + hi) / 2 };
      };
      let a = 6, b = 160; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; ok(m).fine ? b = m : a = m; }
      // Slide along the ground until the place sits in the middle of the free area.
      const s = yaw ? -1 : 1; for (let i = 0; i < 6; i++) { const e = ok(b).mid - (R.y + R.h / 2); cz += s * e * b * 2 * Math.tan(this.cam.fov * Math.PI / 360) / this.h / Math.sin(pitch); }
      return { x: cx, z: cz, d: b, pitch, yaw };
    }
    place(cam, g) { cam.position.set(g.x + Math.sin(g.yaw) * Math.cos(g.pitch) * g.d, Math.sin(g.pitch) * g.d, g.z + Math.cos(g.yaw) * Math.cos(g.pitch) * g.d); cam.lookAt(g.x, 0, g.z); }
    focus(name, jump) { this.spot = name; this.pan = { x: 0, z: 0, zoom: 1 }; this.goal = this.fit(name); if (jump) this.at = { ...this.goal }; }
    drag(dx, dy) { const k = this.at.d * this.pan.zoom * 2 * Math.tan(this.cam.fov * Math.PI / 360) / this.h, s = Math.cos(this.at.yaw); this.pan.x = Math.max(-26, Math.min(26, this.pan.x - dx * k * s)); this.pan.z = Math.max(-34, Math.min(20, this.pan.z - dy * k * s / Math.sin(this.at.pitch))); }
    zoom(f) { this.pan.zoom = Math.max(0.45, Math.min(2.4, this.pan.zoom * f)); }
    ground(px, py) { const v = new T.Vector3(px / this.w * 2 - 1, 1 - py / this.h * 2, 0.5).unproject(this.cam).sub(this.cam.position), k = -this.cam.position.y / v.y; return k > 0 ? v.multiplyScalar(k).add(this.cam.position) : null; }
    cell(px, py) { // the tile on the player's own lane under a screen point
      const p = this.ground(px, py); if (!p) return null;
      const c = Math.floor((p.x + W.LANE_X + C.HALF_W) / C.CELL), r = Math.floor((p.z - W.Z0 - C.GRID_Y) / C.CELL);
      return c >= 0 && c < C.COLS && r >= 0 && r < C.ROWS ? { c, r } : null;
    }
    spotAt(px, py) { const p = this.ground(px, py); return p && { x: p.x + W.LANE_X, y: p.z - W.Z0 }; } // the same, in the measures of the rules
    screen(p) { const v = p.clone().project(this.cam); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h, on: v.z < 1 }; }

    /* ---- events from the rules ---- */
    event(e, S) {
      const at = (x, y, h) => { const p = W.toWorld(e.lane, x, y); p.y = h == null ? 0.5 : h; return p; }, L = this.look;
      switch (e.e) {
        case 'atk': { const l = L.get(e.id); if (l) { l.atk = 1; if (l.wade > 0.35 && Math.random() < 0.4) this.wet.splash(l.p, l.r * 0.7); } break; }
        case 'hit': { const l = L.get(e.id); if (l) { l.flash = 1; const elements = Array.isArray(e.element) ? e.element : [e.element]; if (l.p && (e.element || Math.random() < 0.5)) for (const element of elements) this.spark({ x: l.p.x, y: l.p.y + 0.5, z: l.p.z }, ELEMENT[element] || (e.by === 'ring' ? '#dff59a' : '#ffc86a'), 2, 1.6, 0.11); if (l.p && l.fluid && Math.random() < 0.45) this.wet.hurt(l.p, l.fluid); } break; }
        case 'die': { const l = L.get(e.id); if (l && l.p) { this.ghosts.push({ name: l.name, p: l.p.clone(), yaw: l.yaw, s: l.s, t: 0, tint: l.tint, lv: l.lv }); const p = { x: l.p.x, y: l.p.y + 0.4, z: l.p.z }; this.spark(p, e.f ? '#ffc86a' : '#ff5a48', e.boss ? 60 : 7, e.boss ? 5 : 2.4, e.boss ? 0.32 : 0.17, e.boss ? 6 : 3); this.spark(p, '#8f8c90', e.boss ? 40 : 4, 2, 0.14); if (l.fluid) this.wet.burst(l.p, l.fluid, e.boss ? 2.6 : l.r); if (l.wade > 0.3) this.wet.splash(l.p, e.boss ? 3 : 1.3); if (e.boss) { this.wave(p, '#ffe2a0', 5, 0.8); this.shake = 0.5; } } L.delete(e.id); break; }
        case 'beam': case 'reflect': {
          const a = at(e.x, e.y, 0.85), b = at(e.tx, e.ty, 0.85), elements = Array.isArray(e.element) ? e.element : [e.element], color = e.e === 'reflect' ? '#b9dce5' : ELEMENT[elements[0]] || '#dff59a';
          if (this.beams.length < 24) this.beams.push({ a, b, t: 0.3, dur: 0.3, w: e.e === 'reflect' ? 0.8 : 1.8, c: new T.Color(color) });
          this.spark(b, color, e.e === 'reflect' ? 5 : 8, 1.8, 0.13);
          if (e.e === 'reflect') this.wave(a, color, 0.9, 0.3, 0.5);
          const l = L.get(e.id); if (l) l.atk = 1;
          break;
        }
        case 'aura': { const elements = Array.isArray(e.element) ? e.element : [e.element]; this.wave(at(e.x, e.y), ELEMENT[elements[0]] || '#dcc0ff', e.rad, 0.7); const l = L.get(e.id); if (l) l.atk = 0.65; break; }
        case 'chime': this.wave(at(e.x, e.y), '#dff59a', 2.0, 0.42); break;
        case 'slam': this.wave(at(e.x, e.y), '#ff8a5a', 1.9, 0.4); this.spark(at(e.x, e.y, 0.1), '#8f8679', 5, 2.4, 0.16); break;
        case 'steam': this.wave(at(e.x, e.y), '#ffffff', 2.2, 0.55); this.spark(at(e.x, e.y, 0.9), '#ffffff', 9, 1.6, 0.26, 3.4); break;
        case 'stun': this.wave(at(e.x, e.y), '#ffe08a', 1.5, 0.35); this.spark(at(e.x, e.y, 1), '#ffc86a', 6, 2, 0.15); break;
        case 'crit': this.spark(at(e.x, e.y, 0.7), '#ff7a9a', 8, 3, 0.15); break;
        case 'blast': this.wave(at(e.x, e.y), '#ff9a3c', 2.5, 0.45); this.spark(at(e.x, e.y), '#ff9a3c', 22, 4, 0.26, 4); this.shake = Math.max(this.shake, 0.18); break;
        case 'heal': { const a = L.get(e.id), b = L.get(e.to); if (a && b && a.p && b.p) { this.beams.push({ a: a.p.clone().setY(a.p.y + 0.8), b: b.p.clone().setY(b.p.y + 0.6), t: 0.2, dur: 0.2, w: 0.45 }); this.spark({ x: b.p.x, y: b.p.y + 0.5, z: b.p.z }, '#b8f5a0', 4, 0.8, 0.13, 2.6); a.atk = 0.6; } break; }
        case 'mend': { const a = L.get(e.id), l = L.get(e.to); if (a) a.atk = 1; if (l && l.p) { const p = { x: l.p.x, y: l.p.y + 0.6, z: l.p.z }; if (this.beams.length < 24) this.beams.push({ a: at(e.x, e.y, 1.3), b: l.p.clone().setY(l.p.y + 0.6), t: 0.45, dur: 0.45, w: 1.2, c: new T.Color('#8fe4ff') }); this.spark(p, '#8fe4ff', 12, 2.2, 0.15, 3.4); this.wave({ x: p.x, y: 0.16, z: p.z }, '#8fe4ff', 0.9, 0.4); } break; }
        case 'jam': { const p = at(e.x, e.y, 0.9); this.spark(p, '#b58cff', 10, 2.6, 0.13, 3); this.wave(at(e.x, e.y, 0.16), '#b58cff', 0.9, 0.35); break; }
        case 'zap': { const l = L.get(e.id), c = W.corePos(e.team); if (l && l.p) { c.y = 3; this.beams.push({ a: c, b: l.p.clone().setY(l.p.y + 0.4), t: 0.22, dur: 0.22, w: 1.5 }); this.spark({ x: l.p.x, y: l.p.y + 0.4, z: l.p.z }, '#ffe2a0', 6, 2.4, 0.16); } break; }
        case 'bite': { const c = W.corePos(e.team); c.y = 1.4; this.spark(c, '#ff6a4a', 16, 3.6, 0.24, 4.5); this.wave(c, '#ff8a6a', 4.4, 0.6); if (e.team === 0) this.shake = Math.max(this.shake, 0.14); this.coreHit = this.coreHit || [0, 0]; this.coreHit[e.team] = 1; break; }
        case 'shift': { this.wave(at(e.x, e.y, 0.3), '#f1e7d2', 1.1, 0.3); const l = L.get(e.id), o = L.get(e.swap); if (l) l.pop = 0.4; if (o) o.pop = 0.4; break; }
        case 'path': case 'build': case 'up': { const p = at(e.x, e.y, 0.3); this.wave(p, e.e === 'up' ? '#ffc86a' : '#f1e7d2', 1.3, 0.4); this.spark(p, e.e === 'up' ? '#ffc86a' : '#c9bda0', e.e === 'up' ? 14 : 6, 2, 0.15, 3.4); const l = L.get(e.id); if (l) l.pop = 0; break; }
        case 'rise': this.wave(at(e.x, e.y), '#ff86a8', 1.5, 0.5); this.spark(at(e.x, e.y, 0.4), '#ff86a8', 12, 1.4, 0.15, 3.6); break;
        case 'dodge': { const l = L.get(e.id); if (l) l.jink = 1; this.wave(at(e.x, e.y), '#d9f7e6', 0.8, 0.25); break; }
        case 'skill': { const l = L.get(e.id), c = { kiln: '#ff9a3c', glass: '#dff59a', night: '#ffc067', due: '#ff86a8' }[e.people]; if (l) l.atk = 1;
          if (e.kind === 'leap') { this.wave(at(e.fx, e.fy), c, 1.6, 0.35); this.spark(at(e.fx, e.fy, 0.2), '#8f8679', 14, 3, 0.2, 4); }
          if (e.kind === 'dash') { const a = at(e.fx, e.fy, 0.9), b = at(e.x, e.y, 0.9); this.beams.push({ a, b, t: 0.55, dur: 0.55, w: 3.2, c: new T.Color(c) }, { a: a.clone().setY(0.45), b: b.clone().setY(0.45), t: 0.4, dur: 0.4, w: 1.4, c: new T.Color('#ffffff') }); this.wave(at(e.fx, e.fy), c, 1.3, 0.3); this.shake = Math.max(this.shake, 0.12); }
          if (e.kind === 'drop') { const p = at(e.fx, e.fy, 1.5); this.spark(p, '#fff0cf', 16, 3, 0.22, 6); this.spark(p, '#5c5656', 8, 1.4, 0.34, 3); }
          if (e.kind === 'raise') { const p = at(e.x, e.y); for (let i = 0; i < 3; i++) this.wave(p, c, e.rad * (1 - i * 0.25), 0.5 + i * 0.2); this.spark(at(e.x, e.y, 0.2), c, 40, 2.6, 0.2, 6); this.beams.push({ a: at(e.x, e.y, 7), b: p, t: 0.5, dur: 0.5, w: 4, c: new T.Color(c) }); this.shake = Math.max(this.shake, 0.14); }
          break; }
        case 'land': { const p = at(e.x, e.y), k = e.again ? 0.7 : 1; this.wave(p, '#fff0cf', e.rad * 0.7, 0.25); this.wave(p, '#ff9a3c', e.rad, 0.45); this.wave(p, '#8f8679', e.rad + 1, 0.7); this.spark(at(e.x, e.y, 0.2), '#ff9a3c', 34 * k, 5.4, 0.26, 5); this.spark(at(e.x, e.y, 0.2), '#6b625a', 26 * k, 4, 0.34, 4); this.shake = Math.max(this.shake, 0.42 * k); break; }
        case 'grown': { const p = at(e.x, e.y, 0.3); for (let i = 0; i < 3; i++) this.wave(p, '#ffd98a', 1.2 + i * 0.5, 0.4 + i * 0.2); this.spark(p, '#ffd98a', 34, 2.4, 0.2, 6); const l = L.get(e.id); if (l) l.pop = 0; break; }
        case 'boom': { if (e.champ) { const p = at(e.x, e.y); this.beams.push({ a: at(e.x, e.y, 6), b: p, t: 0.2, dur: 0.2, w: 5, c: new T.Color('#fff0cf') }); this.wave(p, '#ffffff', e.rad * 0.8, 0.25); this.wave(p, '#ff7a2c', e.rad + 0.8, 0.65); this.spark(p, '#ffc04a', 40, 6, 0.3, 6); this.spark(p, '#4a4444', 16, 2.6, 0.5, 5); this.shake = Math.max(this.shake, 0.38); } const p = at(e.x, e.y); this.wave(p, '#ff9a3c', e.rad, 0.4); this.wave(p, '#fff0cf', e.rad * 0.6, 0.25); this.spark(p, '#ff9a3c', 14, 3.8, 0.28, 4.4); this.spark(p, '#5c5656', 5, 2.2, 0.3, 3); this.shake = Math.max(this.shake, 0.1); break; }
        case 'sky': { const p = at(e.x, e.y, 0.2), c = new T.Color('#e9d8ff'), k = at(e.x + 0.5, e.y - 0.3, 4.6); this.beams.push({ a: at(e.x - 0.4, e.y, 11), b: k, t: 0.3, dur: 0.3, w: 3.2, c }, { a: k, b: p, t: 0.34, dur: 0.34, w: 3.8, c }); this.wave(p, '#dcc0ff', 1.8, 0.4); this.spark(p, '#dcc0ff', 20, 4.6, 0.18, 4); this.shake = Math.max(this.shake, 0.12); break; }
        case 'arc': { const a = at(e.x, e.y, 0.8), b = at(e.tx, e.ty, 0.8), m = a.clone().add(b).multiplyScalar(0.5), c = new T.Color('#dcc0ff'); m.x += (Math.random() - 0.5) * 0.9; m.z += (Math.random() - 0.5) * 0.9; m.y += 0.4; if (this.beams.length < 23) this.beams.push({ a, b: m, t: 0.24, dur: 0.24, w: 1.5, c }, { a: m, b, t: 0.24, dur: 0.24, w: 1.5, c }); this.spark(b, '#dcc0ff', 4, 2.4, 0.12); break; }
        case 'leap': { const l = L.get(e.id); if (l) l.hop = { from: e.y, x: e.x, t: 0, dur: e.time, high: 3.4 }; this.wave(at(e.tx, e.ty), '#ffc86a', 1.7, 0.6); this.spark(at(e.tx, e.ty, 0.2), '#8f8679', 8, 2.6, 0.18, 3.4); break; }
        case 'breach': { const p = at(e.x, e.y, 0.4); this.wave(p, '#ff5a48', 1.2, 0.4); this.spark(p, '#8f8679', 9, 2.8, 0.2, 3.6); break; }
        case 'sink': { const p = at(e.x, e.y); for (let i = 0; i < 4; i++) this.wave(p, '#8fd6ff', e.rad * (1 - i * 0.2), 0.3 + i * 0.12); this.shake = Math.max(this.shake, 0.3); break; }
        case 'freeze': { const p = at(e.x, e.y, 0.2); this.wave(p, '#8fd6ff', e.rad, 0.5); this.wave(p, '#ffffff', e.rad * 0.7, 0.35); this.spark(p, '#bfe9ff', 34, 4.4, 0.22, 4); break; }
        case 'hook': { const l = L.get(e.id); if (l) l.atk = 1; const a = at(e.x, e.y, 0.9), b = at(e.tx, e.ty, 0.7), c = new T.Color('#dfe8ee'); this.beams.push({ a, b, t: 0.45, dur: 0.45, w: 1.3, c }); this.wave(b, '#dfe8ee', 0.9, 0.3); this.spark(b, '#ffc067', 8, 2.6, 0.16, 3); break; }
        case 'wear': { const p = at(e.x, e.y, 0.4), c = e.fuse ? '#fff3cf' : '#ffc86a'; this.wave(p, c, e.fuse ? 2.2 : 1.3, 0.5); this.spark(p, c, e.fuse ? 40 : 14, e.fuse ? 3.4 : 2, 0.2, 5); const l = L.get(e.id); if (l) l.pop = 0.2; if (e.fuse) this.shake = Math.max(this.shake, 0.16); break; }
        case 'phoenix': { const p = at(e.x, e.y, 0.4); this.spark(p, '#ff9a3c', 30, 2.4, 0.26, 7); this.spark(p, '#ffe0a0', 14, 1.2, 0.2, 8); this.wave(p, '#ff9a3c', 1.8, 0.6); const l = L.get(e.id); if (l) l.pop = 0; break; }
        case 'over-on': { for (const [r, d] of [[4, 0.5], [7, 0.8], [10, 1.1]]) this.wave(at(0, C.GRID_Y + 4), '#ffc067', r, d); this.shake = Math.max(this.shake, 0.4); break; }
        case 'gold': { const p = at(e.x, e.y, 0.6); this.spark(p, '#ffd27a', 34, 4, 0.2, 5.5); this.wave(p, '#ffc867', 2.2, 0.5); break; }
        case 'vault': { const l = L.get(e.id); if (l) l.hop = { from: e.y, t: 0, dur: e.time }; this.spark(at(e.x, e.y, 0.2), '#8f8679', 6, 2, 0.15, 3); break; }
        case 'pry': this.spark(at(e.x, e.y, 0.7), '#ffc067', 14, 3.4, 0.2, 4); this.wave(at(e.x, e.y), '#ffc067', 1.3, 0.35); break;
        case 'broke': this.spark(at(e.x, e.y, 1.6), '#ffe08a', 26, 3.4, 0.24, 4); this.wave(at(e.x, e.y), '#ffe08a', 2.6, 0.5); break;
        case 'move': {
          const m = S_.FOES[e.type].move, l = L.get(e.id); if (l) l.atk = 0.5;
          if (m.kind === 'line') for (let i = 1; i < 6; i++) { const p = at(e.x + e.wx * m.len * i / 5, e.y + e.wy * m.len * i / 5); this.wave(p, '#ff8a5a', 1.5, 0.3 + i * 0.05); this.spark(p, '#8f8679', 7, 3, 0.18, 4); }
          else { this.wave(at(e.x, e.y), m.kind === 'alarm' ? '#ffc86a' : '#ff8a5a', m.rad + 0.4, 0.6); this.wave(at(e.x, e.y), '#ffffff', m.rad * 0.8, 0.8); this.spark(at(e.x, e.y, 0.2), '#8f8679', 26, 5, 0.2, 4); }
          this.shake = Math.max(this.shake, 0.26); break;
        }
        case 'flare': {
          const p = at(e.x, e.y, 0.2), r = S_.CFG.FLARE.rad, c = new T.Color(e.perfect ? '#ffd27a' : '#fff0cf');
          this.beams.push({ a: at(e.x, e.y, 9), b: p, t: 0.38, dur: 0.38, w: e.perfect ? 6 : 3.4, c });this.wave(p, '#ffffff', r, 0.35); this.wave(p, '#ffc067', r + 0.5, e.perfect ? 0.9 : 0.6);
          this.spark(p, '#fff0cf', e.perfect ? 46 : 20, e.perfect ? 5.5 : 3.6, 0.2, 5); if (e.perfect) { this.wave(p, '#ffc067', 4.6, 0.9); this.spark(p, '#ffab45', 30, 3.4, 0.3, 6); } this.shake = Math.max(this.shake, e.perfect ? 0.42 : 0.12); break;
        }
        case 'react':
          if (e.kind === 'steam') { this.wave(at(e.x, e.y), '#ffffff', S_.REACT.steam.rad, 0.4); this.spark(at(e.x, e.y, 0.5), '#eef6f7', 10, 1.8, 0.32, 3.2); }
          else if (e.kind === 'fan') { if (this.beams.length < 24) this.beams.push({ a: at(e.x, e.y, 0.7), b: at(e.tx, e.ty, 0.7), t: 0.25, dur: 0.25, w: 1.6, c: new T.Color(ELEMENT.Fire) }); this.spark(at(e.tx, e.ty, 0.6), ELEMENT.Fire, 6, 1.6, 0.16, 3); }
          else { this.wave(at(e.x, e.y), ELEMENT.Thunder, 2.4, 0.3); this.spark(at(e.x, e.y, 0.6), ELEMENT.Thunder, 14, 4.2, 0.13, 3); }
          break;
        case 'sell': this.spark(at(e.x, e.y), '#ffc86a', 10, 1.8, 0.15, 3); break;
      }
    }

    // What it wears shows on the fighter itself: flames, sparks, frost, a shadow's haze.
    wears(u, l, dt) {
      if (u.off) { if (Math.random() < dt * 8) this.spark({ x: l.p.x, y: l.p.y + 0.9 * l.s, z: l.p.z }, '#b58cff', 1, 1.4, 0.13, 2); return; } // its items are switched off
      const g = u.gear, near = (c, n, sp, s, up) => { const a = Math.random() * 6.283; this.spark({ x: l.p.x + Math.cos(a) * 0.3 * l.s, y: l.p.y + (0.3 + Math.random() * 0.7) * l.s, z: l.p.z + Math.sin(a) * 0.3 * l.s }, c, n, sp, s, up); }, now = r => Math.random() < dt * r;
      if (g.ember && now(7)) near(Math.random() < 0.6 ? '#ff7a2c' : '#ffc04a', 1, 0.4, 0.2, 2.4);
      if (g.coil && now(5)) near('#dcc0ff', 2, 1.8, 0.1, 1.5);
      if (g.frost && now(5)) near('#bfe9ff', 1, 0.5, 0.15, 0.6);
      if (g.fang && now(3)) near('#ff5a48', 1, 0.5, 0.13, 1.4);
      if (g.wick && now(3)) near('#ffd27a', 1, 0.3, 0.16, 2.8);
      if (g.frost && this.t - (l.cold || 0) > 1.6) { l.cold = this.t; this.wave({ x: l.p.x, y: 0.16, z: l.p.z }, '#8fd6ff', S_.ITEMS.frost.rad, 1.4); }
    }

    /* ---- one frame ---- */
    draw(S, dt, alpha, ui) {
      this.t += dt; const t = this.t, look = this.look, v = new T.Vector3(), m4 = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), sc = new T.Vector3();
      if (this.wetTurn !== this.world.water.turn) { this.wetTurn = this.world.water.turn; this.wet.clear(); }
      const battle = S.phase === 'battle'; this.world.show = !!(ui && (ui.title || ui.reel)); this.world.tick(t, ui && ui.reel || battle && S.queue.length ? 1 : 0);
      for (const k in this.kinds) this.kinds[k].n = 0;
      let sh = 0, hp = 0, pad = 0, arrows = 0, shields = 0, marks = 0, tough = 0, lit = 0, herds = 0; const seen = new Set(), laneElements = [S_.waveElement(S, 0), S_.waveElement(S, 1), S_.waveElement(S, 2), S_.waveElement(S, 3)];
      const add = (name, p, yaw, s, anim, tint, lv, clock) => {
        const K = this.kind(name); if (K.n >= CAP) return; const i = K.n++; if (K.live && name.includes('_')) s *= TALL;
        q.setFromAxisAngle(up, yaw); m4.compose(p, q, sc.set(s, s, s)); m4.toArray(K.a.instanceMatrix.array, i * 16); K.anim.array.set(anim, i * 4); K.tint.array.set([tint.r, tint.g, tint.b, K.live ? clock || 0 : lv], i * 4); if (K.live) K.anim.array[i * 4 + 3] = lv * 2 + Math.min(0.999, anim[3]);
      };
      const shade = (x, z, r) => { if (sh < 420) { m4.makeScale(r, 1, r).setPosition(x, 0.115, z); this.shadow.setMatrixAt(sh++, m4); } };
      // The other pair of islands is out of sight unless the camera looks that way.
      const reel = ui && ui.reel; // a boss's scene: its own cast and camera, and none of the match's rings, bars or machines
      const side = !reel && /rival|core2/.test(this.spot) ? 1 : 0, all = !ui || ui.title && !reel || Math.abs(this.pan.z) > 6 || this.pan.zoom > 1.25 || Math.abs(this.goal.yaw - this.at.yaw) > 0.05 || Math.abs(this.goal.z - this.at.z) > 3;
      for (const u of S.units) {
        if (u.dead || !all && u.lane >> 1 !== side) continue; seen.add(u.id); if (reel && !u.f) continue;
        const team = u.lane >> 1; let l = look.get(u.id);
        if (!l) look.set(u.id, l = { ph: u.id * 1.7, atk: 0, flash: 0, walk: 0, yaw: null, pop: u.f ? 0 : 0.55, p: new T.Vector3(), wade: 0, foot: 0, r: S_.defOf(u).r, fluid: u.f ? u.people : OILY.has(u.type) || u.from < 0 || u.from == null ? 'oil' : 'blood' });
        const still = u.stun > 0 ? 0 : 1, d = S_.defOf(u), name = u.f && u.risen ? u.risen : u.f ? u.people + '_' + (u.helper && !u.shade ? 'blade' : u.type) + (!u.helper && (u.path === 1 || u.path === 2) ? '_path' + u.path : '') : u.type, k = Math.max(0, Math.min(1, alpha));
        let fx = u.fx || 0, fy = u.fy == null ? (u.f ? -1 : 1) : u.fy, moving = u.moving && battle;
        if (u.run > 0) { W.bridge(u.lane, u.run, u.rx || 0, v); W.bridge(u.lane, Math.min(1, u.run + 0.03), u.rx || 0, l.p2 || (l.p2 = new T.Vector3())); fx = l.p2.x - v.x; fy = l.p2.z - v.z; if (team) { fx = -fx; fy = -fy; } moving = true; }
        else W.toWorld(u.lane, u.px + (u.x - u.px) * k, u.py + (u.y - u.py) * k, v);
        const held = ui && ui.carry && ui.carry.id === u.id; if (held && ui.carry.x != null) { W.toWorld(0, ui.carry.x, ui.carry.y, v); v.y += 0.7; }
        let yaw = Math.atan2(fx, fy) + (team ? Math.PI : 0); if (l.yaw == null) l.yaw = yaw; let dy = (yaw - l.yaw) % 6.283; if (dy > 3.1416) dy -= 6.283; if (dy < -3.1416) dy += 6.283; l.yaw += dy * Math.min(1, dt * 11);
        l.walk += ((moving ? 1 : 0) - l.walk) * Math.min(1, dt * 10); const bot = B.has(name) || FG.has(name); if (!bot) l.ph += dt * (moving ? 5 + d.speed * 3.4 : 2.6); else { const go = l.at ? Math.hypot(v.x - l.at.x, v.z - l.at.z) : 0; if (go < 1) l.ph += go * (l.paceAt === (u.lvl || 0) ? l.pace : (l.paceAt = u.lvl || 0, l.pace = (B.has(name) ? B.paceOf(name) : FG.pace(name)) / (u.f ? SIZE[u.lvl - 1] * TALL / (u.helper ? 1 / 0.65 : 1) : B.has(name) ? 1 : 1.14))); (l.at || (l.at = new T.Vector3())).copy(v); if (still) l.clock = (l.clock == null ? u.id * 0.73 : l.clock) + dt; } // robots walk by the ground they cover, so no foot slides
        l.atk = Math.max(0, l.atk - dt * (d.boss ? 2.6 : 5)); l.flash = Math.max(0, l.flash - dt * 7); l.pop = Math.min(1, l.pop + dt * 4);
        if (l.hop) { l.hop.t += dt / l.hop.dur; if (l.hop.t >= 1 || !battle) l.hop = null; else { const h = l.hop, x = h.x == null ? u.x : h.x + (u.x - h.x) * h.t; W.toWorld(u.lane, x, h.from + (u.y - h.from) * h.t, v); v.y += Math.sin(h.t * Math.PI) * (h.high || 1.7); } }
        const hero = u.type === 'champ', act = battle && u.act; // a champion in the middle of its skill
        if (act && act.k === 'leap') { v.y += Math.sin(Math.PI * Math.max(0, act.left / act.time)) * 3.4; l.atk = Math.max(l.atk, 0.5); }
        if (act && act.k === 'dash') { l.atk = Math.max(l.atk, 0.55); if (dt) for (let i = 0; i < 3; i++) this.spark({ x: v.x + (Math.random() - 0.5) * 0.5, y: 0.3 + Math.random() * 1.2, z: v.z + (Math.random() - 0.5) * 0.5 }, Math.random() < 0.5 ? '#dff59a' : '#ffffff', 1, 0.5, 0.2, 0.6); }
        if (u.risen && dt && Math.random() < dt * 9) this.spark({ x: v.x + (Math.random() - 0.5) * 0.7, y: 0.3 + Math.random() * 0.8, z: v.z + (Math.random() - 0.5) * 0.7 }, '#ff86a8', 1, 0.5, 0.2, 3.4);
        if (u.brace > 0 && battle && dt && Math.random() < dt * 14) this.spark({ x: v.x + (Math.random() - 0.5), y: 0.2, z: v.z + (Math.random() - 0.5) }, '#ff9a3c', 1, 0.6, 0.18, 4);
        if (l.jink > 0) { l.jink = Math.max(0, l.jink - dt * 5); v.x += Math.sin(l.jink * Math.PI) * 0.3 * (u.id % 2 ? 1 : -1); }
        if (u.open > 0 && battle && marks < 16) { const r = u.r + 0.75; this.mA.array.set([v.x, 0.16, v.z, 0], marks * 4); this.mB.array.set([r, r, u.open / S_.CFG.FLARE.stagger, 1], marks++ * 4); }
        if (u.wind > 0 && battle) { // a boss with its mark on the ground, its arm already up
          const m = d.move, strip = m.kind === 'line', full = 1 - u.wind / m.wind, now = u.wind <= S_.CFG.FLARE.perfect + this.lead ? 1 : 0; l.atk = Math.max(l.atk, 0.5);
          if (marks < 16) {
            if (strip) { const p = W.toWorld(u.lane, u.x + u.wx * m.len / 2, u.y + u.wy * m.len / 2), dir = team ? -1 : 1; this.mA.array.set([p.x, 0.16, p.z, Math.atan2(u.wx * dir, u.wy * dir) + Math.PI], marks * 4); this.mB.array.set([m.wide + 0.3, m.len / 2, full, now], marks++ * 4); }
            else { this.mA.array.set([v.x, 0.16, v.z, 0], marks * 4); this.mB.array.set([m.rad + 0.3, m.rad + 0.3, full, now], marks++ * 4); }
          }
        }
        const lift = FLY[u.type] || 0, foot = Math.floor(l.ph / Math.PI); l.wade = lift || u.run > 0 ? 0 : this.world.water.depth(u.lane, u.x, u.y);
        if (foot !== l.foot) { l.foot = foot; if (moving && l.wade > 0.3 && dt) this.wet.splash(v, d.r * (d.boss ? 1.7 : 1.2)); }
        const pop = l.pop < 1 ? 1 + Math.sin(l.pop * Math.PI) * 0.22 - (1 - l.pop) * 0.5 : 1;
        l.s = (u.risen ? 1.05 : u.f ? SIZE[u.lvl - 1] * (hero ? 1.24 : 1) : 1.14) * pop * (u.risen ? S_.FOES[u.risen]?.boss ? 0.5 : 0.92 : u.helper && !u.shade ? 0.65 : 1) * (u.f ? u.big || 1 : u.size || 1); if (u.risen) l.flash = Math.max(l.flash, 0.34 + Math.sin(t * 5 + u.id) * 0.12); l.lv = u.f && !u.risen ? u.lvl : B.has(name) ? l.clock || 0 : 3; l.tint = u.risen ? RISEN : u.f ? TRIM[u.lvl - 1] : u.from >= 0 ? TEAM[u.from >> 1] : TRIM[0]; if (u.gold) l.flash = Math.max(l.flash, 0.3 + Math.sin(t * 6 + u.id) * 0.2); if (u.shade) l.flash = Math.max(l.flash, 0.42); if (u.f && battle && S.players[u.lane].over > 0) { l.flash = Math.max(l.flash, 0.35 + Math.sin(t * 14 + u.id) * 0.2); if (dt && Math.random() < dt * 7) this.spark({ x: l.p.x, y: l.p.y + 0.4, z: l.p.z }, '#ffd27a', 2, 0.9, 0.2, 4); }
        if (u.f && u.gear && dt && !u.helper) this.wears(u, l, dt);
        if (!u.f && d.jam && battle && this.t - (l.cold || 0) > 1.1) { l.cold = this.t; this.wave({ x: v.x, y: 0.16, z: v.z }, '#b58cff', d.jam.rad, 0.95); }
        l.p.set(v.x, v.y + 0.08 - 0.075 * l.wade + lift + (lift ? Math.sin(bot ? l.clock * 1.6 : l.ph * 0.6) * 0.08 : bot ? 0 : Math.abs(Math.sin(l.ph)) * 0.07 * l.walk), v.z);
        l.name = name; add(name, l.p, l.yaw + (u.stun > 0 ? Math.sin(t * 40) * 0.08 : 0), l.s, [still ? l.ph : l.ph0 || l.ph, l.walk, Math.sin(l.atk * Math.PI), Math.min(1, l.flash)], l.tint, l.lv, l.clock);
        if (u.shield > 0 && shields < 420) { const r = Math.max(d.r * 1.5, 0.55) * l.s; m4.makeScale(r, l.s, r).setPosition(v.x, l.p.y + l.s * 0.65, v.z); this.shields.setMatrixAt(shields++, m4); }
        if (!u.f && u.from < 0 && battle && tough < 240) { // what makes this robot hard to hurt right now
          const shell = d.shell && !u.used && S.wave >= d.shell.from, herd = d.huddle && S.wave >= d.huddle.from && S_.huddled(S, u, d.huddle);
          if (shell) { const r = d.r * 1.6 * l.s; m4.makeScale(r, r * 1.25, r).setPosition(v.x, v.y + 0.12, v.z); this.guards.setMatrixAt(tough, m4); this.guards.setColorAt(tough++, SHELL); }
          if (herd && herds < 240) { m4.makeScale(0.78, 1, 0.78).setPosition(v.x, 0.13 + herds * 0.0002, v.z); this.herds.setMatrixAt(herds++, m4); }
        }
        if (u.lit > 0 && battle && lit < 90) { m4.makeScale(1, 1, 1).setPosition(v.x, v.y + 0.12, v.z); this.cones.setMatrixAt(lit++, m4); }
        const waveElement = laneElements[u.lane];
        if (u.f && waveElement && arrows < 420) {
          const matchup = S_.matchup(u.element, waveElement);
          if (matchup !== 1) this.arrowA.array.set([v.x, l.p.y + (u.path ? 2.3 : 1.85) * l.s, v.z, matchup > 1 ? 1 : -1], arrows++ * 4);
        }
        if (battle && dt && !(u.run > 0)) { // what is on it: fire, water, or oil worth chasing
          if (u.burns && u.burns.length && Math.random() < dt * 9) this.spark({ x: l.p.x, y: l.p.y + 0.35 * l.s, z: l.p.z }, Math.random() < 0.5 ? '#ff7a2c' : '#ffc04a', 2, 0.7, 0.2, 2.6);
          if (u.ice > 0) { l.flash = Math.max(l.flash, 0.5); if (Math.random() < dt * 8) this.spark({ x: l.p.x, y: l.p.y + 0.6 * l.s, z: l.p.z }, '#bfe9ff', 1, 0.4, 0.2, 1); }
          if (u.chill > 0 && Math.random() < dt * 3) this.spark({ x: l.p.x, y: l.p.y + 0.8 * l.s, z: l.p.z }, '#72b8e0', 1, 0.5, 0.12, 1);
          if (u.gold && Math.random() < dt * 8) this.spark({ x: l.p.x, y: l.p.y + 0.6, z: l.p.z }, '#ffd27a', 1, 1, 0.16, 3);
        }
        shade(v.x, v.z, d.r * (lift > 0.3 ? 0.8 : 1.12) * l.s);
        if (pad < 420) { const q_ = d.r * 1.3 * l.s / (u.big && !u.f ? 1.6 : 1); m4.makeScale(q_, 1, q_).setPosition(v.x, v.y + 0.125, v.z); this.pads.setMatrixAt(pad, m4); this.pads.setColorAt(pad++, u.f ? u.stun > 0 ? STUN : u.risen ? GRAVE : hero && !team ? HERO : TEAM[team] : u.from >= 0 || u.gold ? HIRE : S.players[u.lane].dare ? DARED : FOE); }
        if ((u.hp < u.max - 0.5 || d.boss) && battle && hp < 420) { this.hpA.array.set([v.x, l.p.y + (d.boss ? 3.7 : u.path ? 2.15 : lift > 0.3 ? 1.15 : u.f ? 1.68 : 1.5) * l.s, v.z, Math.max(0, u.hp / u.max)], hp * 4); this.hpB.array.set([d.boss ? 2.6 : 0.85, u.f ? 1 : 0], hp * 2); hp++; }
      }
      if (reel) {
        pad = hp = arrows = marks = tough = lit = herds = 0;
        for (const c of reel.cast) if (c.fall != null) { W.toWorld(0, c.x, c.y, v); v.y = 0.08 - 0.075 * this.world.water.depth(0, c.x, c.y); add(c.name + '!', v, c.yaw, 1.14, [c.ph, c.walk, c.atk, -c.off], FALL.setRGB(c.fall, c.pitch, c.lean), c.clock); if (c.fall < 0.1) shade(v.x, v.z, S_.FOES[c.name].r * 1.28); }
        else { W.toWorld(0, c.x, c.y, v); const s = 1.14, wade = this.world.water.depth(0, c.x, c.y); v.y = 0.08 - 0.075 * wade + Math.abs(c.tilt); add(c.name, v, c.yaw, s, [c.ph, c.walk, c.atk, 0], TRIM[(c.lv || 1) - 1], FG.has(c.name) ? c.lv || 1 : c.clock == null ? t : c.clock, c.clock == null ? t : c.clock); shade(v.x, v.z, (S_.FOES[c.name] || S_.RAIDERS[c.name] || { r: 0.4 }).r * 1.12 * s); }
      }
      for (const id of look.keys()) if (!seen.has(id)) look.delete(id);
      this.ghosts = this.ghosts.filter(g => { g.t += dt * 3.2; if (g.t >= 1) return false; const s = g.s * (1 - g.t * g.t); g.p.y += dt * 1.2; if (g.name) add(g.name, g.p, g.yaw + g.t * 4, s, [0, 0, 0, 1 - g.t], g.tint, g.lv); return true; });
      for (const p of S.players) if (all || p.team === side) for (let i = 0; i < p.mills; i++) { W.millSpot(p.id, i, v); v.y = 0.02; add('mill', v, p.team ? Math.PI : 0, 1.25, [t * 3 + i, 0, 0, 0], TEAM[p.team], 1); shade(v.x, v.z, 0.6); }
      if (ui && ui.ghost && ui.ghost.cell) { W.toWorld(0, S_.cellX(ui.ghost.cell.c), S_.cellY(ui.ghost.cell.r), v); v.y = 0.15 + Math.abs(Math.sin(t * 4)) * 0.1; add(S.players[0].people + '_' + ui.ghost.type, v, Math.PI, ui.ghost.type === 'champ' ? 1.25 : 1.02, [0, 0, 0, 0.35], TRIM[0], 1, t); }
      for (const k in this.kinds) { const K = this.kinds[k]; K.a.count = K.n; K.a.visible = K.n > 0; if (K.b) { K.b.count = K.n; K.b.visible = K.n > 0; } if (K.n) { K.a.instanceMatrix.needsUpdate = K.anim.needsUpdate = K.tint.needsUpdate = true; } }
      this.pads.count = pad; this.pads.instanceMatrix.needsUpdate = true; if (this.pads.instanceColor) this.pads.instanceColor.needsUpdate = true; this.shadow.count = sh; this.shadow.instanceMatrix.needsUpdate = true;
      this.shields.count = shields; this.shields.instanceMatrix.needsUpdate = shields > 0;
      this.herds.count = herds; this.herds.instanceMatrix.needsUpdate = herds > 0; this.guards.count = tough; this.guards.instanceMatrix.needsUpdate = tough > 0; if (this.guards.instanceColor) this.guards.instanceColor.needsUpdate = tough > 0; this.cones.count = lit; this.cones.instanceMatrix.needsUpdate = lit > 0;
      // Where a champion's powder will land, and where you are aiming yours.
      const ring = (lane, x, y, r, full) => { if (marks < 16) { W.toWorld(lane, x, y, v); this.mA.array.set([v.x, 0.17, v.z, 0], marks * 4); this.mB.array.set([r + 0.2, r + 0.2, full, 1], marks++ * 4); } };
      if (battle && !reel) for (const f of S.falls || []) if (all || f.lane >> 1 === side) { const c = S.units.find(u => u.id === f.src), m = c && S_.skillOf(c); if (m && f.left <= m.delay) ring(f.lane, f.x, f.y, m.rad, 1 - f.left / m.delay); }
      this.caught = 0;
      if (ui && ui.aim && battle && !reel) {
        const c = S_.championOf(S, 0), m = c && S_.skillOf(c), a = ui.aim;
        if (c && m.kind === 'dash') { const [x, y] = a.none ? [c.x, c.y - 0.01] : S_.dashTo(c, m, a.x, a.y), dx = x - c.x, dy = y - c.y, far = Math.sqrt(dx * dx + dy * dy); if (far > 0.3 && marks < 16) { W.toWorld(0, c.x + dx / 2, c.y + dy / 2, v); this.mA.array.set([v.x, 0.17, v.z, Math.atan2(dx, dy) + Math.PI], marks * 4); this.mB.array.set([m.wide + 0.35, far / 2, 0.02, 1], marks++ * 4); } else ring(0, c.x, c.y, 0.8, 0.9); }
        else if (c && !a.none) ring(0, Math.max(-C.HALF_W, Math.min(C.HALF_W, a.x)), Math.max(0.6, Math.min(C.END_Y - 0.5, a.y)), m.rad, 0.02);
        if (c && !a.none) for (const u of S.units) { if (u.f || u.dead || u.lane || u.run > 0) continue; const l = look.get(u.id); let near; if (m.kind === 'dash') { const [x, y] = S_.dashTo(c, m, a.x, a.y), dx = x - c.x, dy = y - c.y, len = dx * dx + dy * dy || 1, k = Math.max(0, Math.min(1, ((u.x - c.x) * dx + (u.y - c.y) * dy) / len)); near = Math.hypot(u.x - c.x - dx * k, u.y - c.y - dy * k) <= m.wide + u.r; } else near = m.kind !== 'raise' && Math.hypot(u.x - a.x, u.y - a.y) <= m.rad + u.r; if (near && l) { l.flash = Math.max(l.flash, 0.55); this.caught++; } }
      }
      this.marks.geometry.instanceCount = marks; this.marks.visible = marks > 0; this.mA.needsUpdate = this.mB.needsUpdate = marks > 0;
      let patches = 0;
      for (const ground of S.ground) {
        if (ground.left <= 0 || !all && ground.lane >> 1 !== side || patches >= 420) continue;
        W.toWorld(ground.lane, ground.x, ground.y, v); m4.makeScale(ground.rad, 1, ground.rad).setPosition(v.x, v.y + 0.135, v.z); this.scorch.setMatrixAt(patches, m4);
        this.scorchColor.setRGB(1, 0.18 + 0.14 * Math.min(1, ground.left / 3), 0.06).multiplyScalar(0.6 + 0.4 * Math.min(1, ground.left)); this.scorch.setColorAt(patches++, this.scorchColor);
      }
      for (const g of S.ground) if (g.share && dt && Math.random() < dt * 6 && (all || g.lane >> 1 === side)) { const a = Math.random() * 6.283, r = g.rad * Math.sqrt(Math.random()); const p = W.toWorld(g.lane, g.x + Math.cos(a) * r, g.y + Math.sin(a) * r); p.y = 0.2; this.spark(p, Math.random() < 0.6 ? '#ff7a2c' : '#ffc04a', 2, 0.5, 0.24, 3.2); }
      // Where robots fell a moment ago, for whoever can call them back.
      if (battle && !reel) for (const g of S.graves || []) if ((all || g.lane >> 1 === side) && patches < 420) { const m = S_.CHAMPS.due.skill, old = (S.battleT - g.at) / m.ago; if (old > 1 || !S_.championOf(S, g.lane)) continue; W.toWorld(g.lane, g.x, g.y, v); const r = 0.42 + 0.05 * Math.sin(t * 5 + g.at * 9); m4.makeScale(r, 1, r).setPosition(v.x, v.y + 0.138, v.z); this.scorch.setMatrixAt(patches, m4); this.scorchColor.setRGB(1.25, 0.22, 0.55).multiplyScalar(0.85 * (1 - old * old)); this.scorch.setColorAt(patches++, this.scorchColor); }
      // Before a break-in, the places where they will climb over the side blink red.
      if (!battle && !reel && S_.twistOf(S) === 'breach') for (const lane of [0, 1, 2, 3]) if (all || lane >> 1 === side) for (const x of [-1, 1]) for (let i = 0; i < 3 && patches < 420; i++) { W.toWorld(lane, x * (C.HALF_W + 0.1), C.GRID_Y + C.CELL * (2.2 + i * 1.2), v); m4.makeScale(0.62, 1, 0.62).setPosition(v.x, v.y + 0.14, v.z); this.scorch.setMatrixAt(patches, m4); this.scorchColor.setRGB(1.6, 0.1, 0.06).multiplyScalar(0.45 + 0.55 * Math.abs(Math.sin(t * 2.6 + i))); this.scorch.setColorAt(patches++, this.scorchColor); }
      this.scorch.count = patches; this.scorch.instanceMatrix.needsUpdate = patches > 0; if (this.scorch.instanceColor) this.scorch.instanceColor.needsUpdate = patches > 0;
      this.hp.geometry.instanceCount = hp; this.hp.visible = hp > 0; this.hpA.needsUpdate = this.hpB.needsUpdate = true;
      this.arrows.geometry.instanceCount = arrows; this.arrows.visible = arrows > 0; this.arrowA.needsUpdate = arrows > 0;

      // Free tiles while a fighter is chosen; ring on the picked one
      let n = 0; if (ui && ui.free) for (const c of ui.free) { W.toWorld(0, S_.cellX(c.c), S_.cellY(c.r), v); m4.makeScale(1, 1, 1).setPosition(v.x, 0.13, v.z); this.tiles.setMatrixAt(n++, m4); }
      if (ui && ui.pair) for (const c of ui.pair) { W.toWorld(0, S_.cellX(c.c), S_.cellY(c.r), v); m4.makeScale(1, 1, 1).setPosition(v.x, 0.13, v.z); this.tiles.setMatrixAt(n++, m4); if (dt && Math.random() < dt * 16) this.spark({ x: v.x + (Math.random() - 0.5), y: 0.2, z: v.z + (Math.random() - 0.5) }, '#fff3cf', 1, 0.5, 0.2, 4.5); }
      this.tiles.count = n; this.tiles.instanceMatrix.needsUpdate = true; this.tiles.material.opacity = 0.34 + Math.sin(t * 4) * 0.12;
      const to = ui && ui.carry && ui.carry.cell; // where the fighter in your hand would land
      const pk = ui && ui.picked && S.units.find(u => u.id === ui.picked); this.pick.visible = !!pk; this.reach.visible = !!pk;
      if (pk) { const l = look.get(pk.id); if (l) { this.pick.position.set(l.p.x, 0.14, l.p.z); this.pick.scale.setScalar(1 + Math.sin(t * 5) * 0.05); const rr = S_.reach(pk) + pk.r; this.reach.position.set(l.p.x, 0.15, l.p.z); this.reach.scale.setScalar(rr); if (to) { W.toWorld(0, S_.cellX(to.c), S_.cellY(to.r), v); this.pick.position.set(v.x, 0.14, v.z); this.reach.position.set(v.x, 0.15, v.z); } } }
      else if (ui && ui.ghost && ui.ghost.cell) { const d = S_.jobOf({ type: ui.ghost.type, people: S.players[0].people }); W.toWorld(0, S_.cellX(ui.ghost.cell.c), S_.cellY(ui.ghost.cell.r), v); this.reach.visible = true; this.reach.position.set(v.x, 0.15, v.z); this.reach.scale.setScalar(S_.reach({ type: ui.ghost.type, people: S.players[0].people }) + d.r); }
      const an = pk ? { type: pk.type, c: to ? to.c : pk.c, r: to ? to.r : pk.r0 } : ui && ui.ghost && ui.ghost.cell ? { type: ui.ghost.type, c: ui.ghost.cell.c, r: ui.ghost.cell.r } : null; const job = an && S_.jobOf({ type: an.type, people: S.players[0].people }); this.aggro.visible = !!an && !job.shot;
      if (this.aggro.visible) { W.toWorld(0, S_.cellX(an.c), S_.cellY(an.r), v); this.aggro.position.set(v.x, 0.145, v.z); this.aggro.scale.setScalar(S_.aggroOf(job, true)); }

      const sets = { gun: [this.corks, 0], glow: [this.orbs, 0], ring: [this.notes, 0], spool: [this.spools, 0], crate: [this.crates, 0] };
      for (const s of reel ? [] : S.shots) { const o = sets[s.kind]; if (!o || o[1] >= 60) continue; W.toWorld(s.lane, s.px + (s.x - s.px) * alpha, s.py + (s.y - s.py) * alpha, v); q.setFromAxisAngle(up, Math.atan2(s.tx - s.x, s.ty - s.y) + (s.lane > 1 ? Math.PI : 0)); v.y = 0.85; if (s.rad) { const gone = Math.sqrt((s.x - s.fx) ** 2 + (s.y - s.fy) ** 2), all = gone + Math.sqrt((s.tx - s.x) ** 2 + (s.ty - s.y) ** 2) || 1; v.y = 1.1 + 4 * all * 0.32 * (gone / all) * (1 - gone / all); } m4.compose(v, q, sc.setScalar(1 + (s.lvl - 1) * 0.25 + (s.rad ? 0.5 : 0))); o[0].setMatrixAt(o[1]++, m4); }
      if (!reel) for (const f of S.falls || []) { const o = sets.crate, k = f.left / 0.9; if (k > 1 || o[1] >= 60 || !all && f.lane >> 1 !== side) continue; W.toWorld(f.lane, f.x, f.y, v); v.y = 0.3 + 13 * k; q.setFromAxisAngle(up, t * 7); m4.compose(v, q, sc.set(1.5, 2.1, 1.5)); o[0].setMatrixAt(o[1]++, m4); }
      for (const k in sets) { sets[k][0].count = sets[k][1]; sets[k][0].instanceMatrix.needsUpdate = true; }
      let bn = 0; this.beams = this.beams.filter(b => { b.t -= dt; if (b.t <= 0 || bn >= 24) return false; const dir = v.copy(b.b).sub(b.a), len = dir.length(); q.setFromUnitVectors(up, dir.normalize()); const w = b.w * b.t / b.dur; m4.compose(b.a.clone().add(b.b).multiplyScalar(0.5), q, sc.set(w, len, w)); this.beam.setMatrixAt(bn, m4); this.beam.setColorAt(bn++, b.c || BEAM); return true; }); this.beam.count = bn; this.beam.instanceMatrix.needsUpdate = true; if (this.beam.instanceColor) this.beam.instanceColor.needsUpdate = bn > 0;
      let rn = 0; this.waves = this.waves.filter(w => { w.t += dt / w.dur; if (w.t >= 1) return false; this.rA.array.set([w.x, w.y, w.z, w.rad], rn * 4); this.rB.array.set([w.c.r, w.c.g, w.c.b, 0.2 + w.t * 0.8], rn * 4); rn++; return true; }); this.ring.geometry.instanceCount = rn; this.ring.visible = rn > 0; this.rA.needsUpdate = this.rB.needsUpdate = true;
      for (let i = 0; i < this.sparkN; i++) { const s = this.sp[i]; if (s.l > 0) { s.l -= dt; s.vy -= 9 * dt; s.x += s.vx * dt; s.y = Math.max(0.1, s.y + s.vy * dt); s.z += s.vz * dt; } this.sP.setXYZ(i, s.x || 0, s.l > 0 ? s.y : -999, s.z || 0); this.sC.setXYZW(i, s.r || 0, s.g || 0, s.b || 0, s.l > 0 ? s.s * Math.min(1, s.l * 4) : 0); } this.sP.needsUpdate = this.sC.needsUpdate = true;
      S.teams.forEach((T_, i) => { const f = T_.core / T_.max, o = this.world.orbs[i], h = this.coreHit ? (this.coreHit[i] = Math.max(0, this.coreHit[i] - dt * 3)) : 0, z = 0.28 + 0.72 * f; o.scale.setScalar(z * (1 + Math.sin(t * 9) * 0.03 + h * 0.15)); o.position.y = 1.5 + z * 1.35; o.material.uniforms.t.value = t; o.material.uniforms.hurt.value = h; });

      // Camera eases to its goal
      const g = this.goal, a = this.at, e = Math.min(1, dt * 5);
      if (ui && ui.title) { const s = Math.sin(t * 0.07) * 0.5 + 0.35; this.place(this.cam, { x: 0, z: 2, d: this.w > this.h ? 40 : 56, pitch: 0.4, yaw: s }); }
      else {
        if (Math.abs(g.yaw - a.yaw) > 0.01) { if (ui && ui.still) Object.assign(a, g); else { const y = g.yaw - a.yaw; a.yaw += y * e; } }
        a.x += (g.x - a.x) * e; a.z += (g.z - a.z) * e; a.d += (g.d - a.d) * e; a.pitch += (g.pitch - a.pitch) * e;
        this.place(this.cam, { x: a.x + this.pan.x, z: a.z + this.pan.z, d: a.d * this.pan.zoom, pitch: a.pitch, yaw: a.yaw });
        if (this.shake > 0 && !(ui && ui.still)) { this.shake = Math.max(0, this.shake - dt); this.cam.position.x += Math.sin(t * 71) * this.shake * 0.35; this.cam.position.y += Math.cos(t * 83) * this.shake * 0.35; }
      }
      const cx = reel ? W.toWorld(0, reel.look[0], reel.look[2]).x : a.x + this.pan.x, cz = reel ? W.toWorld(0, reel.look[0], reel.look[2]).z : a.z + this.pan.z, cd = reel ? 18 : a.d * this.pan.zoom, title = ui && ui.title && !reel;
      if (reel) this.film_(reel, t); else if (this.reeled) { this.reeled = false; this.resize(this.w, this.h, this.rect, this.dpr); Object.assign(a, this.goal); this.place(this.cam, { x: cx, z: cz, d: cd, pitch: a.pitch, yaw: a.yaw }); }
      this.world.sky.position.copy(this.cam.position); const du = this.dust.material.uniforms; du.t.value = t; du.k.value = this.sparks.material.uniforms.k.value; du.c.value.set(title ? 0 : cx, 0.2, title ? 2 : cz); this.cam.updateMatrixWorld();
      this.wet.draw(dt, t, title ? { x: 0, z: 0, wide: 46 } : { x: cx, z: cz, wide: Math.max(18, Math.min(52, cd * 0.95)) }, du.k.value, { calm: !battle, still: ui && ui.still, level: Math.min(4, this.level) });
      if (this.level > 0) {
        // Move in whole shadow-map steps, so edges do not crawl while the camera glides.
        const s = this.sun, lamp = !title && !reel && /core/.test(this.spot), ahead = lamp ? -9 * Math.cos(a.yaw) : 0, half = title || lamp ? 24 : Math.min(26, Math.max(11, cd * 0.56)), c = s.shadow.camera, stp = half * 2 / s.shadow.mapSize.x, X = v.set(1, 0, 0).cross(this.sunDir).normalize().clone(), Y = this.sunDir.clone().cross(X);
        const px = title ? 0 : cx, pz = title ? 2 : cz + ahead, u = Math.round((px * X.x + pz * X.z) / stp) * stp, w = Math.round((px * Y.x + pz * Y.z) / stp) * stp;
        s.target.position.copy(X).multiplyScalar(u).addScaledVector(Y, w).addScaledVector(this.sunDir, px * this.sunDir.x + pz * this.sunDir.z); s.position.copy(s.target.position).addScaledVector(this.sunDir, 45);
        if (c.right !== half) { c.left = c.bottom = -half; c.right = c.top = half; c.updateProjectionMatrix(); }
      }
      // A few sparks rise from the fires.
      if (dt && this.world.fires.length && Math.random() < dt * 7) { const f = this.world.fires[Math.random() * this.world.fires.length | 0]; this.spark({ x: f[0], y: f[1] + f[3] * 0.8, z: f[2] }, '#ff9a3c', 1, 0.5, 0.075, 5); }
      this.night(S, reel || ui && ui.title, dt);
      const U = root.Surface.uniforms(), F = this.film, L = this.level; U.time.value = ui && ui.still ? 0 : t; U.hot.value = F ? 1 : 0; this.world.clouds.visible = !F || L < 2; const first = !this.sun.shadow.map;
      if (F && L > 3 && !first) this.mirror.draw(this.scene, this.cam);
      if (L > 1) this.ao.draw(this.scene, this.cam, this.world.solids, L > 2 || !F);
      const far = title ? this.cam.position.distanceTo(v.set(0, 0, 2)) : reel ? this.cam.position.distanceTo(v.set(cx, reel.look[1], cz)) : cd; this.scene.fog.near = reel ? 14 : far * 0.85; root.Surface.lamps(reel && reel.light ? [...this.world.lamps, this.flare(reel)] : this.world.lamps, title ? { x: 0, z: 0 } : { x: cx, z: cz }, t); U.lampOn.value = L > (F ? 2 : 1) ? 1 : 0;
      this.r.shadowMap.needsUpdate = L > 0; this.r.setRenderTarget(F ? F.scene : null); this.r.render(this.scene, this.cam); if (!F) return;
      if (L > 1) this.fog.draw(this.cam, reel ? 0.6 : 1);
      // The whole roof you play on stays sharp; the street and the far roofs go soft. A boss's scene and the start page use a stronger lens. An upright phone shows little but the roof, so it saves the time during play.
      F.draw(L > 1 && this.fog.out, this.cam, L > 4 && (reel ? { at: far, keep: Math.max(3.4, far * 0.4), k: 1.5 } : title ? { at: far, keep: 17, k: 1.7 } : this.w > this.h && { at: far, keep: Math.max(13, far * 0.48), k: 1.9 })); U.hot.value = 0;
    }
    // A blackout: the picture goes dark, and a flare brings the light back for a while.
    night(S, off, dt) {
      const me = S.players[/rival1/.test(this.spot) ? 2 : /rival2/.test(this.spot) ? 3 : this.spot === 'ally' ? 1 : 0], dark = !off && S.phase === 'battle' && S_.twistOf(S) === 'dark', glow = me.glow > 0 ? Math.min(1, me.glow / 1.2) : 0;
      const want = dark ? 0.2 + 1.05 * glow : !off && me.over > 0 ? 1.35 : 1, now = this.dim == null ? 1 : this.dim; this.dim = off ? 1 : now + (want - now) * Math.min(1, dt * (glow ? 9 : 2.4));
      if (this.film) this.film.last.uniforms.exposure.value = 0.8 * this.dim; else { const f = this.dim > 0.98 && this.dim < 1.02 ? '' : `brightness(${(0.25 + 0.75 * this.dim).toFixed(2)})`; if (this.shown !== f) this.r.domElement.style.filter = this.shown = f; }
    }
    // The camera of a scene. fov is for the short side of the screen, so an upright phone sees as much of the boss as a wide one.
    film_(reel, t) {
      const cam = this.cam, wide = this.w / this.h, k = Math.tan(reel.fov * Math.PI / 360), p = W.toWorld(0, reel.eye[0], reel.eye[2]), q = W.toWorld(0, reel.look[0], reel.look[2]), z = reel.shake * 0.06; this.reeled = true;
      cam.clearViewOffset(); cam.aspect = wide; cam.fov = Math.min(80, Math.atan(wide < 1 ? k / Math.pow(wide, 0.93) : k * 1.2) * 360 / Math.PI); cam.updateProjectionMatrix();
      cam.position.set(p.x + Math.sin(t * 61) * z, reel.eye[1] + Math.sin(t * 47) * z, p.z); cam.up.set(0, 1, 0); cam.lookAt(q.x, reel.look[1] + Math.cos(t * 53) * z * 0.6, q.z); if (reel.roll) cam.rotateZ(reel.roll);
      this.sparks.material.uniforms.k.value = this.h * this.dpr / (2 * Math.tan(cam.fov * Math.PI / 360));
    }
    // Has a boss's broken self built and its shaders ready before its scene, so the scene starts without a hitch.
    prepare(names) { for (const name of names) this.kind(name + '!').a.visible = true; this.r.compile(this.scene, this.cam); }
    // The light of a boss that bursts: one more lamp, for the smoke and for everything around it.
    flare(reel) { const p = W.toWorld(0, reel.light[0], reel.light[2]); return { x: p.x, y: reel.light[1], z: p.z, c: FLARE, r: 13, p: reel.light[3] }; }
    // Something lands in a scene: water or dust under a foot, rubble and a ring for a blow.
    beat(what, k, cast) {
      for (const c of cast) {
        const slam = what === 'slam', p = W.toWorld(0, c.x + (slam ? 0 : Math.sin(c.ph * 0.5 + 1) > 0 ? 0.5 : -0.5), c.y + (slam ? 1.3 : 0.2)), wet = this.world.water.depth(0, p.x + W.LANE_X, p.z - W.Z0); p.y = 0.1;
        if (what === 'step' || what === 'grind' || slam) { if (wet > 0.2) { this.wet.splash(p, 1.2 + k); if (slam) for (let i = -1; i < 2; i += 2) this.wet.splash({ x: p.x + i * 0.8, y: 0, z: p.z + 0.2 }, 1.4); } this.spark(p, '#8f8679', Math.round(4 + k * 6), 1.6 + k, 0.10, 2.4); }
        if (slam) { this.wave(p, '#ff8a5a', 2.6, 0.5); this.spark(p, '#ffb060', 16, 3.6, 0.09, 4.2); }
        if (what === 'spit') this.spark({ x: p.x * 0.4 + W.toWorld(0, c.x, c.y).x * 0.6, y: 0.9 + k, z: p.z + 0.5 }, '#ffd08a', 14, 2.6, 0.07, 3.2);
        if (what === 'burst') { const h = c.heart, o = W.toWorld(0, h[0], h[2]); o.y = h[1]; this.spark(o, '#ffc070', 70, 6.5, 0.13, 6.5); this.spark(o, '#ff6a3a', 40, 4.2, 0.2, 5); this.spark(o, '#5c5656', 40, 2.6, 0.3, 3); this.wave({ x: o.x, y: 0.12, z: o.z }, '#ffe2a0', 5.5, 0.8); this.wave({ x: o.x, y: 0.12, z: o.z }, '#ff7a4a', 3.6, 0.55); this.wet.burst(o, 'oil', 2.6); if (this.world.water.depth(0, h[0], h[2]) > 0.2) this.wet.splash(o, 3); }
        if (what === 'splash') for (let i = -1; i < 2; i++) this.wet.splash({ x: p.x + i * 0.9, y: 0, z: p.z + 0.6 }, 2.4);
        if (what === 'alarm') { p.z = W.toWorld(0, c.x, c.y).z; this.wave(p, '#ff4a3a', 5, 0.9); this.wave(p, '#ffc86a', 3.4, 0.7); }
      }
    }
    // For a device that falls behind. 5: everything, 4: no depth of field, 3: no reflections, 2: no ambient occlusion and no lamplight on surfaces, 1: no fog, 0: no shadows either. Glow and the film curve always stay.
    // Where the picture is drawn straight to the screen: 2 is everything, 1 no ambient occlusion, 0 no shadows.
    detail(level) { this.level = level; if (level < (this.film ? 3 : 2)) this.ao.off(); if (this.mirror && level < 4) this.mirror.off(); this.sun.castShadow = level > 0; this.shadow.material.opacity = level ? 0.2 : 0.45; }
  }
  root.View = View;
})(typeof globalThis !== 'undefined' ? globalThis : this);
