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
    const ripple = lattice(67), water = grow((u, v) => { // waves in the normals, the bright net sunlight makes under them, and a soft noise for the fog
      const wu = (fbm(ripple, u, v, 4, 4, 3) - 0.5) * 0.24, wv = (fbm(h, u, v, 4, 4, 3) - 0.5) * 0.24, c = cells(k, u + wu, v + wv, 6), net = Math.pow(1 - step(0, 0.34, c[1] - c[0]), 1.6) * (0.55 + 0.45 * step(0.25, 0.7, c[0]));
      return [fbm(ripple, u, v, 7, 7, 3, 0.45), net, clamp((fbm(g, u + 0.3, v, 4, 4, 5, 0.55) - 0.5) * 1.5 + 0.5)];
    }, 6);
    return { grit, streak, hide, water };
  }

  /* ---- shader pieces shared by the city and the figures ---- */
  let U = null; // one set of uniforms for every surface
  const uniforms = () => { if (U) return U; const m = maps(); return U = { tGrit: { value: m.grit }, tStreak: { value: m.streak }, tHide: { value: m.hide }, tWater: { value: m.water }, tMirror: { value: null }, mirrorOn: { value: 0 }, under: { value: 0 }, hot: { value: 0 }, time: { value: 0 }, tAO: { value: null }, aoOn: { value: 0 }, aoRes: { value: new T.Vector2(1, 1) } }; };
  const PARS = `
    uniform sampler2D tGrit, tStreak, tHide, tAO; uniform float aoOn, hot; uniform vec2 aoRes; // hot: fire and lamps go past white, for the glow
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
  // Light that sinks in, spreads and comes back out: past the edge of the shadow, and through thin parts from behind. k says how much of it a surface lets in.
  const SINK = (k, tone, n) => `
    #if NUM_DIR_LIGHTS > 0
    { vec3 L = directionalLights[0].direction, V = normalize(vViewPosition), sunC = directionalLights[0].color * RECIPROCAL_PI; float nl = dot(${n}, L), sink = ${k};
      float soft = max(0., (nl + .55) / 1.55) - max(0., nl), thru = pow(max(0., dot(V, -normalize(L + ${n} * .4))), 3.), edge = pow(1. - abs(dot(V, ${n})), 2.);
      reflectedLight.directDiffuse += diffuseColor.rgb * ${tone} * sink * (sunC * (soft * .8 + thru * 1.3) + (ambientLightColor + sunC * .5) * edge * .3) * mix(1., ao, .6); }
    #endif`;

  // The city: static, flat shaded. aMat = (glow, metal, scatter), where metal -1 is the calm floor under the fighters
  // and scatter is for wax and leaves. Hollows in the noise hold water: they are dark, smooth and mirror the scene. The canal between the roofs shows caustics.
  function city() {
    const m = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms());
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aMat; varying vec3 vMat; varying vec3 vPo, vNo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat; vPo = position; vNo = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform mat3 normalMatrix; uniform sampler2D tWater, tMirror; uniform float mirrorOn, under, time; varying vec3 vMat; varying vec3 vNo; vec3 sW; // puddle, damp, canal\n' + PARS)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (under > .5 && vPo.y < -.02) discard; // in the mirror, nothing hangs below the roofs
          vec3 no = normalize(vNo); vec2 q = facet(no); float flatUp = step(.9, no.y);
          vec4 g = texture2D(tGrit, q * .21), m = texture2D(tStreak, q * vec2(.42, .55)), far = texture2D(tGrit, q * .037 + .31), s = mix(g, m, max(0., vMat.y));
          float metal = max(0., vMat.y), calm = max(0., -vMat.y), stain = mix(far.a, g.a, .25), wet = smoothstep(.53, .60, far.a + (g.a - .5) * .25) * flatUp * (1. - metal);
          sN = (s.xy * 2. - 1.) * mix(1., .25, wet) * mix(1., .6, calm) * smoothstep(110., 30., vViewPosition.z); sR = mix(s.b, .2, wet); sF = mix(mix(.04, .3, metal), .07, wet);
          float bay = abs(abs(vPo.z + 26.) - 25.6), canal = step(abs(vPo.x), 1.5) * step(bay, 11.9) * smoothstep(-.12, -.2, vPo.y) * step(-1.7, vPo.y);
          sW = vec3(wet * (1. - calm * .55), flatUp * (1. - metal) * smoothstep(.40, .60, stain) * (1. - calm * .6), canal); diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.75,.95,.92), vec3(.30,.62,.60), clamp(-vPo.y / 1.3, 0., 1.)), canal);
          diffuseColor.rgb *= mix(1., mix(.62 + s.a * .72, .78 + s.a * .38, calm) * mix(.78 + stain * .4, .88 + stain * .2, calm) * mix(1., mix(.72, .86, calm), wet), 1. - vMat.x);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sR;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + normalMatrix * (sT * sN.x + sB * sN.y));')
        .replace('#include <aomap_fragment>', SHADE + SINK('vMat.z', 'vec3(1.15,.8,.5)', 'normal') + `
          { // caustics: two drifting copies of the net, bright only where both agree. The sun carries it sideways on the way down.
            vec2 c = vPo.xz - vPo.y * vec2(.73, .59); float net = min(texture2D(tWater, c * .23 + time * vec2(.017, .011)).b, texture2D(tWater, c.yx * .29 - time * vec2(.013, .019)).b);
            #if NUM_DIR_LIGHTS > 0
            reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.85,1.,.86) * net * (sW.z * 4.2 + sW.x * smoothstep(.56, .7, stain) * 1.6) * directLight.color * RECIPROCAL_PI;
            #endif
          }`)
        .replace('#include <output_fragment>', `vec3 eye = normalize(vViewPosition); float fres = pow(1. - max(0., dot(normal, eye)), 4.);
          vec3 glint = skyGlint(normal, eye, sR, sF) * ao, seen = texture2D(tMirror, vec2(1. - gl_FragCoord.x / aoRes.x, gl_FragCoord.y / aoRes.y) + sN * mix(.05, .012, sW.x), mix(4., .6, sW.x)).rgb;
          outgoingLight += mix(glint, seen * (sW.x * (.62 + .60 * fres) + sW.y * (1. - sW.x) * (.07 + .45 * fres)), mirrorOn * max(sW.x, sW.y));
          outgoingLight = mix(outgoingLight, diffuseColor.rgb * (1. + hot * .7 * smoothstep(.7, 1., vMat.x)), vMat.x);\n#include <output_fragment>`);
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
        .replace('#include <aomap_fragment>', SHADE.replace('float ao = mix(1.,', 'float ao = .25 + .75 * mix(1.,') + SINK('(1. - vGl.z) * (1. - vGl.x)', 'vec3(1.35,.62,.45)', 'n0'))
        .replace('#include <output_fragment>', `vec3 v = normalize(vViewPosition); float rim = pow(1. - abs(dot(v, n0)), 2.8); // Fresnel light: surfaces seen edge on catch the burning sky behind them, or the cold smoke on the other side
          vec3 back = mix(vec3(.20,.25,.34), vec3(1.05,.50,.24), smoothstep(-.25, .65, dot(n0, normalize((viewMatrix * vec4(.45, .55, -1., 0.)).xyz))));
          outgoingLight += (diffuseColor.rgb * .45 + back * .55) * rim * mix(.6, 1., ao) + skyGlint(normal, v, sR, sF) * mix(vec3(1.), diffuseColor.rgb * 1.6, vGl.z) * ao;
          outgoingLight = mix(outgoingLight, diffuseColor.rgb * (1.15 + hot * .55 * smoothstep(.7, 1., vGl.x)), vGl.x); outgoingLight = mix(outgoingLight, vec3(1.,.97,.9), vGl.y * .42);\n#include <output_fragment>`);
    };
    return m;
  }
  const FORGE = `
          // What the metal sees: black roofs below, a band of fire along the horizon, cold smoke above, and the low sun.
          vec3 forge(vec3 n, vec3 v, float r) {
            vec3 d = (vec4(reflect(-v, n), 0.) * viewMatrix).xyz; float w = .04 + r * .55, up = d.y;
            vec3 c = mix(vec3(.05,.045,.055), vec3(.34,.33,.40), smoothstep(-w, w, up)); c = mix(c, vec3(.17,.18,.25), smoothstep(.25 - w, .95 + w, up));
            c += vec3(1.05,.50,.20) * exp(-pow((up - .06) / (.10 + r * .34), 2.)) * (.45 + .55 * smoothstep(-.5, .8, -d.z)) * (1. - r * .45);
            return c + vec3(1.5,1.1,.75) * pow(max(0., dot(d, normalize(vec3(8.,11.,6.5)))), mix(90., 5., sqrt(r))) * (1. - r * .8); }`;
  // The robots: hard metal and paint. aMt.x says what a part is made of (0 rubber, 1 paint, 2 bare steel, 3 polished), plus .4 on cut edges, where the paint chips off first.
  function robot(RIG) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms());
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + RIG + '\nvarying vec4 vGl; varying vec3 vPo, vRx, vRy;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal; vec3 rigP = position; rig(rigP, objectNormal);')
        .replace('#include <begin_vertex>', `vec3 transformed = rigP; vPo = position; vec3 ex = vec3(1.,0.,0.), ey = vec3(0.,1.,0.), tmp = position; rig(tmp, ex); tmp = position; rig(tmp, ey);
          #ifdef USE_INSTANCING
            mat3 im = mat3(instanceMatrix); ex = im * ex; ey = im * ey;
          #endif
          vRx = normalMatrix * ex; vRy = normalMatrix * ey; vGl.w = abs((modelMatrix * instanceMatrix * vec4(rigP, 1.)).z + 26.) - 15.; // how far out of the tollgate`)
        .replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = mix(vColor.rgb, iTint.rgb * color.rgb, aK.z); vGl = vec4(aK.w, iAnim.w, aMt.x, 0.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vGl; varying vec3 vRx, vRy; float sM;' + PARS + `` + FORGE)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 rx = normalize(vRx), ry = normalize(vRy), rz = cross(rx, ry), n0 = normalize(vNormal), no = vec3(dot(n0, rx), dot(n0, ry), dot(n0, rz)); vec2 q = facet(no);
          float kind = floor(vGl.z + .05), cut = step(.2, vGl.z - kind), paint = step(abs(kind - 1.), .5), steel = step(abs(kind - 2.), .5), slick = step(2.5, kind), lum = dot(diffuseColor.rgb, vec3(.33));
          vec4 st = texture2D(tStreak, q.yx * vec2(3.1, 1.7)), gr = texture2D(tGrit, q * 1.3), big = texture2D(tGrit, q * .43 + .37), fine = texture2D(tGrit, q * 4.7 + .13); // brush marks run upright, like the rain that made them
          float wear = gr.a * .45 + fine.a * .55, chip = paint * smoothstep(.0, .03, wear - mix(.74, .52, cut)), low = smoothstep(.6, 0., vPo.y), run = smoothstep(.56, .40, st.a) * smoothstep(.55, .38, big.a);
          float grime = clamp(smoothstep(.50, .34, big.a) * .20 + run * .16 + low * smoothstep(.75, .35, gr.a) * .5 + max(0., -no.y) * .3, 0., .8) * (1. - slick) * (1. - vGl.x);
          vec3 bare = mix(vec3(.52,.51,.51), vec3(.34,.18,.10), smoothstep(.46, .40, big.a) * .8);
          diffuseColor.rgb *= mix(1., .9 + (fine.a - .5) * .3 + (st.a - .5) * mix(.12, .7, steel), 1. - vGl.x); diffuseColor.rgb = mix(diffuseColor.rgb, bare, chip * .9);
          diffuseColor.rgb = mix(diffuseColor.rgb * mix(1., 1.3, paint * (1. - vGl.x)), vec3(.15,.12,.10), grime); // soot, mud and what drips down
          sM = max(max(steel * .8, chip * .7), slick * smoothstep(.2, .5, lum)) * (1. - grime * .7); sN = ((st.xy * 2. - 1.).yx * mix(.05, .3, steel) + (fine.xy * 2. - 1.) * (.10 + chip * .4) + (gr.xy * 2. - 1.) * .10) * (1. - slick);
          sR = clamp(mix(mix(mix(.95, .42, paint), .36, steel), .10, slick) + ((fine.b - .7) * .35 + grime * .45) * (1. - slick) - chip * .06, .08, 1.); sF = mix(.045, .75, sM);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sM * .75;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(rx, ry, rz) * (sT * sN.x + sB * sN.y));')
        .replace('#include <aomap_fragment>', SHADE.replace('float ao = mix(1.,', 'float ao = .15 + .85 * mix(1.,'))
        .replace('#include <output_fragment>', `vec3 v = normalize(vViewPosition); float gz = 1. - max(0., dot(v, normal)), f5 = gz * gz * gz * gz * gz, rim = pow(1. - abs(dot(v, n0)), 3.);
          vec3 F = mix(vec3(sF), diffuseColor.rgb * 1.5, sM); F += (1. - F) * f5 * (1. - sR * .7);
          vec3 back = mix(vec3(.16,.21,.30), vec3(.95,.44,.20), smoothstep(-.25, .65, dot(n0, normalize((viewMatrix * vec4(.45, .55, -1., 0.)).xyz))));
          outgoingLight += forge(normal, v, sR) * F * mix(.35, 1., ao) + back * rim * .5 * mix(.5, 1., ao);
          outgoingLight = mix(outgoingLight, diffuseColor.rgb * (1.15 + hot * 1.1), vGl.x); outgoingLight = mix(outgoingLight * (1. + vGl.y * .3), vec3(1.,.97,.9), vGl.y * .07); // a hit lights the metal up without hiding it
          outgoingLight = mix(vec3(.09,.02,.02), outgoingLight, smoothstep(-.7, .5, vGl.w)); // they come out of the dark behind the tollgate\n#include <output_fragment>`);
    };
    return m;
  }

  // The living: skin that light sinks into, woven cloth, leather, worn metal, glass, wax and wood, one class for each point (aM.x, plus .4 on cut edges).
  function living(RIG, bones) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms(), { uS: bones });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + RIG + '\nvarying vec4 vM; varying vec3 vPo, vNo, vRx, vRy;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, rigP = position; mat3 rigR; rig(rigP, objectNormal, rigR);')
        .replace('#include <begin_vertex>', `vec3 transformed = rigP; vPo = position; vNo = normal; vec3 ex = rigR[0], ey = rigR[1];
          #ifdef USE_INSTANCING
            mat3 im = mat3(instanceMatrix); ex = im * ex; ey = im * ey;
          #endif
          vRx = normalMatrix * ex; vRy = normalMatrix * ey;`)
        .replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = mix(color.rgb, iTint.rgb * color.rgb, aM.z); vM = vec4(aM.x, aM.y, iAnim.w - 2. * floor(iAnim.w * .5), 0.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vM; varying vec3 vNo, vRx, vRy; float sM, sS, sW;' + PARS + FORGE)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 rx = normalize(vRx), ry = normalize(vRy), rz = cross(rx, ry), n0 = normalize(vNormal), no = normalize(vNo); vec2 q = facet(no); float near = smoothstep(1.7, .9, vViewPosition.z);
          float kind = floor(vM.x + .05), cut = step(.2, vM.x - kind), skin = step(kind, .5), cloth = step(abs(kind - 1.), .5), hide = step(abs(kind - 2.), .5), metal = step(abs(kind - 3.), .5), glass = step(abs(kind - 4.), .5), wax = step(abs(kind - 5.), .5), wood = step(5.5, kind);
          vec4 h = texture2D(tHide, q * 2.6), g = texture2D(tGrit, q * 1.7), fine = texture2D(tGrit, q * 5.3 + .13), st = texture2D(tStreak, mix(q.yx, q, wood) * vec2(3.1, 1.5)); vec2 th = q * 330.;
          float weave = (sin(th.x) * sin(th.y)) * near * cloth, low = smoothstep(.34, .0, vPo.y), dirt = clamp(low * smoothstep(.75, .3, g.a) * .6 + smoothstep(.5, .3, g.a) * .22 * (cloth + hide + wood), 0., .8) * (1. - glass) * (1. - vM.y);
          float chip = metal * smoothstep(0., .04, g.a * .45 + fine.a * .55 - mix(.78, .56, cut));
          diffuseColor.rgb *= mix(1., .95 + (h.a - .5) * (skin * .22 + hide * .7 + cloth * .10 + wax * .2 + wood * .3) + (g.a - .5) * .34 * cloth + (st.a - .5) * (metal * .35 + wood * .9) + (fine.a - .5) * .16 + weave * .07, 1. - vM.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.60,.58,.56), chip * .7);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13,.095,.075), dirt); sM = metal * (1. - dirt * .7); sS = (skin + wax * 1.25 + cloth * .22) * (1. - vM.y);
          sN = (h.xy * 2. - 1.) * (skin * .07 + hide * .42 + wax * .06) + (g.xy * 2. - 1.) * cloth * .28 + (fine.xy * 2. - 1.) * (.10 + metal * .12) * (1. - glass) + (st.xy * 2. - 1.).yx * (metal * .16 + wood * .6) + vec2(cos(th.x), cos(th.y)) * .22 * near * cloth;
          sR = clamp(skin * .50 + cloth * .92 + hide * .42 + metal * .34 + glass * .08 + wax * .36 + wood * .7 + (fine.b - .7) * .3 * (1. - glass) + dirt * .4, .06, 1.); sF = mix(.04, .72, sM) + glass * .10; sW = glass;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sM * .7;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(rx, ry, rz) * (sT * sN.x + sB * sN.y));')
        .replace('#include <aomap_fragment>', SHADE.replace('float ao = mix(1.,', 'float ao = .2 + .8 * mix(1.,') + SINK('sS', 'vec3(1.35,.62,.45)', 'n0'))
        .replace('#include <output_fragment>', `vec3 v = normalize(vViewPosition); float gz = 1. - max(0., dot(v, normal)), f5 = gz * gz * gz * gz * gz, rim = pow(1. - abs(dot(v, n0)), 2.8);
          vec3 F = mix(vec3(sF), diffuseColor.rgb * 1.5, sM); F += (1. - F) * f5 * (1. - sR * .8);
          vec3 back = mix(vec3(.18,.23,.32), vec3(1.05,.50,.24), smoothstep(-.25, .65, dot(n0, normalize((viewMatrix * vec4(.45, .55, -1., 0.)).xyz))));
          outgoingLight += forge(normal, v, sR) * F * mix(.35, 1., ao) + (diffuseColor.rgb * .5 + back * .42) * rim * mix(.5, 1., ao) * (1. - sM * .5) + diffuseColor.rgb * sW * .22;
          outgoingLight = mix(outgoingLight, diffuseColor.rgb * (1.15 + hot * .75 * smoothstep(.7, 1., vM.y)), vM.y); outgoingLight = mix(outgoingLight * (1.14 + vM.z * .35), vec3(1.,.97,.9), vM.z * .16);\n#include <output_fragment>`);
    };
    m.customProgramCacheKey = () => rigKey(RIG);
    return m;
  }
  const rigKey = RIG => 'rig' + RIG.length; // two rigs share this code, so three.js has to tell their programs apart
  function livingDepth(RIG, bones) {
    const m = plainDepth(); m.onBeforeCompile = s => { s.uniforms.uS = bones; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + RIG).replace('#include <begin_vertex>', 'vec3 transformed = position, rigN = vec3(0.,1.,0.); mat3 rigR; rig(transformed, rigN, rigR);'); }; m.customProgramCacheKey = () => rigKey(RIG); return m;
  }
  // The canal's surface: clear when you look down into it, a mirror when you look along it.
  function water() {
    const U = uniforms(); return new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, uniforms: { tWater: U.tWater, tMirror: U.tMirror, mirrorOn: U.mirrorOn, time: U.time, aoRes: U.aoRes },
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; uniform sampler2D tWater, tMirror; uniform float mirrorOn, time; uniform vec2 aoRes;
        void main() {
          vec2 a = texture2D(tWater, w.xz * .17 + time * vec2(.012, .02)).rg + texture2D(tWater, w.zx * .31 - time * vec2(.021, .009)).rg - 1.; vec3 n = normalize(vec3(a.x * .5, 1., a.y * .5)), v = normalize(cameraPosition - w);
          float f = .24 + .76 * pow(1. - max(0., dot(n, v)), 4.); vec3 sky = mix(vec3(.16,.12,.13), vec3(.46,.24,.17), pow(1. - max(0., v.y), 2.));
          vec3 seen = mix(sky, texture2D(tMirror, vec2(1. - gl_FragCoord.x / aoRes.x, gl_FragCoord.y / aoRes.y) + a * .045).rgb, mirrorOn);
          float spark = pow(max(0., dot(n, normalize(v + vec3(.53,.73,.43)))), 220.) * 1.6;
          gl_FragColor = vec4(seen * f * 1.5 + vec3(.012,.035,.034) + vec3(1.,.78,.55) * spark, min(1., .16 + f));
        }` });
  }
  // Fire: upright cards that turn to the camera. Noise climbs through a flame shape; the core is far brighter than white, so it glows.
  function fire() {
    const U = uniforms(); return new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: T.DoubleSide, uniforms: { tWater: U.tWater, time: U.time, hot: U.hot },
      vertexShader: 'attribute vec4 iA; varying vec2 q; varying float id; void main(){ q = uv; id = fract(iA.x * 7.31 + iA.z * 3.17); vec3 r = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0])); vec3 p = iA.xyz + r * position.x * iA.w * 1.15 + vec3(0., (position.y + .5) * iA.w * 2.1, 0.); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
      fragmentShader: `varying vec2 q; varying float id; uniform sampler2D tWater; uniform float time, hot;
        void main() {
          float y = q.y, t = time * .55 + id * 9.; float n = texture2D(tWater, vec2(q.x * .22 + id, y * .2 - t * .42)).a * .6 + texture2D(tWater, vec2(q.x * .5 - id, y * .42 - t * .8)).a * .4;
          float x = (q.x - .5) * 2. + (n - .5) * 1.1 * y, w = .80 * pow(1. - y, .8) * smoothstep(-.16, .12, y); float d = 1. - abs(x) / max(w, .001) + (n - .52) * 2.2 * (.25 + y);
          float a = smoothstep(0., .34, d) * (1. - smoothstep(.72, 1., y)), core = smoothstep(.3, 1.05, d) * (1. - y * .8);
          vec3 c = mix(vec3(1.15,.20,.04), vec3(1.7,.80,.20), smoothstep(.1, .5, d * (1.15 - y * .6))); c = mix(c, vec3(2.1,1.65,.95), core); gl_FragColor = vec4(mix(min(c, 1.), c, hot) * a, a * .8);
        }` });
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
    draw(scene, cam, solids, look) { // look false: only the depth, which the fog needs too
      const r = this.r, e = cam.projectionMatrix.elements, own = solids.map(s => s[0].material), alpha = r.getClearAlpha(); r.getClearColor(this.was);
      for (const m of [this.look, this.blur]) { m.uniforms.P.value.set(e[0], e[5], e[8], e[9]); m.uniforms.nf.value.set(cam.near, cam.far); }
      for (const s of solids) s[0].material = s[1]; cam.layers.set(1);
      r.setClearColor(this.white, 1); r.setRenderTarget(this.depth); r.render(scene, cam); cam.layers.set(0); solids.forEach((s, i) => { s[0].material = own[i]; });
      if (look === false) { r.setRenderTarget(null); r.setClearColor(this.was, alpha); uniforms().aoOn.value = 0; return; }
      this.mesh.material = this.look; r.setRenderTarget(this.raw); r.render(this.scene, this.cam); this.mesh.material = this.blur; r.setRenderTarget(this.out); r.render(this.scene, this.cam);
      r.setRenderTarget(null); r.setClearColor(this.was, alpha); uniforms().tAO.value = this.out.texture; uniforms().aoOn.value = 1;
    }
    off() { uniforms().aoOn.value = 0; }
  }

  root.Surface = { maps, city, water, fire, figure, robot, living, livingDepth, figureDepth, plainDepth, Occlusion, uniforms };
})(typeof globalThis !== 'undefined' ? globalThis : this);
