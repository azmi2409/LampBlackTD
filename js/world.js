/* Lampblack: the city. Static architecture, skyline, tollgates, bridges, lamp towers, sirens, and rooftop homes are baked in Blood (sculpt/src/city.blood -> js/sculpt.js). */
(function (root) {
  'use strict';
  const T = root.THREE, M = root.Models, C = root.Sim.CFG;
  const LANE_X = 7.7, Z0 = -11, MID = -26, CORE_Z = 19;
  // Lane space (x across, y from gate to bridge) to world space. Team 1 is team 0 turned half way round.
  function toWorld(lane, x, y, out) {
    const wx = (lane % 2 ? LANE_X : -LANE_X) + x, wz = Z0 + y;
    out = out || new T.Vector3();
    return lane < 2 ? out.set(wx, 0, wz) : out.set(-wx, 0, 2 * MID - wz);
  }
  const corePos = (team, out) => (out || new T.Vector3()).set(0, 0, team ? 2 * MID - CORE_Z : CORE_Z);
  // Path of a machine that got past a lane: over the catwalk to the lamp.
  function bridge(lane, p, x0, out) {
    const a = toWorld(lane, x0, C.END_Y, new T.Vector3()), b = corePos(lane >> 1, new T.Vector3()), s = lane < 2 ? 1 : -1;
    const side = Math.sign(a.x), m = new T.Vector3(side * 6.6, 0, a.z + s * 4.2), e = new T.Vector3(side * 2.4, 0, b.z - s * 0.4), q = 1 - p;
    out.set(q * q * a.x + 2 * q * p * m.x + p * p * e.x, Math.sin(Math.min(1, Math.max(0, (p - 0.06) / 0.62)) * Math.PI) * 0.45, q * q * a.z + 2 * q * p * m.z + p * p * e.z);
    return out;
  }
  function seeded(n) { let t = n * 9301 + 7; return () => { t = (t * 16807) % 2147483647; return t / 2147483647; }; }

  const METAL = new Set(['#2c282c', '#26232a', '#3d3a40', '#4f6358', '#6b5a4a', '#5c4c40', '#8c3a33', '#efb73a', '#b8324a', '#3a3438', '#5f564e', '#6d6358']);
  const SCATTER = new Set(['#efe3c8', '#a9c95a', '#5f8f5a']);
  const CALM = new Set();
  const bag = () => ({ pos: [], col: [], mat: [] });
  function put(b, g, color, p, r, s, v, glow) {
    g = g.index ? g.toNonIndexed() : g.clone();
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...(r || [0, 0, 0]))), s ? new T.Vector3(...(typeof s === 'number' ? [s, s, s] : s)) : new T.Vector3(1, 1, 1)));
    const P = g.attributes.position, c = new T.Color(color), soft = SCATTER.has(color) ? 1 : 0, metal = METAL.has(color) ? 1 : CALM.has(color) ? -1 : 0;
    for (let i = 0; i < P.count; i++) { const f = v ? 1 + (Math.sin(Math.floor(i / 6) * 12.9) * 0.5) * v : 1; b.pos.push(P.getX(i), P.getY(i), P.getZ(i)); b.col.push(c.r * f, c.g * f, c.b * f); b.mat.push(glow || 0, metal, soft); }
  }
  function meshOf(b, mat) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(b.col, 3)); g.setAttribute('aMat', new T.Float32BufferAttribute(b.mat, 3)); g.computeVertexNormals();
    return new T.Mesh(g, mat);
  }
  function split(b) {
    const low = bag(), high = bag();
    for (let i = 0; i < b.pos.length / 9; i++) { const to = Math.max(b.pos[i * 9 + 1], b.pos[i * 9 + 4], b.pos[i * 9 + 7]) > 0.14 ? high : low; for (let k = 0; k < 9; k++) { to.pos.push(b.pos[i * 9 + k]); to.col.push(b.col[i * 9 + k]); } for (let k = 0; k < 9; k++) to.mat.push(b.mat[i * 9 + k]); }
    return [low, high];
  }
  const cityGeoCache = {};
  function unpackCity(name) {
    if (cityGeoCache[name]) return cityGeoCache[name];
    const [n, , scale, src] = root.SculptedCity[name];
    const d = src instanceof Uint8Array ? src : Uint8Array.from(atob(src), c => c.charCodeAt(0));
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength), g = new T.BufferGeometry();
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), mat = new Float32Array(n * 3);
    const oCol = n * 6, oMat = n * 9;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) {
        pos[i * 3 + j] = (v.getUint16((i * 3 + j) * 2, true) - 32768) / scale;
        col[i * 3 + j] = d[oCol + i * 3 + j] / 255;
      }
      mat[i * 3] = d[oMat + i * 3] / 255;
      mat[i * 3 + 1] = d[oMat + i * 3 + 1] / 127.5 - 1;
      mat[i * 3 + 2] = d[oMat + i * 3 + 2] / 255;
    }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setAttribute('aMat', new T.BufferAttribute(mat, 3)); g.computeVertexNormals();
    return cityGeoCache[name] = g;
  }
  const PAL = { deck: '#5a5250', deck2: '#4b4544', lip: '#6d6461', wall: '#453d3f', wall2: '#393236', root: '#241f24', team: ['#4fb3a1', '#c05a83'], win: '#d98a3c' };

  // Dynamic lights and fire emitters for each people's Blood-baked home props.
  const HOME_FX = {
    kiln(lamp, fire) { for (const [x, z, h] of [[-5.5, 2.0, 2.6], [5.5, 2.6, 2.0], [-5.6, 4.4, 1.5]]) { lamp(x, h + 0.2, z, '#ff7a30', 2.4); fire(x, h + 0.04, z, 0.62); } fire(-5.0, 0.5, 20.6, 0.55); lamp(-5.0, 0.5, 20.6, '#ff7a30', 2.2); },
    glass(lamp) { for (const [x, z] of [[-5.4, 2.6], [5.4, 1.9]]) lamp(x, 1, z, '#b9dc5a', 2.8); },
    night(lamp) { lamp(-4.4, 0.4, 2.9, '#ffc75a', 3); for (const [x, z] of [[5.7, 1.4], [5.7, 4.6], [5.4, 20.3]]) lamp(x - 0.6, 0.1, z, '#ffc75a', 2.6); },
    due(lamp) { for (const [x, z] of [[-4.75, 2.6], [5.0, 3.6], [5.5, 20.1], [-5.0, 20.4], [-5.5, 20.9], [4.9, 0.9]]) lamp(x, 0.2, z, '#ff6a92', 1.9); }
  };

  // The ground of each people: the tiles, the road in front of them and what lies about. wet(x, y) is how deep the water stands there, and tiles under water sit lower.
  const GROUND = {
    kiln: { tile: ['#98867c', '#7d6d66'], road: ['#3b3130', '#493c39'], dirt: ['#5e4a42', '#463b39'],
      slab(b, at, x, y, z, k, c, r) { for (let i = -1; i < 2; i++) for (const [o, l] of i ? [[-0.303, 0.586], [0.303, 0.586]] : [[-0.4525, 0.285], [0, 0.576], [0.4525, 0.285]]) put(b, k ? M.box(0.385, 0.16, l) : M.box(l, 0.16, 0.385), c, at(x + (k ? i * 0.407 : o), z - r() * 0.018, y + (k ? o : i * 0.407)), [0, (r() - 0.5) * 0.03, 0], null, 0.05); },
      more(b, at, r, wet) { for (let i = 0; i < 60; i++) { const c = Math.floor(r() * 5), q = Math.floor(r() * 7), side = r() < 0.5, x = side ? S.cellX(c) + 0.65 : S.cellX(c) + (r() - 0.5), y = side ? S.cellY(q) + (r() - 0.5) : S.cellY(Math.min(5, q)) + 0.65; if (wet(x, y) > 0.05) continue; put(b, M.box(0.035 + r() * 0.03, 0.02, 0.05 + r() * 0.09), '#e0521e', at(x, 0.02, y), [0, r() * 3, 0], null, 0, 0.8); }
        for (let i = 0; i < 30; i++) { const e = i % 2 ? 1 : -1; put(b, new T.IcosahedronGeometry(0.08 + r() * 0.13, 0), i % 9 ? '#2b2526' : '#d9581f', at(e * (4.35 + r() * 0.5), 0.04, 8.6 + r() * 9), [r() * 3, r() * 3, 0], null, 0, i % 9 ? 0 : 0.7); } } },
    glass: { tile: ['#aaa593', '#928f7f'], road: ['#4a4a40', '#565548'], dirt: ['#4d5140', '#5b5b49'],
      slab(b, at, x, y, z, k, c) { put(b, M.cyl(0.645, 0.645, 0.16, 8), c, at(x, z, y), [0, Math.PI / 8, 0]); },
      more(b, at, r, wet) { for (let c = 0; c < 7; c++) for (let q = 0; q < 8; q++) { const x = S.cellX(c) - 0.65, y = S.cellY(q) - 0.65; if (c && q && c < 6 && q < 7) put(b, M.box(0.36, 0.13, 0.36), wet(x, y) > 0.3 ? '#4f6358' : (c * 3 + q) % 4 ? '#7f9a58' : '#a9c95a', at(x, 0.0, y), [0, Math.PI / 4, 0], null, 0, (c * 3 + q) % 4 ? 0 : 0.45); }
        for (let i = 0; i < 46; i++) { const e = i % 3, x = e ? (i % 2 ? 1 : -1) * (4.3 + r() * 1.3) : (r() - 0.5) * 8, y = e ? 1 + r() * 17 : 1 + r() * 7; put(b, new T.IcosahedronGeometry(0.16 + r() * 0.3, 1), i % 2 ? '#5f8f5a' : '#46683f', at(x, 0.02, y), [0, r() * 3, 0], [1.3, 0.28, 1]); }
        for (let i = 0, n = 0; i < 120 && n < 17; i++) { const x = (r() - 0.5) * 9.6, y = 5.4 + r() * 12.4; if (wet(x, y) < 0.75) continue; n++; put(b, M.cyl(0.13 + r() * 0.13, 0.12, 0.014, 9), n % 3 ? '#5f8f5a' : '#7f9a58', at(x, 0.106, y), [0, r() * 6, 0]); if (n % 5 === 0) put(b, M.cone(0.06, 0.1, 6), '#e6f0b0', at(x, 0.15, y), null, null, 0, 0.8); } } },
    night: { tile: ['#969a9e', '#7f848a'], road: ['#2f3034', '#3a3b40'], dirt: ['#4a4a50', '#3d3e44'],
      slab(b, at, x, y, z, k, c, r) { put(b, M.box(1.2, 0.16, 1.2), c, at(x, z, y)); if (z < 0) return; for (const e of [-0.5, 0.5]) for (const f of [-0.5, 0.5]) put(b, M.cyl(0.045, 0.045, 0.02, 6), '#5f6469', at(x + e, z + 0.088, y + f)); for (let i = 0; i < 5; i++) put(b, M.box(0.3, 0.012, 0.045), k ? '#a3a7ab' : '#8c9197', at(x + (i % 2 ? 0.18 : -0.18) * (i === 4 ? 0 : 1), z + 0.084, y + (i === 4 ? 0 : i < 2 ? -0.24 : 0.24)), [0, (i + k) % 2 ? 0.78 : -0.78, 0]); },
      more(b, at, r, wet) { for (const e of [-1, 1]) { put(b, M.box(0.1, 0.1, 7.7), '#5f564e', at(e * 1.25, 0.06, 4.1)); put(b, M.box(0.05, 0.02, 7.7), '#a3a7ab', at(e * 1.25, 0.115, 4.1)); } for (let i = 0; i < 9; i++) put(b, M.box(3.3, 0.05, 0.24), '#5c4c40', at(0, 0.045, 0.6 + i * 0.86));
        for (let i = 0; i < 16; i++) put(b, M.box(0.26, 0.03, 0.2), i % 2 ? '#26232a' : '#efb73a', at(-3.9 + i * 0.52, 0.05, 8.3), [0, 0.5, 0]); for (const [x, y] of [[-4.75, 6.4], [4.7, 12.2], [-4.7, 17.6]]) { put(b, M.cyl(0.42, 0.42, 0.05, 14), '#3d3a40', at(x, 0.03, y)); put(b, M.cyl(0.3, 0.3, 0.02, 14), '#5f6469', at(x, 0.06, y)); put(b, M.box(0.5, 0.015, 0.06), '#26232a', at(x, 0.075, y), [0, 0.6, 0]); }
        for (let i = 0; i < 18; i++) { const e = i % 2 ? 1 : -1; put(b, M.box(0.22 + r() * 0.3, 0.012, 0.18 + r() * 0.2), i % 4 ? '#8f8679' : '#b8324a', at(e * (4.35 + r() * 1.3), 0.035, 1 + r() * 18), [0, r() * 3, 0]); } } },
    due: { tile: ['#a09a97', '#87817f'], road: ['#3a353b', '#474047'], dirt: ['#544c53', '#453f47'],
      slab(b, at, x, y, z, k, c, r) { const f = 0.34 + r() * 0.32, turn = r() < 0.5, w1 = 1.2 * f - 0.02, w2 = 1.2 * (1 - f) - 0.02, t1 = (r() - 0.5) * 0.05, t2 = (r() - 0.5) * 0.05, o1 = -0.6 + w1 / 2, o2 = 0.6 - w2 / 2; put(b, turn ? M.box(w1, 0.16, 1.18) : M.box(1.18, 0.16, w1), c, at(x + (turn ? o1 : 0), z, y + (turn ? 0 : o1)), [0, t1, 0], null, 0.06); put(b, turn ? M.box(w2, 0.16, 1.18) : M.box(1.18, 0.16, w2), c, at(x + (turn ? o2 : 0), z - 0.014, y + (turn ? 0 : o2)), [0, t2, 0], null, 0.06);
        if (z > -0.01 && r() < 0.24) for (let i = 0; i < 3; i++) put(b, M.box(0.62 - i * 0.12, 0.012, 0.055), '#5b5557', at(x, z + 0.082, y - 0.2 + i * 0.19)); },
      more(b, at, r, wet) { for (let i = 0; i < 34; i++) { const e = i % 2 ? 1 : -1, x = i % 3 ? e * (4.35 + r() * 1.3) : (r() - 0.5) * 8, y = i % 3 ? 1 + r() * 18 : 1 + r() * 7; put(b, M.box(0.28, 0.012, 0.36), i % 4 ? '#d9cdb4' : '#c9bda0', at(x, wet(x, y) > 0.3 ? 0.105 : 0.068, y), [0, r() * 3, 0]); }
        for (let i = 0; i < 16; i++) { const e = i % 2 ? 1 : -1; put(b, M.cyl(0.1 + r() * 0.24, 0.14 + r() * 0.24, 0.035, 9), '#efe3c8', at(e * (4.4 + r() * 1.0), 0.03, 3 + r() * 15)); } for (let i = 0; i < 26; i++) put(b, M.cyl(0.05, 0.05, 0.02, 7), '#c9a24a', at((r() - 0.5) * 8.6, 0.075, 1 + r() * 7), [0, 0, (r() - 0.5) * 0.3], null, 0, 0.25); } }
  };
  const S = root.Sim; for (const k in GROUND) for (const c of GROUND[k].tile) CALM.add(c);
  function lay(b, who, at, r, wet) {
    const G = GROUND[who], low = (x, y) => 0.055 * wet(x, y);
    for (let i = 0; i < 22; i++) { const x = (r() - 0.5) * 11.6, y = -0.6 + r() * 22.4; put(b, M.box(0.8 + r() * 1.7, 0.03, 0.8 + r() * 1.7), G.dirt[i % 2], at(x, 0.012, y), null, null, 0.06); }
    for (let i = 0; i < 9; i++) { const y = 0.62 + i * 0.9; for (let k = 0; k < 4; k++) { const x = -2.1 + k * 1.4; put(b, M.box(1.36, 0.08, 0.86), G.road[(i + k) % 2], at(x, 0.02 - low(x, y) * 0.8 - r() * 0.012, y), [0, 0, 0], null, 0.06); } if (i % 2 && wet(0, y) < 0.2) put(b, M.box(0.16, 0.02, 0.55), '#c9bda0', at(0, 0.068, y)); }
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) put(b, M.box(1.16, 0.08, 0.62), G.road[(i + k) % 2], at(-1.2 + k * 1.2, 0.02, 18.2 + i * 0.66), null, null, 0.06);
    for (let c = 0; c < C.COLS; c++) for (let q = 0; q < C.ROWS; q++) { const x = S.cellX(c), y = S.cellY(q), k = (c + q) % 2; G.slab(b, at, x, y, -low(x, y), k, G.tile[k], r); }
    G.more(b, at, r, wet);
  }

  function build(scene) {
    const canal = root.Surface.water(), flat = root.Surface.city(), W = { spin: [], rings: [], orbs: [], flags: [], solids: [], lamps: [], beams: [] }, depth = root.Surface.plainDepth(), both = root.Surface.plainDepth(); both.side = T.DoubleSide;
    const solid = (m, casts) => { m.receiveShadow = true; m.castShadow = !!casts; m.layers.enable(1); if (casts) m.layers.enable(2); W.solids.push([m, depth]); return m; };
    const stand = b => split(b).map((q, i) => solid(meshOf(q, flat), i));
    // Sky: a shut-off sun behind miles of smoke
    const sky = new T.Mesh(new T.SphereGeometry(300, 24, 18), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d;` + root.Surface.SMOKE + `void main(){ vec3 v = normalize(d); float h = v.y;
        vec3 edge = pow(smoke(v), vec3(1. / 2.2)), up = mix(edge, vec3(.27,.14,.15), smoothstep(0.,.30,h)); 
        vec2 q = v.xz / (h + .12); q *= 5.5; q += .5 * sin(q.yx * 1.1 + vec2(1.3, 0.)); float n = sin(q.x * 2.3 + q.y * 1.1) + sin(q.y * 2.9 - q.x * 1.3 + 2.) + .6 * sin(q.x * 5.1 + q.y * 3.7) + .4 * sin(q.y * 9.3 - q.x * 4.1);
        up = mix(up, mix(vec3(.13,.115,.15), vec3(.60,.50,.49), smoothstep(-.4, 1.9, n)), smoothstep(.22,.55,h));
        vec3 dn = mix(edge, vec3(.22,.16,.14), smoothstep(0.,.3,-h)); dn = mix(dn, vec3(.10,.11,.10), smoothstep(.3,.95,-h));
        float band = sin(v.y * 46. + sin(v.x * 5.) * 1.6) * .5 + .5; vec3 c = (h > 0. ? up : dn) * (1. - band * .12);
        float s = distance(v, normalize(vec3(.34,.26,-1.))); c += vec3(.85,.30,.12) * exp(-s * 5.5) * .55; c = mix(c, vec3(.07,.05,.06), smoothstep(.125,.12,s)); c += vec3(1.,.55,.28) * smoothstep(.012,.0,abs(s - .125)) * 1.9;
        gl_FragColor = vec4(c, 1.); }` }));
    sky.layers.enable(2); sky.renderOrder = -10; scene.add(sky); W.sky = sky;

    const glows = [], fires = [], lights = [], air = (to, x, y, z, color, r, p, more) => to.push({ x, y, z, c: new T.Color(color).convertSRGBToLinear(), r, p, ...more }), pool = (x, y, z, color, r) => glows.push([x, y, z, new T.Color(color), r]);
    const sirenGeo = unpackCity('city_siren');
    for (let team = 0; team < 2; team++) {
      const s = team ? -1 : 1, at = (x, y, z) => team ? [-x, y, 2 * MID - z] : [x, y, z];
      scene.add(solid(new T.Mesh(unpackCity(`city_${team}_low`), flat), false), solid(new T.Mesh(unpackCity(`city_${team}_high`), flat), true));
      for (const side of [-1, 1]) {
        const X = side * LANE_X;
        { const g = at(X, 0.1, Z0 + 1.2); pool(g[0], 0.09, g[2], '#ff3a28', 4.2); air(lights, g[0], 1.6, g[2] - s * 0.6, '#ff3a28', 7, 1.5); }
        for (const e of [-1, 1]) { const g = at(X + e * 4.85, 0, Z0 - 0.35); fires.push([g[0], 0.9, g[2], 0.85]); pool(g[0], 0.1, g[2], '#ff8436', 2.9); air(lights, g[0], 1.5, g[2], '#ff7a30', 6, 1.1, { fire: true }); }
        const door = new T.Mesh(new T.PlaneGeometry(5.5, 4.2), new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: { value: 0 }, hot: { value: 0 } },
          vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
          fragmentShader: `varying vec2 u; uniform float t, hot; void main(){ float open = hot * .82; float slat = step(.5, fract(u.y * 13.)); vec3 shut = mix(vec3(.17,.15,.16), vec3(.24,.21,.22), slat); float inside = step(u.y, open); float scan = smoothstep(.05, 0., abs(fract(u.y * 1.2 - t * .35) - .5)); 
            vec3 deep = vec3(.09,.02,.02) + vec3(.9,.16,.08) * (pow(1. - abs(u.x - .5) * 2., 2.) * .35 + scan * .6); vec3 c = mix(shut, deep, inside); c += vec3(1.9,.4,.2) * smoothstep(.05,0.,abs(u.y - open)) * hot; gl_FragColor = vec4(c, 1.); }` }));
        door.position.set(...at(X, 2.05, Z0 - 0.75)); if (team) door.rotation.y = Math.PI; door.layers.enable(1); door.layers.enable(2); W.solids.push([door, both]); scene.add(door); W.rings.push(door);
        const siren = new T.Group(), sm = new T.Mesh(sirenGeo, flat); siren.add(sm); siren.position.set(...at(X, 5.2, Z0 - 0.7)); sm.layers.enable(2); scene.add(siren); W.spin.push([siren, 1.6 * side, 'y']); { const g = siren.position, l = { beam: 26, turn: 0 }; air(lights, g.x, g.y + 0.25, g.z, '#ff3a28', 17, 6, l); W.beams.push([lights[lights.length - 1], 1.6 * side]); }
      }
      { const z = at(0, 0, Z0 + 10.6)[2], top = new T.Mesh(new T.PlaneGeometry(2.34, 23.8).rotateX(-Math.PI / 2), canal); top.position.set(0, -0.16, z); top.renderOrder = 1; scene.add(top); }
      const cp = at(0, 0, CORE_Z);
      const flame = new T.Mesh(M.lathe([[0.02, -0.75], [0.5, -0.5], [0.72, -0.08], [0.6, 0.32], [0.34, 0.75], [0.12, 1.2], [0.01, 1.55]], 14), new T.ShaderMaterial({ uniforms: { t: { value: 0 }, hurt: { value: 0 }, tint: { value: new T.Color(team ? '#ff9ac0' : '#d9f0a8') } },
        vertexShader: 'varying vec3 n, e; varying float y; uniform float t; void main(){ vec3 p = position; y = p.y; float lick = (p.y + .75) * .09; p.x += sin(t * 6. + p.y * 4.) * lick; p.z += cos(t * 5. + p.y * 3.) * lick; p.y *= 1. + sin(t * 8.) * .05; vec4 q = modelViewMatrix * vec4(p, 1.); n = normalize(normalMatrix * normal); e = normalize(-q.xyz); gl_Position = projectionMatrix * q; }',
        fragmentShader: 'varying vec3 n, e; varying float y; uniform vec3 tint; uniform float hurt; void main(){ float f = pow(abs(dot(normalize(n), normalize(e))), 1.4); vec3 c = mix(tint * 1.1, vec3(1.9,1.75,1.4), f); c = mix(c, vec3(2.,.5,.3), hurt * .7); gl_FragColor = vec4(c, 1.); }' }));
      flame.position.set(cp[0], 3, cp[2]); flame.layers.enable(2); air(lights, cp[0], 3.2, cp[2], team ? '#ff7ab0' : '#c8e88a', 12, 2.2, { cage: true }); scene.add(flame); W.orbs.push(flame); pool(cp[0], 0.12, cp[2], team ? '#ff7ab0' : '#c8e88a', 8.5);
    }
    // The rest of the city: dead towers, windows, smoke stacks (Blood-baked)
    { const m = new T.Mesh(unpackCity('city_far'), flat); m.layers.enable(1); m.layers.enable(2); W.solids.push([m, depth]); scene.add(m); }
    // Smog banks
    const n = 150, clouds = new T.InstancedMesh(new T.IcosahedronGeometry(1, 2), new T.MeshLambertMaterial({ color: '#3f3533', emissive: '#1d1716', transparent: true, opacity: 0.82 }), n), rr = seeded(5);
    W.cloud = []; for (let i = 0; i < 30; i++) { const cx = (rr() - 0.5) * 150, cz = 40 - rr() * 170, cy = -15 - rr() * 11, big = 3 + rr() * 4.4; for (let k = 0; k < 5; k++) W.cloud.push([cx + (k - 2) * big * 0.85, cy + rr() * big * 0.25, cz + (rr() - 0.5) * big, big * (1 - Math.abs(k - 2) * 0.24)]); }
    clouds.frustumCulled = false; scene.add(clouds); W.clouds = clouds;
    // Light pools: one instanced quad for all of them
    const gq = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), gg = new T.InstancedBufferGeometry(); gg.index = gq.index; gg.setAttribute('position', gq.attributes.position); gg.setAttribute('uv', gq.attributes.uv);
    const gA = new T.InstancedBufferAttribute(new Float32Array(80 * 4), 4), gC = new T.InstancedBufferAttribute(new Float32Array(80 * 3), 3); gg.setAttribute('iA', gA); gg.setAttribute('iC', gC);
    const gm = new T.Mesh(gg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: { value: 0 } },
      vertexShader: 'attribute vec4 iA; attribute vec3 iC; varying vec2 u; varying vec3 c; uniform float t; void main(){ u = uv * 2. - 1.; c = iC * (.9 + .1 * sin(t * 7. + iA.x * 3.)); gl_Position = projectionMatrix * viewMatrix * vec4(iA.xyz + position * iA.w, 1.); }',
      fragmentShader: 'varying vec2 u; varying vec3 c; void main(){ float d = max(0., 1. - length(u)); gl_FragColor = vec4(c * d * d * .22, 1.); }' })); gm.frustumCulled = false; gm.renderOrder = 2; scene.add(gm);
    // Fires: one card each, all in one draw
    const fq = new T.PlaneGeometry(1, 1), fg = new T.InstancedBufferGeometry(), fA = new T.InstancedBufferAttribute(new Float32Array(40 * 4), 4); fg.index = fq.index; fg.setAttribute('position', fq.attributes.position); fg.setAttribute('uv', fq.attributes.uv); fg.setAttribute('iA', fA);
    const fm = new T.Mesh(fg, root.Surface.fire()); fm.frustumCulled = false; fm.renderOrder = 3; fm.layers.enable(2); scene.add(fm);
    let homes = null, homeProps = []; W.water = root.Wet.flood(scene);
    W.dress = peoples => { // peoples[i] lives on deck i
      if (homes) for (const m of homes) { scene.remove(m); m.geometry.dispose(); W.solids.splice(W.solids.findIndex(s => s[0] === m), 1); }
      for (const m of homeProps) { scene.remove(m); W.solids.splice(W.solids.findIndex(s => s[0] === m), 1); }
      homeProps = [];
      const b = bag(), extra = [], flames = fires.slice(); W.lamps = lights.slice(); W.water.dress(peoples);
      peoples.forEach((who, lane) => {
        const v = new T.Vector3(), at = (x, y, z) => { toWorld(lane, x, z, v); return [v.x, y, v.z]; };
        lay(b, who, at, seeded(91 + lane * 13), (x, y) => W.water.depth(lane, x, y));
        const o = toWorld(lane, 0, 0, new T.Vector3()), ry = lane < 2 ? 0 : Math.PI;
        for (const [part, casts] of [[`home_${who}_low`, false], [`home_${who}_high`, true]]) {
          const m = solid(new T.Mesh(unpackCity(part), flat), casts);
          m.position.copy(o); m.rotation.y = ry; scene.add(m); homeProps.push(m);
        }
        HOME_FX[who]((x, y, z, color, rad) => { toWorld(lane, x, z, v); extra.push([v.x, 0.11, v.z, new T.Color(color), rad]); air(W.lamps, v.x, Math.max(0.8, y), v.z, color, rad * 1.7, 0.55); }, (x, y, z, k) => { toWorld(lane, x, z, v); flames.push([v.x, y, v.z, k]); });
      });
      W.fires = flames.slice(0, 40); W.fires.forEach((f, i) => fA.array.set(f, i * 4)); fA.needsUpdate = true; fg.instanceCount = W.fires.length;
      homes = stand(b); scene.add(...homes);
      const all = glows.concat(extra).slice(0, 80); all.forEach((g, i) => { gA.array.set([g[0], g[1], g[2], g[4]], i * 4); gC.array.set([g[3].r, g[3].g, g[3].b], i * 3); }); gg.instanceCount = all.length; gA.needsUpdate = gC.needsUpdate = true;
    };
    const m4 = new T.Matrix4(), q = new T.Quaternion(), pV = new T.Vector3(), sV = new T.Vector3();
    W.tick = (t, hot) => {
      for (const [o, v, ax] of W.spin) o.rotation[ax] = t * v * (1 + hot * 2); for (const [l, v] of W.beams) { l.turn = t * v * (1 + hot * 2); l.p = 6 * (W.show ? 1 : 0.16); } gm.material.uniforms.t.value = t;
      for (const d of W.rings) { d.material.uniforms.t.value = t; d.material.uniforms.hot.value += (hot - d.material.uniforms.hot.value) * 0.06; }
      for (let i = 0; i < n; i++) { const c = W.cloud[i]; pV.set(((c[0] + t * 0.5 + 85) % 170) - 85, c[1], c[2]); sV.set(c[3] * 1.35, c[3] * 0.42, c[3]); m4.compose(pV, q, sV); clouds.setMatrixAt(i, m4); }
      clouds.instanceMatrix.needsUpdate = true;
    };
    W.tick(0, 0); W.dress(['night', 'kiln', 'glass', 'due']);
    return W;
  }
  const millSpot = (lane, i, out) => toWorld(lane, (i % 2 ? 1 : -1) * 5.35, 7.4 + (i >> 1) * 2.45, out);

  root.World = { build, toWorld, bridge, corePos, millSpot, LANE_X, Z0, MID, CORE_Z, PAL };
})(typeof globalThis !== 'undefined' ? globalThis : this);
