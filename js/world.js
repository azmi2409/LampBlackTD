/* Lampblack: the city. Four rooftop decks and two lamp towers standing in the smog, the tollgates, and what each people has built. */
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

  const METAL = new Set(['#2c282c', '#26232a', '#3d3a40', '#4f6358', '#6b5a4a', '#5c4c40', '#8c3a33', '#efb73a', '#b8324a', '#3a3438', '#5f564e', '#6d6358']); // drawn with the streaked map: iron, painted steel and planks
  const SCATTER = new Set(['#efe3c8', '#a9c95a', '#5f8f5a']); // wax and leaves let light sink in
  const CALM = new Set(); // the tiles, filled in from GROUND: a calm floor under the fighters
  const bag = () => ({ pos: [], col: [], mat: [] });
  function put(b, g, color, p, r, s, v, glow) { // add a primitive to a static bag, flat shaded; glow keeps its color in the dark
    g = g.index ? g.toNonIndexed() : g.clone();
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...(r || [0, 0, 0]))), s ? new T.Vector3(...(typeof s === 'number' ? [s, s, s] : s)) : new T.Vector3(1, 1, 1)));
    const P = g.attributes.position, c = new T.Color(color), soft = SCATTER.has(color) ? 1 : 0, metal = METAL.has(color) ? 1 : CALM.has(color) ? -1 : 0;
    for (let i = 0; i < P.count; i++) { const f = v ? 1 + (Math.sin(Math.floor(i / 6) * 12.9) * 0.5) * v : 1; b.pos.push(P.getX(i), P.getY(i), P.getZ(i)); b.col.push(c.r * f, c.g * f, c.b * f); b.mat.push(glow || 0, metal, soft); }
  }
  function meshOf(b, mat) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(b.col, 3)); g.setAttribute('aMat', new T.Float32BufferAttribute(b.mat, 3)); g.computeVertexNormals();
    return new T.Mesh(g, mat);
  }
  // Only what stands above the roofs can throw a shadow, so the roofs and the walls below them are kept in a mesh of their own.
  function split(b) {
    const low = bag(), high = bag();
    for (let i = 0; i < b.pos.length / 9; i++) { const to = Math.max(b.pos[i * 9 + 1], b.pos[i * 9 + 4], b.pos[i * 9 + 7]) > 0.14 ? high : low; for (let k = 0; k < 9; k++) { to.pos.push(b.pos[i * 9 + k]); to.col.push(b.col[i * 9 + k]); } for (let k = 0; k < 9; k++) to.mat.push(b.mat[i * 9 + k]); }
    return [low, high];
  }
  const PAL = { deck: '#5a5250', deck2: '#4b4544', lip: '#6d6461', wall: '#453d3f', wall2: '#393236', root: '#241f24', team: ['#4fb3a1', '#c05a83'], win: '#d98a3c' };

  // A tower block with a flat roof at y = 0, some windows still lit
  function block(b, cx, cz, hw, hl, deep, r, roof) {
    put(b, M.box(hw * 2, 0.5, hl * 2), roof || PAL.deck, [cx, -0.25, cz]);
    put(b, M.box(hw * 2 + 0.34, 0.3, hl * 2 + 0.34), PAL.lip, [cx, -0.42, cz]);
    let y = -0.55, w = hw * 0.96, l = hl * 0.96;
    for (let i = 0; i < 4; i++) { const h = deep * (0.2 + i * 0.06); put(b, M.box(w * 2, h, l * 2), [PAL.wall, PAL.wall2, PAL.wall2, PAL.root][i], [cx, y - h / 2, cz], null, null, 0.05); if (i < 3) put(b, M.box(w * 2 + 0.2, 0.16, l * 2 + 0.2), PAL.wall, [cx, y - h, cz]);
      for (let f = 0; f < 2; f++) for (let k = 0; k < Math.round(w * 1.3); k++) { const lit = r() < 0.2, x = cx - w + (k + 0.5) * (2 * w / Math.round(w * 1.3)); for (const e of [-1, 1]) put(b, M.box(0.5, 0.62, 0.05), lit ? PAL.win : '#1b171b', [x, y - h * (0.32 + f * 0.4), cz + e * (l + 0.02)], null, null, 0, lit ? 0.85 : 0); }
      for (let f = 0; f < 2; f++) for (let k = 0; k < Math.round(l * 1.1); k++) { const lit = r() < 0.17, z = cz - l + (k + 0.5) * (2 * l / Math.round(l * 1.1)); for (const e of [-1, 1]) put(b, M.box(0.05, 0.62, 0.5), lit ? PAL.win : '#1b171b', [cx + e * (w + 0.02), y - h * (0.32 + f * 0.4), z], null, null, 0, lit ? 0.85 : 0); }
      y -= h; if (i === 1) { w *= 0.92; l *= 0.96; } }
  }
  const wire = (b, at, x, z1, z2) => { for (let z = z1; z <= z2; z += 1.5) put(b, M.box(0.08, 0.7, 0.08), '#2c282c', at(x, 0.35, z)); for (const y of [0.35, 0.62]) put(b, M.box(0.035, 0.035, z2 - z1), '#6d6461', at(x, y, (z1 + z2) / 2)); };

  // What each people keeps on its roof. at(x, y, z) is lane space with y up; spots stay clear of tiles and pumps.
  const HOME = {
    kiln(b, at, lamp, fire) { for (const [x, z, h] of [[-5.5, 2.0, 2.6], [5.5, 2.6, 2.0], [-5.6, 4.4, 1.5]]) { put(b, M.cyl(0.42, 0.62, h, 9), '#8a4f3a', at(x, h / 2, z), null, null, 0.12); put(b, M.cyl(0.5, 0.5, 0.14, 9), '#3d3a40', at(x, h, z)); put(b, M.cyl(0.36, 0.36, 0.05, 9), '#ff8a3c', at(x, h + 0.08, z), null, null, 0, 1); lamp(x, h + 0.2, z, '#ff7a30', 2.4); fire(x, h + 0.04, z, 0.62); put(b, M.box(0.4, 0.4, 0.1), '#ff8a3c', at(x, 0.4, z + 0.6), null, null, 0, 1); }
      for (let i = 0; i < 6; i++) put(b, M.box(0.7, 0.18, 0.3), '#6d4436', at(4.9 + (i % 2) * 0.72, 0.09 + (i >> 1) * 0.18, 20.4), [0, i % 2, 0]); put(b, M.cyl(0.3, 0.42, 0.5, 8), '#3d3a40', at(-5.0, 0.25, 20.6)); put(b, M.cyl(0.28, 0.28, 0.04, 8), '#ff8a3c', at(-5.0, 0.52, 20.6), null, null, 0, 1); fire(-5.0, 0.5, 20.6, 0.55); lamp(-5.0, 0.5, 20.6, '#ff7a30', 2.2); },
    glass(b, at, lamp) { for (const [x, z, s] of [[-5.4, 2.6, 1], [5.4, 1.9, 0.8]]) { for (let i = 0; i < 5; i++) { put(b, M.box(0.07, 2.2 * s, 0.07), '#4f6358', at(x - 0.9 * s + i * 0.45 * s, 1.1 * s, z - 0.9)); put(b, M.box(0.07, 2.2 * s, 0.07), '#4f6358', at(x - 0.9 * s + i * 0.45 * s, 1.1 * s, z + 0.9)); } put(b, M.box(2 * s, 0.08, 0.08), '#4f6358', at(x, 2.2 * s, z - 0.9)); put(b, M.box(2 * s, 0.08, 0.08), '#4f6358', at(x, 2.2 * s, z + 0.9)); for (const [k, h, q] of [[-0.66, 1.5, 0.9], [0.2, 0.9, 0.9], [0.66, 1.7, -0.9], [-0.2, 1.2, -0.9]]) put(b, M.box(0.4 * s, h * s, 0.03), '#a9c95a', at(x + k * s, h * s / 2 + 0.1, z + q), [0, 0, k * 0.1], null, 0, 0.55); for (let i = 0; i < 4; i++) put(b, M.cone(0.16, 0.5 + i * 0.12, 5), '#5f8f5a', at(x - 0.5 + i * 0.33, 0.3, z)); lamp(x, 1, z, '#b9dc5a', 2.8); }
      for (let i = 0; i < 9; i++) put(b, M.cone(0.12, 0.4 + (i % 3) * 0.25, 4), '#a9c95a', at((i % 2 ? 1 : -1) * (4.7 + (i % 4) * 0.35), 0.15, 19.6 + (i % 3) * 0.55), [0.3 - i * 0.07, i, 0.2], [1, 1, 0.3], 0, 0.5); },
    night(b, at, lamp) { put(b, M.box(1.5, 1.35, 3.3), '#8c3a33', at(-5.55, 0.95, 2.9)); put(b, M.box(1.56, 0.12, 3.4), '#d9cdb4', at(-5.55, 1.66, 2.9)); put(b, M.box(1.54, 0.16, 3.34), '#efb73a', at(-5.55, 0.62, 2.9)); for (let i = 0; i < 4; i++) for (const e of [-1, 1]) put(b, M.box(0.04, 0.5, 0.58), '#ffd98a', at(-5.55 + e * 0.76, 1.18, 1.72 + i * 0.79), null, null, 0, 0.8); lamp(-4.4, 0.4, 2.9, '#ffc75a', 3); for (const e of [-1, 1]) put(b, M.box(1.3, 0.3, 0.5), '#26232a', at(-5.55, 0.15, 2.9 + e));
      for (const [x, z] of [[5.7, 1.4], [5.7, 4.6], [5.4, 20.3]]) { put(b, M.cyl(0.05, 0.08, 2.4, 6), '#26232a', at(x, 1.2, z)); put(b, M.box(0.7, 0.07, 0.07), '#26232a', at(x - 0.3, 2.4, z)); put(b, M.sph(0.15, 7, 5), '#ffe2a0', at(x - 0.6, 2.27, z), null, null, 0, 1); lamp(x - 0.6, 0.1, z, '#ffc75a', 2.6); }
      for (const z of [19.8, 20.8]) { put(b, M.box(1.2, 0.3, 0.12), '#efb73a', at(-5.0, 0.6, z)); for (const e of [-0.45, 0.45]) put(b, M.box(0.1, 0.6, 0.3), '#26232a', at(-5.0 + e, 0.3, z)); } },
    due(b, at, lamp) { for (const [x, z, n] of [[-5.5, 1.8, 4], [5.6, 2.3, 3], [-5.6, 4.2, 2]]) for (let i = 0; i < n; i++) { put(b, M.box(0.8, 0.62, 0.72), i % 2 ? '#5f564e' : '#6d6358', at(x + (i % 2) * 0.1, 0.31 + i * 0.63, z), [0, i * 0.12, 0]); put(b, M.box(0.32, 0.07, 0.03), '#c9bda0', at(x + (i % 2) * 0.1, 0.36 + i * 0.63, z + 0.38), [0, i * 0.12, 0]); }
      for (const [x, z, s] of [[-4.75, 2.6, 1], [5.0, 3.6, 1.3], [5.5, 20.1, 1], [-5.0, 20.4, 1.5], [-5.5, 20.9, 0.9], [4.9, 0.9, 0.9]]) { for (let i = 0; i < 3; i++) { const h = (0.25 + (i * 7 % 3) * 0.14) * s; put(b, M.cyl(0.08, 0.1, h, 7), '#efe3c8', at(x + (i - 1) * 0.22, h / 2, z + (i % 2) * 0.16)); put(b, M.cone(0.06, 0.18, 6), '#ff86a8', at(x + (i - 1) * 0.22, h + 0.09, z + (i % 2) * 0.16), null, null, 0, 1); } lamp(x, 0.2, z, '#ff6a92', 1.9); }
      for (let i = 0; i < 10; i++) put(b, M.box(0.3, 0.012, 0.4), '#d9cdb4', at((i % 2 ? 1 : -1) * (4.6 + (i * 0.37) % 1.2), 0.03, 1 + (i * 2.3) % 6), [0, i, 0]); }
  };

  // The ground of each people: the tiles, the road in front of them and what lies about. wet(x, y) is how deep the water stands there, and tiles under water sit lower.
  // Tiles keep their size and a clear joint, and nothing on them is higher than a finger, so a free place is easy to see.
  const GROUND = {
    kiln: { tile: ['#98867c', '#7d6d66'], road: ['#3b3130', '#493c39'], dirt: ['#5e4a42', '#463b39'], // firebrick laid like a parquet floor, with embers still alive in the joints
      slab(b, at, x, y, z, k, c, r) { for (let i = -1; i < 2; i++) for (const [o, l] of i ? [[-0.303, 0.586], [0.303, 0.586]] : [[-0.4525, 0.285], [0, 0.576], [0.4525, 0.285]]) put(b, k ? M.box(0.385, 0.16, l) : M.box(l, 0.16, 0.385), c, at(x + (k ? i * 0.407 : o), z - r() * 0.018, y + (k ? o : i * 0.407)), [0, (r() - 0.5) * 0.03, 0], null, 0.05); },
      more(b, at, r, wet) { for (let i = 0; i < 60; i++) { const c = Math.floor(r() * 5), q = Math.floor(r() * 7), side = r() < 0.5, x = side ? S.cellX(c) + 0.65 : S.cellX(c) + (r() - 0.5), y = side ? S.cellY(q) + (r() - 0.5) : S.cellY(Math.min(5, q)) + 0.65; if (wet(x, y) > 0.05) continue; put(b, M.box(0.035 + r() * 0.03, 0.02, 0.05 + r() * 0.09), '#e0521e', at(x, 0.02, y), [0, r() * 3, 0], null, 0, 0.8); }
        for (let i = 0; i < 30; i++) { const e = i % 2 ? 1 : -1; put(b, new T.IcosahedronGeometry(0.08 + r() * 0.13, 0), i % 9 ? '#2b2526' : '#d9581f', at(e * (4.35 + r() * 0.5), 0.04, 8.6 + r() * 9), [r() * 3, r() * 3, 0], null, 0, i % 9 ? 0 : 0.7); } } },
    glass: { tile: ['#aaa593', '#928f7f'], road: ['#4a4a40', '#565548'], dirt: ['#4d5140', '#5b5b49'], // eight-sided pavers from a drowned greenhouse, with bottle glass between them, moss and lily pads
      slab(b, at, x, y, z, k, c) { put(b, M.cyl(0.645, 0.645, 0.16, 8), c, at(x, z, y), [0, Math.PI / 8, 0]); },
      more(b, at, r, wet) { for (let c = 0; c < 7; c++) for (let q = 0; q < 8; q++) { const x = S.cellX(c) - 0.65, y = S.cellY(q) - 0.65; if (c && q && c < 6 && q < 7) put(b, M.box(0.36, 0.13, 0.36), wet(x, y) > 0.3 ? '#4f6358' : (c * 3 + q) % 4 ? '#7f9a58' : '#a9c95a', at(x, 0.0, y), [0, Math.PI / 4, 0], null, 0, (c * 3 + q) % 4 ? 0 : 0.45); }
        for (let i = 0; i < 46; i++) { const e = i % 3, x = e ? (i % 2 ? 1 : -1) * (4.3 + r() * 1.3) : (r() - 0.5) * 8, y = e ? 1 + r() * 17 : 1 + r() * 7; put(b, new T.IcosahedronGeometry(0.16 + r() * 0.3, 1), i % 2 ? '#5f8f5a' : '#46683f', at(x, 0.02, y), [0, r() * 3, 0], [1.3, 0.28, 1]); }
        for (let i = 0, n = 0; i < 120 && n < 17; i++) { const x = (r() - 0.5) * 9.6, y = 5.4 + r() * 12.4; if (wet(x, y) < 0.75) continue; n++; put(b, M.cyl(0.13 + r() * 0.13, 0.12, 0.014, 9), n % 3 ? '#5f8f5a' : '#7f9a58', at(x, 0.106, y), [0, r() * 6, 0]); if (n % 5 === 0) put(b, M.cone(0.06, 0.1, 6), '#e6f0b0', at(x, 0.15, y), null, null, 0, 0.8); } } },
    night: { tile: ['#969a9e', '#7f848a'], road: ['#2f3034', '#3a3b40'], dirt: ['#4a4a50', '#3d3e44'], // steel plates over the old tram street: bolts, tread, rails and hazard paint
      slab(b, at, x, y, z, k, c, r) { put(b, M.box(1.2, 0.16, 1.2), c, at(x, z, y)); if (z < 0) return; for (const e of [-0.5, 0.5]) for (const f of [-0.5, 0.5]) put(b, M.cyl(0.045, 0.045, 0.02, 6), '#5f6469', at(x + e, z + 0.088, y + f)); for (let i = 0; i < 5; i++) put(b, M.box(0.3, 0.012, 0.045), k ? '#a3a7ab' : '#8c9197', at(x + (i % 2 ? 0.18 : -0.18) * (i === 4 ? 0 : 1), z + 0.084, y + (i === 4 ? 0 : i < 2 ? -0.24 : 0.24)), [0, (i + k) % 2 ? 0.78 : -0.78, 0]); },
      more(b, at, r, wet) { for (const e of [-1, 1]) { put(b, M.box(0.1, 0.1, 7.7), '#5f564e', at(e * 1.25, 0.06, 4.1)); put(b, M.box(0.05, 0.02, 7.7), '#a3a7ab', at(e * 1.25, 0.115, 4.1)); } for (let i = 0; i < 9; i++) put(b, M.box(3.3, 0.05, 0.24), '#5c4c40', at(0, 0.045, 0.6 + i * 0.86));
        for (let i = 0; i < 16; i++) put(b, M.box(0.26, 0.03, 0.2), i % 2 ? '#26232a' : '#efb73a', at(-3.9 + i * 0.52, 0.05, 8.3), [0, 0.5, 0]); for (const [x, y] of [[-4.75, 6.4], [4.7, 12.2], [-4.7, 17.6]]) { put(b, M.cyl(0.42, 0.42, 0.05, 14), '#3d3a40', at(x, 0.03, y)); put(b, M.cyl(0.3, 0.3, 0.02, 14), '#5f6469', at(x, 0.06, y)); put(b, M.box(0.5, 0.015, 0.06), '#26232a', at(x, 0.075, y), [0, 0.6, 0]); }
        for (let i = 0; i < 18; i++) { const e = i % 2 ? 1 : -1; put(b, M.box(0.22 + r() * 0.3, 0.012, 0.18 + r() * 0.2), i % 4 ? '#8f8679' : '#b8324a', at(e * (4.35 + r() * 1.3), 0.035, 1 + r() * 18), [0, r() * 3, 0]); } } },
    due: { tile: ['#a09a97', '#87817f'], road: ['#3a353b', '#474047'], dirt: ['#544c53', '#453f47'], // broken flagstones and old grave slabs, unpaid bills, coins and wax
      slab(b, at, x, y, z, k, c, r) { const f = 0.34 + r() * 0.32, turn = r() < 0.5, w1 = 1.2 * f - 0.02, w2 = 1.2 * (1 - f) - 0.02, t1 = (r() - 0.5) * 0.05, t2 = (r() - 0.5) * 0.05, o1 = -0.6 + w1 / 2, o2 = 0.6 - w2 / 2; put(b, turn ? M.box(w1, 0.16, 1.18) : M.box(1.18, 0.16, w1), c, at(x + (turn ? o1 : 0), z, y + (turn ? 0 : o1)), [0, t1, 0], null, 0.06); put(b, turn ? M.box(w2, 0.16, 1.18) : M.box(1.18, 0.16, w2), c, at(x + (turn ? o2 : 0), z - 0.014, y + (turn ? 0 : o2)), [0, t2, 0], null, 0.06);
        if (z > -0.01 && r() < 0.24) for (let i = 0; i < 3; i++) put(b, M.box(0.62 - i * 0.12, 0.012, 0.055), '#5b5557', at(x, z + 0.082, y - 0.2 + i * 0.19)); },
      more(b, at, r, wet) { for (let i = 0; i < 34; i++) { const e = i % 2 ? 1 : -1, x = i % 3 ? e * (4.35 + r() * 1.3) : (r() - 0.5) * 8, y = i % 3 ? 1 + r() * 18 : 1 + r() * 7; put(b, M.box(0.28, 0.012, 0.36), i % 4 ? '#d9cdb4' : '#c9bda0', at(x, wet(x, y) > 0.3 ? 0.105 : 0.068, y), [0, r() * 3, 0]); }
        for (let i = 0; i < 16; i++) { const e = i % 2 ? 1 : -1; put(b, M.cyl(0.1 + r() * 0.24, 0.14 + r() * 0.24, 0.035, 9), '#efe3c8', at(e * (4.4 + r() * 1.0), 0.03, 3 + r() * 15)); } for (let i = 0; i < 26; i++) put(b, M.cyl(0.05, 0.05, 0.02, 7), '#c9a24a', at((r() - 0.5) * 8.6, 0.075, 1 + r() * 7), [0, 0, (r() - 0.5) * 0.3], null, 0, 0.25); } }
  };
  const S = root.Sim; for (const k in GROUND) for (const c of GROUND[k].tile) CALM.add(c);
  function lay(b, who, at, r, wet) {
    const G = GROUND[who], low = (x, y) => 0.055 * wet(x, y);
    for (let i = 0; i < 22; i++) { const x = (r() - 0.5) * 11.6, y = -0.6 + r() * 22.4; put(b, M.box(0.8 + r() * 1.7, 0.03, 0.8 + r() * 1.7), G.dirt[i % 2], at(x, 0.012, y), null, null, 0.06); }
    // Road from the tollgate, then the tiles
    for (let i = 0; i < 9; i++) { const y = 0.62 + i * 0.9; for (let k = 0; k < 4; k++) { const x = -2.1 + k * 1.4; put(b, M.box(1.36, 0.08, 0.86), G.road[(i + k) % 2], at(x, 0.02 - low(x, y) * 0.8 - r() * 0.012, y), [0, 0, 0], null, 0.06); } if (i % 2 && wet(0, y) < 0.2) put(b, M.box(0.16, 0.02, 0.55), '#c9bda0', at(0, 0.068, y)); }
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) put(b, M.box(1.16, 0.08, 0.62), G.road[(i + k) % 2], at(-1.2 + k * 1.2, 0.02, 18.2 + i * 0.66), null, null, 0.06);
    for (let c = 0; c < C.COLS; c++) for (let q = 0; q < C.ROWS; q++) { const x = S.cellX(c), y = S.cellY(q), k = (c + q) % 2; G.slab(b, at, x, y, -low(x, y), k, G.tile[k], r); }
    G.more(b, at, r, wet);
  }

  function build(scene) {
    const canal = root.Surface.water(), flat = root.Surface.city(), W = { spin: [], rings: [], orbs: [], flags: [], solids: [], lamps: [], beams: [] }, depth = root.Surface.plainDepth(), both = root.Surface.plainDepth(); both.side = T.DoubleSide;
    const solid = (m, casts) => { m.receiveShadow = true; m.castShadow = !!casts; m.layers.enable(1); if (casts) m.layers.enable(2); W.solids.push([m, depth]); return m; }; // layer 1 is what ambient occlusion and the fog see, layer 2 what the water mirrors
    const stand = b => split(b).map((q, i) => solid(meshOf(q, flat), i));
    // Sky: a shut-off sun behind miles of smoke
    const sky = new T.Mesh(new T.SphereGeometry(300, 24, 18), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d;` + root.Surface.SMOKE + `void main(){ vec3 v = normalize(d); float h = v.y;
        vec3 edge = pow(smoke(v), vec3(1. / 2.2)), up = mix(edge, vec3(.27,.14,.15), smoothstep(0.,.30,h)); 
        vec2 q = v.xz / (h + .12); q *= 5.5; q += .5 * sin(q.yx * 1.1 + vec2(1.3, 0.)); float n = sin(q.x * 2.3 + q.y * 1.1) + sin(q.y * 2.9 - q.x * 1.3 + 2.) + .6 * sin(q.x * 5.1 + q.y * 3.7) + .4 * sin(q.y * 9.3 - q.x * 4.1); // high up the smoke is torn. You seldom see it, but the water does
        up = mix(up, mix(vec3(.13,.115,.15), vec3(.60,.50,.49), smoothstep(-.4, 1.9, n)), smoothstep(.22,.55,h));
        vec3 dn = mix(edge, vec3(.22,.16,.14), smoothstep(0.,.3,-h)); dn = mix(dn, vec3(.10,.11,.10), smoothstep(.3,.95,-h));
        float band = sin(v.y * 46. + sin(v.x * 5.) * 1.6) * .5 + .5; vec3 c = (h > 0. ? up : dn) * (1. - band * .12);
        float s = distance(v, normalize(vec3(.34,.26,-1.))); c += vec3(.85,.30,.12) * exp(-s * 5.5) * .55; c = mix(c, vec3(.07,.05,.06), smoothstep(.125,.12,s)); c += vec3(1.,.55,.28) * smoothstep(.012,.0,abs(s - .125)) * 1.9;
        gl_FragColor = vec4(c, 1.); }` }));
    sky.layers.enable(2); sky.renderOrder = -10; scene.add(sky); W.sky = sky;

    // Pools of light on the ground, added over the dark
    const glows = [], fires = [], lights = [], air = (to, x, y, z, color, r, p, more) => to.push({ x, y, z, c: new T.Color(color).convertSRGBToLinear(), r, p, ...more }), pool = (x, y, z, color, r) => glows.push([x, y, z, new T.Color(color), r]);
    for (let team = 0; team < 2; team++) {
      const b = bag(), r = seeded(31 + team * 7), s = team ? -1 : 1, at = (x, y, z) => team ? [-x, y, 2 * MID - z] : [x, y, z];
      for (const side of [-1, 1]) {
        const X = side * LANE_X, c0 = at(X, 0, Z0 + 10.6); block(b, c0[0], c0[2], 6.55, 12.1, 17, r);
        const y1 = Z0 + C.GRID_Y - 0.1, y2 = Z0 + C.GRID_Y + C.ROWS * C.CELL + 0.1; for (const e of [-1, 1]) put(b, M.box(0.16, 0.2, y2 - y1), PAL.team[team], at(X + e * 4.05, 0.03, (y1 + y2) / 2), null, null, 0, 0.6);
        // Tollgate: two concrete pylons, a gantry with signal lights, a roller door onto the dark
        for (const e of [-1, 1]) { put(b, M.box(1.1, 4.3, 1.1), '#6d6461', at(X + e * 3.25, 2.1, Z0 - 0.7)); for (let i = 0; i < 4; i++) put(b, M.box(1.14, 0.3, 1.14), i % 2 ? '#b8324a' : '#c9bda0', at(X + e * 3.25, 0.5 + i * 0.3, Z0 - 0.7)); put(b, M.box(0.5, 0.5, 0.2), '#26232a', at(X + e * 2.0, 4.55, Z0 - 0.1)); put(b, M.sph(0.17, 8, 6), '#ff4a3a', at(X + e * 2.0, 4.55, Z0 + 0.02), null, null, 0, 1); }
        put(b, M.box(8.2, 0.9, 1.3), '#4b4544', at(X, 4.6, Z0 - 0.7)); put(b, M.box(8.5, 0.16, 1.6), '#6d6461', at(X, 5.12, Z0 - 0.7)); { const g = at(X, 0.1, Z0 + 1.2); pool(g[0], 0.09, g[2], '#ff3a28', 4.2); air(lights, g[0], 1.6, g[2] - s * 0.6, '#ff3a28', 7, 1.5); }
        for (const e of [-1, 1]) { const g = at(X + e * 4.85, 0, Z0 - 0.35); put(b, M.cyl(0.4, 0.4, 0.95, 12), '#5c4c40', [g[0], 0.47, g[2]]); for (const y of [0.18, 0.5, 0.84]) put(b, M.cyl(0.43, 0.43, 0.05, 12), '#3d3a40', [g[0], y, g[2]]); put(b, M.cyl(0.35, 0.35, 0.03, 12), '#ff8a3c', [g[0], 0.95, g[2]], null, null, 0, 1); for (const k of [-0.22, 0, 0.22]) put(b, M.box(0.09, 0.14, 0.06), '#ff8a3c', [g[0] + k, 0.33, g[2] + s * (0.4 - Math.abs(k) * 0.28)], null, null, 0, 1); fires.push([g[0], 0.9, g[2], 0.85]); pool(g[0], 0.1, g[2], '#ff8436', 2.9); air(lights, g[0], 1.5, g[2], '#ff7a30', 6, 1.1, { fire: true }); }
        const door = new T.Mesh(new T.PlaneGeometry(5.5, 4.2), new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: { value: 0 }, hot: { value: 0 } },
          vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
          fragmentShader: `varying vec2 u; uniform float t, hot; void main(){ float open = hot * .82; float slat = step(.5, fract(u.y * 13.)); vec3 shut = mix(vec3(.17,.15,.16), vec3(.24,.21,.22), slat); float inside = step(u.y, open); float scan = smoothstep(.05, 0., abs(fract(u.y * 1.2 - t * .35) - .5)); 
            vec3 deep = vec3(.09,.02,.02) + vec3(.9,.16,.08) * (pow(1. - abs(u.x - .5) * 2., 2.) * .35 + scan * .6); vec3 c = mix(shut, deep, inside); c += vec3(1.9,.4,.2) * smoothstep(.05,0.,abs(u.y - open)) * hot; gl_FragColor = vec4(c, 1.); }` }));
        door.position.set(...at(X, 2.05, Z0 - 0.75)); if (team) door.rotation.y = Math.PI; door.layers.enable(1); door.layers.enable(2); W.solids.push([door, both]); scene.add(door); W.rings.push(door);
        const siren = new T.Group(), sb = bag(); put(sb, M.cyl(0.3, 0.34, 0.4, 10), '#ff4a3a', [0, 0.2, 0], null, null, 0, 1); put(sb, M.box(1.5, 0.12, 0.12), '#ff9a7a', [0, 0.25, 0], null, null, 0, 1); siren.add(meshOf(sb, flat)); siren.position.set(...at(X, 5.2, Z0 - 0.7)); siren.children[0].layers.enable(2); scene.add(siren); W.spin.push([siren, 1.6 * side, 'y']); { const g = siren.position, l = { beam: 26, turn: 0 }; air(lights, g.x, g.y + 0.25, g.z, '#ff3a28', 17, 6, l); W.beams.push([lights[lights.length - 1], 1.6 * side]); }
        // Catwalk to the lamp
        const v = new T.Vector3(), v2 = new T.Vector3(), lane = side < 0 ? 0 : 1;
        for (let i = 0; i < 15; i++) { const p = 0.1 + i * 0.0385; bridge(lane, p, 0, v); bridge(lane, p + 0.02, 0, v2); const a = Math.atan2(v2.x - v.x, v2.z - v.z); put(b, M.box(2.3, 0.1, 0.4), i % 2 ? '#6b5a4a' : '#5c4c40', at(v.x, v.y - 0.06, v.z), [0, a + (team ? Math.PI : 0), 0]); for (const e of [-1, 1]) { put(b, M.box(0.07, 0.6, 0.07), '#8f8679', at(v.x + Math.cos(a) * e * 1.14, v.y + 0.25, v.z - Math.sin(a) * e * 1.14)); put(b, M.box(0.05, 0.05, 0.5), '#8f8679', at(v.x + Math.cos(a) * e * 1.14, v.y + 0.55, v.z - Math.sin(a) * e * 1.14), [0, a + (team ? Math.PI : 0), 0]); } }
        const lx = x => X + x; wire(b, (x, y, z) => at(x, y, z), lx(-6.4), Z0 - 0.5, Z0 + 21.4); wire(b, (x, y, z) => at(x, y, z), lx(6.4), Z0 - 0.5, Z0 + 21.4);
        for (let i = 0; i < 8; i++) { const e = i % 2 ? 1 : -1; put(b, new T.IcosahedronGeometry(0.14 + r() * 0.2, 0), i % 3 ? '#6d6461' : '#4b4544', at(X + e * (4.6 + r() * 1.4), 0.06, Z0 + 1 + r() * 19), [r(), r(), r()], [1, 0.6, 1]); }
      }
      // The canal between the two roofs: a concrete trough full of rainwater
      { const z = at(0, 0, Z0 + 10.6)[2]; put(b, M.box(2.9, 0.4, 24.4), '#6d6461', [0, -1.55, z]); for (const e of [-1, 1]) put(b, M.box(2.84, 1.5, 0.3), '#5a5250', [0, -0.76, z + e * 12.0]); for (let i = 0; i < 26; i++) put(b, new T.IcosahedronGeometry(0.1 + r() * 0.16, 0), i % 3 ? '#8f8679' : '#5b4a40', [(r() - 0.5) * 2, -1.3, z + (r() - 0.5) * 23], [r(), r(), r()], [1, 0.6, 1]); for (let i = 0; i < 9; i++) put(b, M.box(0.12, 0.12, 2.2), i % 2 ? '#5c4c40' : '#3d3a40', [(r() - 0.5) * 1.5, -1.26, z + (i - 4) * 2.6], [0, (r() - 0.5) * 1.2, 0]);
        const top = new T.Mesh(new T.PlaneGeometry(2.34, 23.8).rotateX(-Math.PI / 2), canal); top.position.set(0, -0.16, z); top.renderOrder = 1; scene.add(top); }
      // The lamp tower
      const cp = at(0, 0, CORE_Z); block(b, cp[0], cp[2], 5.1, 4.9, 19, r); const tc = PAL.team[team];
      put(b, M.cyl(2.3, 2.6, 0.5, 8), '#6d6461', [cp[0], 0.25, cp[2]]); put(b, M.cyl(1.9, 2.1, 0.4, 8), tc, [cp[0], 0.68, cp[2]], null, null, 0, 0.35); put(b, M.cyl(1.6, 1.75, 0.3, 8), '#4b4544', [cp[0], 1.0, cp[2]]);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, q = [cp[0] + Math.sin(a) * 1.35, 3.1, cp[2] + Math.cos(a) * 1.35]; put(b, M.box(0.16, 4.2, 0.16), '#2c282c', q); for (const y of [1.9, 3.2, 4.5]) put(b, M.box(1.95, 0.08, 0.08), '#2c282c', [cp[0] + Math.sin(a + Math.PI / 4) * 0.95, y, cp[2] + Math.cos(a + Math.PI / 4) * 0.95], [0, a + Math.PI / 4, 0]); put(b, M.box(0.05, 1.7, 0.7), tc, [cp[0] + Math.sin(a) * 2.3, 1.7, cp[2] + Math.cos(a) * 2.3], [0, a, 0], null, 0, 0.35); put(b, M.cyl(0.05, 0.05, 2.8, 5), '#2c282c', [cp[0] + Math.sin(a) * 2.3, 1.4, cp[2] + Math.cos(a) * 2.3]); }
      put(b, M.cyl(1.75, 1.5, 0.3, 8), '#4b4544', [cp[0], 5.25, cp[2]]); put(b, M.cone(1.8, 1.1, 8), '#3a3438', [cp[0], 5.95, cp[2]]); put(b, M.cyl(0.09, 0.09, 1.0, 6), '#2c282c', [cp[0], 6.9, cp[2]]); put(b, M.sph(0.13, 7, 5), '#ff4a3a', [cp[0], 7.4, cp[2]], null, null, 0, 1);
      for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + 0.4, h = 0.4 + r() * 0.6; put(b, M.box(0.7, h, 0.6), i % 2 ? '#5b4a40' : '#4b4544', [cp[0] + Math.sin(a) * 4.0, h / 2, cp[2] + s * (Math.abs(Math.cos(a)) * 2.6 + 1.3)], [0, a, 0]); }
      scene.add(...stand(b));
      const flame = new T.Mesh(M.lathe([[0.02, -0.75], [0.5, -0.5], [0.72, -0.08], [0.6, 0.32], [0.34, 0.75], [0.12, 1.2], [0.01, 1.55]], 14), new T.ShaderMaterial({ uniforms: { t: { value: 0 }, hurt: { value: 0 }, tint: { value: new T.Color(team ? '#ff9ac0' : '#d9f0a8') } },
        vertexShader: 'varying vec3 n, e; varying float y; uniform float t; void main(){ vec3 p = position; y = p.y; float lick = (p.y + .75) * .09; p.x += sin(t * 6. + p.y * 4.) * lick; p.z += cos(t * 5. + p.y * 3.) * lick; p.y *= 1. + sin(t * 8.) * .05; vec4 q = modelViewMatrix * vec4(p, 1.); n = normalize(normalMatrix * normal); e = normalize(-q.xyz); gl_Position = projectionMatrix * q; }',
        fragmentShader: 'varying vec3 n, e; varying float y; uniform vec3 tint; uniform float hurt; void main(){ float f = pow(abs(dot(normalize(n), normalize(e))), 1.4); vec3 c = mix(tint * 1.1, vec3(1.9,1.75,1.4), f); c = mix(c, vec3(2.,.5,.3), hurt * .7); gl_FragColor = vec4(c, 1.); }' }));
      flame.position.set(cp[0], 3, cp[2]); flame.layers.enable(2); air(lights, cp[0], 3.2, cp[2], team ? '#ff7ab0' : '#c8e88a', 12, 2.2, { cage: true }); scene.add(flame); W.orbs.push(flame); pool(cp[0], 0.12, cp[2], team ? '#ff7ab0' : '#c8e88a', 8.5);
    }
    // The rest of the city: dead towers, a few windows, smoke stacks
    const far = bag(), r = seeded(77);
    for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = 42 + r() * 95, x = Math.sin(a) * d, z = MID + Math.cos(a) * d * 1.05, w = 3 + r() * 5, top = -9 + r() * 13 - (d < 60 ? 6 : 0) + (d > 95 ? 6 : 0), h = top + 34; put(far, M.box(w, h, w * (0.7 + r() * 0.6)), ['#2e272b', '#352c2f', '#282227'][i % 3], [x, top - h / 2, z], [0, r() < 0.8 ? 0 : 0.4, r() < 0.12 ? 0.12 : 0]);
      if (i % 3 === 0) put(far, M.box(w * 0.5, 2.5, w * 0.4), '#2e272b', [x + w * 0.15, top + 1.1, z]); if (i % 4 === 0) { put(far, M.cyl(0.5, 0.8, 9, 8), '#3a2c2c', [x - w * 0.2, top + 4, z]); put(far, M.cyl(0.54, 0.54, 0.3, 8), '#ff5a3a', [x - w * 0.2, top + 8.5, z], null, null, 0, 0.8); }
      for (let k = 0; k < 7; k++) if (r() < 0.55) for (const e of [-1, 1]) put(far, M.box(0.5, 0.7, 0.06), r() < 0.3 ? '#e2503a' : PAL.win, [x - w * 0.36 + r() * w * 0.72, top - 1.5 - r() * 14, z + e * w * 0.66], null, null, 0, 0.8); }
    { const m = meshOf(far, flat); m.layers.enable(1); m.layers.enable(2); W.solids.push([m, depth]); scene.add(m); }
    // Smog banks
    const n = 150, clouds = new T.InstancedMesh(new T.IcosahedronGeometry(1, 2), new T.MeshLambertMaterial({ color: '#3f3533', emissive: '#1d1716', transparent: true, opacity: 0.82 }), n), rr = seeded(5);
    W.cloud = []; for (let i = 0; i < 30; i++) { const cx = (rr() - 0.5) * 150, cz = 40 - rr() * 170, cy = -15 - rr() * 11, big = 3 + rr() * 4.4; for (let k = 0; k < 5; k++) W.cloud.push([cx + (k - 2) * big * 0.85, cy + rr() * big * 0.25, cz + (rr() - 0.5) * big, big * (1 - Math.abs(k - 2) * 0.24)]); }
    clouds.frustumCulled = false; scene.add(clouds); W.clouds = clouds; // drawn only when the real fog is not
    // Light pools: one instanced quad for all of them
    const gq = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), gg = new T.InstancedBufferGeometry(); gg.index = gq.index; gg.setAttribute('position', gq.attributes.position); gg.setAttribute('uv', gq.attributes.uv);
    const gA = new T.InstancedBufferAttribute(new Float32Array(80 * 4), 4), gC = new T.InstancedBufferAttribute(new Float32Array(80 * 3), 3); gg.setAttribute('iA', gA); gg.setAttribute('iC', gC);
    const gm = new T.Mesh(gg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: { value: 0 } },
      vertexShader: 'attribute vec4 iA; attribute vec3 iC; varying vec2 u; varying vec3 c; uniform float t; void main(){ u = uv * 2. - 1.; c = iC * (.9 + .1 * sin(t * 7. + iA.x * 3.)); gl_Position = projectionMatrix * viewMatrix * vec4(iA.xyz + position * iA.w, 1.); }',
      fragmentShader: 'varying vec2 u; varying vec3 c; void main(){ float d = max(0., 1. - length(u)); gl_FragColor = vec4(c * d * d * .22, 1.); }' })); gm.frustumCulled = false; gm.renderOrder = 2; scene.add(gm);
    // Fires: one card each, all in one draw
    const fq = new T.PlaneGeometry(1, 1), fg = new T.InstancedBufferGeometry(), fA = new T.InstancedBufferAttribute(new Float32Array(40 * 4), 4); fg.index = fq.index; fg.setAttribute('position', fq.attributes.position); fg.setAttribute('uv', fq.attributes.uv); fg.setAttribute('iA', fA);
    const fm = new T.Mesh(fg, root.Surface.fire()); fm.frustumCulled = false; fm.renderOrder = 3; fm.layers.enable(2); scene.add(fm);
    let homes = null; W.water = root.Wet.flood(scene);
    W.dress = peoples => { // peoples[i] lives on deck i
      if (homes) for (const m of homes) { scene.remove(m); m.geometry.dispose(); W.solids.splice(W.solids.findIndex(s => s[0] === m), 1); }
      const b = bag(), extra = [], flames = fires.slice(); W.lamps = lights.slice(); W.water.dress(peoples);
      peoples.forEach((who, lane) => { const v = new T.Vector3(), team = lane >> 1, at = (x, y, z) => { toWorld(lane, x, z, v); return [v.x, y, v.z]; }; lay(b, who, at, seeded(91 + lane * 13), (x, y) => W.water.depth(lane, x, y)); HOME[who](b, at, (x, y, z, color, rad) => { toWorld(lane, x, z, v); extra.push([v.x, 0.11, v.z, new T.Color(color), rad]); air(W.lamps, v.x, Math.max(0.8, y), v.z, color, rad * 1.7, 0.55); }, (x, y, z, k) => { toWorld(lane, x, z, v); flames.push([v.x, y, v.z, k]); }); });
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
  // Pump spots, five down each side of a lane.
  const millSpot = (lane, i, out) => toWorld(lane, (i % 2 ? 1 : -1) * 5.35, 7.4 + (i >> 1) * 2.45, out);

  root.World = { build, toWorld, bridge, corePos, millSpot, LANE_X, Z0, MID, CORE_Z, PAL };
})(typeof globalThis !== 'undefined' ? globalThis : this);
