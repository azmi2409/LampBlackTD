/* Lampblack: what things are made of. Three tiling maps are grown from noise when the game starts (no image files):
   grit for concrete and asphalt, streak for metal and planks, hide for skin and cloth.
   Each map packs a normal map in RG, a roughness map in B and a tone map in A. */
(function (root) {
  'use strict';
  const T = root.THREE, SIZE = 256;

  /* ---- noise that repeats: a lattice of random values, wrapped at `n` cells ---- */
  function lattice(seed) { let t = seed * 9301 + 49297; const a = new Float32Array(4096); for (let i = 0; i < 4096; i++) { t = (t * 16807) % 2147483647; a[i] = t / 2147483647; } return (x, y) => a[(x * 73 + y * 1619 + (x * y & 255) * 31) & 4095]; }
  const ease = t => t * t * t * (t * (t * 6 - 15) + 10), mod = (a, n) => ((a % n) + n) % n;
  function value(h, u, v, nx, ny) { const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y), a = ease(x - i), b = ease(y - j), i0 = mod(i, nx), i1 = mod(i + 1, nx), j0 = mod(j, ny), j1 = mod(j + 1, ny); const p = h(i0, j0), q = h(i1, j0), r = h(i0, j1), s = h(i1, j1); return (p + (q - p) * a) * (1 - b) + (r + (s - r) * a) * b; }
  function fbm(h, u, v, nx, ny, oct, gain) { let s = 0, w = 1, all = 0; for (let o = 0; o < oct; o++) { s += value(h, u + o * 0.37, v + o * 0.19, nx << o, ny << o) * w; all += w; w *= gain || 0.5; } return s / all; }
  function cells(h, u, v, n) { // distance to the nearest and second nearest point: pebbles, pores, cracks
    const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9;
    for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const cx = mod(i + dx, n), cy = mod(j + dy, n), px = i + dx + h(cx, cy) - x, py = j + dy + h(cy + 37, cx + 11) - y, d = Math.sqrt(px * px + py * py); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    return [a, b];
  }
  const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v, step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };

  // at(u, v) gives [height, roughness, tone], each 0 to 1. Slopes of the height become the normal map.
  function grow(at, bump) {
    const n = SIZE, H = new Float32Array(n * n), out = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = y * n + x, s = at(x / n, y / n); H[k] = s[0]; out[k * 4 + 2] = clamp(s[1]) * 255; out[k * 4 + 3] = clamp(s[2]) * 255; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = (H[y * n + (x + 1) % n] - H[y * n + (x + n - 1) % n]) * bump, dy = (H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]) * bump, l = 1 / Math.sqrt(dx * dx + dy * dy + 1), k = (y * n + x) * 4;
      out[k] = (0.5 - dx * l * 0.5) * 255; out[k + 1] = (0.5 - dy * l * 0.5) * 255;
    }
    const t = new T.DataTexture(out, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  }
  function maps() {
    const h = lattice(11), g = lattice(23), k = lattice(41);
    const grit = grow((u, v) => { // poured concrete: soft swells, grain, pits and a few cracks
      const swell = fbm(h, u, v, 4, 4, 4), grain = fbm(g, u, v, 32, 32, 3, 0.7), c = cells(k, u, v, 14), pit = 1 - step(0.08, 0.2, c[0]);
      const w = fbm(g, u, v, 5, 5, 3) * 0.16, e = cells(h, u + w, v + w * 0.7, 3), crack = (1 - step(0.0, 0.035, e[1] - e[0])) * step(0.42, 0.6, swell);
      return [swell * 0.7 + grain * 0.32 - pit * 0.14 - crack * 0.5, 0.66 + grain * 0.3 + crack * 0.2 - swell * 0.14, 0.5 + (swell - 0.5) * 0.7 + (grain - 0.5) * 0.3 - pit * 0.08 - crack * 0.34];
    }, 3);
    const streak = grow((u, v) => { // brushed and worn: long lines, dents and rust
      const line = fbm(g, u, v, 3, 64, 2, 0.6), dent = fbm(h, u, v, 5, 5, 3), rust = step(0.52, 0.68, fbm(k, u, v, 6, 6, 4)), nick = step(0.8, 0.9, value(h, u, v, 7, 120));
      return [line * 0.3 + dent * 0.6 + rust * 0.12 - nick * 0.16, 0.34 + line * 0.18 + rust * 0.4 - nick * 0.12, 0.52 + (line - 0.5) * 0.35 - rust * 0.24 + nick * 0.22 + (dent - 0.5) * 0.25];
    }, 3);
    const hide = grow((u, v) => { // creased skin and rough cloth
      const c = cells(k, u, v, 20), crease = 1 - step(0.02, 0.26, c[1] - c[0]), soft = fbm(h, u, v, 5, 5, 4), weave = value(g, u, v, 64, 64);
      return [soft * 0.5 - crease * 0.28 + weave * 0.12, 0.5 + crease * 0.28 + (soft - 0.5) * 0.5, 0.52 + (soft - 0.5) * 0.6 - crease * 0.16];
    }, 4);
    return { grit, streak, hide };
  }

  /* ---- shader pieces shared by the city and the figures ---- */
  let U = null; // one set of uniforms for every surface
  const uniforms = () => { if (U) return U; const m = maps(); return U = { tGrit: { value: m.grit }, tStreak: { value: m.streak }, tHide: { value: m.hide }, tAO: { value: null }, aoOn: { value: 0 }, aoRes: { value: new T.Vector2(1, 1) } }; };
  const PARS = `
    uniform sampler2D tGrit, tStreak, tHide, tAO; uniform float aoOn; uniform vec2 aoRes;
    varying vec3 vPo; vec3 sT, sB; vec2 sN; float sR, sF; // tangents, slope, roughness, mirror strength
    vec2 facet(vec3 n) { // lay the map on the side of the shape that faces most this way
      vec3 a = abs(n); float y = step(max(a.x, a.z), a.y), x = (1. - y) * step(a.z, a.x), z = 1. - x - y;
      sT = vec3(y + z, 0., x); sB = vec3(0., x + z, y); return vec2(dot(vPo, sT), dot(vPo, sB)); }
    // The smoke-lit sky, blurred by roughness, so smooth places catch the glow.
    vec3 skyGlint(vec3 n, vec3 v, float r, float f0) {
      vec3 d = (vec4(reflect(-v, n), 0.) * viewMatrix).xyz; float up = d.y, s = 1. - r;
      vec3 c = mix(vec3(.62,.34,.24), vec3(.30,.22,.27), smoothstep(0., .9, up)); c = mix(vec3(.16,.12,.12), c, smoothstep(-.35, .2, up)); c += vec3(.9,.5,.3) * pow(max(0., dot(d, normalize(vec3(.34,.5,-.8)))), 8.);
      float f = f0 + (1. - f0) * pow(1. - max(0., dot(n, v)), 5.); return c * f * s * s; }`;
  const SHADE = `
    float ao = mix(1., texture2D(tAO, gl_FragCoord.xy / aoRes).r, aoOn);
    reflectedLight.indirectDiffuse *= ao; reflectedLight.directDiffuse *= mix(1., ao, .4); reflectedLight.directSpecular *= ao;`;

  // The city: static, flat shaded. aMat = (glow, metal), where metal -1 is the calm floor under the fighters.
  function city() {
    const m = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms());
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aMat; varying vec2 vMat; varying vec3 vPo, vNo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat; vPo = position; vNo = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform mat3 normalMatrix; varying vec2 vMat; varying vec3 vNo;' + PARS)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 no = normalize(vNo); vec2 q = facet(no); float flatUp = step(.9, no.y);
          vec4 g = texture2D(tGrit, q * .21), m = texture2D(tStreak, q * vec2(.42, .55)), far = texture2D(tGrit, q * .037 + .31), s = mix(g, m, max(0., vMat.y));
          float metal = max(0., vMat.y), calm = max(0., -vMat.y), stain = mix(far.a, g.a, .25), wet = smoothstep(.56, .66, far.a + (g.a - .5) * .25) * flatUp * (1. - metal);
          sN = (s.xy * 2. - 1.) * mix(1., .25, wet) * mix(1., .6, calm) * smoothstep(110., 30., vViewPosition.z); sR = mix(s.b, .2, wet); sF = mix(mix(.04, .3, metal), .07, wet);
          diffuseColor.rgb *= mix(1., mix(.62 + s.a * .72, .78 + s.a * .38, calm) * mix(.78 + stain * .4, .88 + stain * .2, calm) * mix(1., mix(.72, .86, calm), wet), 1. - vMat.x);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sR;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + normalMatrix * (sT * sN.x + sB * sN.y));')
        .replace('#include <aomap_fragment>', SHADE)
        .replace('#include <output_fragment>', 'outgoingLight += skyGlint(normal, normalize(vViewPosition), sR, sF) * ao; outgoingLight = mix(outgoingLight, diffuseColor.rgb, vMat.x);\n#include <output_fragment>');
    };
    return m;
  }

  // The figures: they bend and swing, so the map is laid on the pose they were built in and turned with each part.
  function figure(RIG) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms());
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + RIG + '\nattribute float aMt; varying vec3 vGl, vPo, vRx, vRy;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal; vec3 rigP = position; rig(rigP, objectNormal);')
        .replace('#include <begin_vertex>', `vec3 transformed = rigP; vPo = position; vec3 ex = vec3(1.,0.,0.), ey = vec3(0.,1.,0.), tmp = position; rig(tmp, ex); tmp = position; rig(tmp, ey);
          #ifdef USE_INSTANCING
            mat3 im = mat3(instanceMatrix); ex = im * ex; ey = im * ey;
          #endif
          vRx = normalMatrix * ex; vRy = normalMatrix * ey;`)
        .replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = mix(vColor.rgb, iTint.rgb * color.rgb, aK.z); vGl = vec3(aK.w, iAnim.w, aMt);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGl, vRx, vRy;' + PARS)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 rx = normalize(vRx), ry = normalize(vRy), rz = cross(rx, ry), n0 = normalize(vNormal);
          vec2 q = facet(vec3(dot(n0, rx), dot(n0, ry), dot(n0, rz)));
          vec4 s = mix(texture2D(tHide, q * 1.15), texture2D(tStreak, q * vec2(.9, 1.2)), vGl.z);
          sN = (s.xy * 2. - 1.) * .9; sR = s.b; sF = mix(.045, .42, vGl.z);
          diffuseColor.rgb *= mix(1., .68 + s.a * .64, 1. - vGl.x);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sR;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(rx, ry, rz) * (sT * sN.x + sB * sN.y));')
        .replace('#include <aomap_fragment>', SHADE.replace('float ao = mix(1.,', 'float ao = .25 + .75 * mix(1.,'))
        .replace('#include <output_fragment>', `vec3 v = normalize(vViewPosition); float rim = pow(1. - abs(dot(v, n0)), 2.6);
          outgoingLight += (diffuseColor.rgb * .5 + vec3(.16,.17,.19)) * rim + skyGlint(normal, v, sR, sF) * mix(vec3(1.), diffuseColor.rgb * 1.6, vGl.z) * ao;
          outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.15, vGl.x); outgoingLight = mix(outgoingLight, vec3(1.,.97,.9), vGl.y * .42);\n#include <output_fragment>`);
    };
    return m;
  }
  // Depth only, for the shadow map and for ambient occlusion. Figures need their own so shadows walk and swing with them.
  const plainDepth = () => new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  function figureDepth(RIG) {
    const m = plainDepth(); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + RIG).replace('#include <begin_vertex>', 'vec3 transformed = position, rigN = vec3(0.,1.,0.); rig(transformed, rigN);'); }; return m;
  }

  /* ---- ambient occlusion: draw depth small, look around each point for things close by, blur, and hand it to the surfaces ---- */
  class Occlusion {
    constructor(r) {
      this.r = r; const rt = (f) => new T.WebGLRenderTarget(4, 4, { minFilter: f, magFilter: f, generateMipmaps: false, depthBuffer: f === T.NearestFilter });
      this.depth = rt(T.NearestFilter); this.raw = rt(T.NearestFilter); this.out = rt(T.LinearFilter); this.raw.depthBuffer = false;
      const quad = f => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tD: { value: this.depth.texture }, tA: { value: this.raw.texture }, px: { value: new T.Vector2() }, P: { value: new T.Vector4() }, nf: { value: new T.Vector2() } }, vertexShader: 'varying vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `#include <packing>
        varying vec2 u; uniform sampler2D tD, tA; uniform vec2 px, nf; uniform vec4 P;
        float zAt(vec2 c) { return perspectiveDepthToViewZ(unpackRGBAToDepth(texture2D(tD, c)), nf.x, nf.y); }
        vec3 at(vec2 c) { float z = zAt(c); vec2 n = c * 2. - 1.; return vec3((-z * n - P.zw * z) / P.xy, z); }` + f });
      this.look = quad(`
        void main() {
          vec3 p = at(u); if (p.z < -150.) { gl_FragColor = vec4(1.); return; }
          vec3 l = p - at(u - vec2(px.x, 0.)), r = at(u + vec2(px.x, 0.)) - p, d = p - at(u - vec2(0., px.y)), t = at(u + vec2(0., px.y)) - p;
          vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(t.z) ? d : t));
          vec2 c = floor(mod(gl_FragCoord.xy, 4.)); float turn = (mod(c.x * 4. + c.y * 7. + c.x * c.y, 16.) + .5) / 16. * 6.2832, sum = 0.;
          const float R = 1.4; vec2 reach = R * P.xy * .5 / -p.z;
          for (int i = 0; i < 12; i++) { float k = (float(i) + .5) / 12., a = turn + float(i) * 2.4; vec3 v = at(u + vec2(cos(a), sin(a)) * reach * k) - p; float dd = dot(v, v), f = max(0., 1. - dd / (R * R)); sum += f * f * max(0., dot(v, n) - .012 - .0012 * -p.z) / (dd + .03); }
          gl_FragColor = vec4(vec3(max(.22, 1. - sum * .27)), 1.);
        }`);
      this.blur = quad(`
        void main() { float z = zAt(u), s = 0., w = 0.; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec2 c = u + (vec2(float(x), float(y)) - 1.5) * px; float k = max(.001, 1. - abs(zAt(c) - z) * 1.4); s += texture2D(tA, c).r * k; w += k; } float a = s / w; gl_FragColor = vec4(vec3(a), 1.); }`);
      this.cam = new T.Camera(); this.mesh = new T.Mesh(new T.PlaneGeometry(2, 2), this.look); this.mesh.frustumCulled = false; this.scene = new T.Scene(); this.scene.add(this.mesh); this.white = new T.Color(1, 1, 1); this.was = new T.Color();
    }
    size(w, h) { const k = Math.min(0.5, 860 / Math.max(w, h)), a = Math.max(2, Math.round(w * k)), b = Math.max(2, Math.round(h * k)); for (const t of [this.depth, this.raw, this.out]) t.setSize(a, b); for (const m of [this.look, this.blur]) m.uniforms.px.value.set(1 / a, 1 / b); uniforms().aoRes.value.set(w, h); }
    // solids: [mesh, depth material] pairs that sit on layer 1
    draw(scene, cam, solids) {
      const r = this.r, e = cam.projectionMatrix.elements, own = solids.map(s => s[0].material), alpha = r.getClearAlpha(); r.getClearColor(this.was);
      for (const m of [this.look, this.blur]) { m.uniforms.P.value.set(e[0], e[5], e[8], e[9]); m.uniforms.nf.value.set(cam.near, cam.far); }
      for (const s of solids) s[0].material = s[1]; cam.layers.set(1);
      r.setClearColor(this.white, 1); r.setRenderTarget(this.depth); r.render(scene, cam); cam.layers.set(0); solids.forEach((s, i) => { s[0].material = own[i]; });
      this.mesh.material = this.look; r.setRenderTarget(this.raw); r.render(this.scene, this.cam); this.mesh.material = this.blur; r.setRenderTarget(this.out); r.render(this.scene, this.cam);
      r.setRenderTarget(null); r.setClearColor(this.was, alpha); uniforms().tAO.value = this.out.texture; uniforms().aoOn.value = 1;
    }
    off() { uniforms().aoOn.value = 0; }
  }

  root.Surface = { maps, city, figure, figureDepth, plainDepth, Occlusion, uniforms };
})(typeof globalThis !== 'undefined' ? globalThis : this);
