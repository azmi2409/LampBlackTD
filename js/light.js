/* Lampblack: how the picture is finished. The scene is drawn into a buffer that can hold light brighter than white, then:
   Mirror  draws the world upside down for the puddles and the canal,
   Fog     walks through the air from the eye to the ground and adds what the sun and the lamps light up on the way,
   Film    lets the brightest things (fire, lamps) bleed into what is around them, and maps it all to the screen with the ACES film curve. */
(function (root) {
  'use strict';
  const T = root.THREE, VERT = 'varying vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
  const cam = new T.Camera(), mesh = new T.Mesh(new T.PlaneGeometry(2, 2)), full = new T.Scene(); mesh.frustumCulled = false; full.add(mesh);
  const pass = (r, mat, to) => { mesh.material = mat; r.setRenderTarget(to); r.render(full, cam); };
  const quad = (uniforms, fragmentShader) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: VERT, fragmentShader });

  // Which number format can hold bright light here? null: this device cannot, so the game draws straight to the screen.
  function format(r) {
    const x = r.extensions, gl = r.getContext();
    if (r.capabilities.isWebGL2) return x.has('EXT_color_buffer_float') || x.has('EXT_color_buffer_half_float') ? T.HalfFloatType : null;
    if (!x.has('OES_texture_float') || !x.has('OES_texture_float_linear')) return null;
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 4, 0, gl.RGBA, gl.FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteFramebuffer(f); gl.deleteTexture(t); return ok ? T.FloatType : null;
  }

  /* ---- planar reflection: one mirror lies at roof height, and every puddle and the canal look into it ---- */
  class Mirror {
    constructor(r, type) {
      const two = r.capabilities.isWebGL2; this.r = r; this.cam = new T.PerspectiveCamera(); this.cam.layers.set(2); // layer 2 is what the water can see
      this.rt = new T.WebGLRenderTarget(4, 4, { type, minFilter: two ? T.LinearMipmapLinearFilter : T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: two }); // smaller copies give damp ground its blur
      this.none = new T.DataTexture(new Uint8Array([40, 28, 26, 255]), 1, 1); this.none.needsUpdate = true;
    }
    size(w, h) { const k = Math.min(0.5, 760 / Math.max(w, h)); this.rt.setSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))); }
    draw(scene, eye) {
      const U = root.Surface.uniforms(), c = this.cam, e = eye.matrixWorld.elements;
      // The eye reflected in y = 0. Turning it into a real camera flips left and right, so the surfaces read the picture from 1 - x.
      c.matrixWorld.fromArray([-e[0], e[1], -e[2], 0, e[4], -e[5], e[6], 0, e[8], -e[9], e[10], 0, e[12], -e[13], e[14], 1]);
      c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false; c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.near = eye.near; c.far = eye.far;
      c.projectionMatrix.copy(eye.projectionMatrix); c.projectionMatrix.elements[8] *= -1; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      const ao = U.aoOn.value; U.aoOn.value = 0; U.tMirror.value = this.none; U.mirrorOn.value = 0; U.under.value = 1;
      this.r.setRenderTarget(this.rt); this.r.render(scene, c); this.r.setRenderTarget(null);
      U.aoOn.value = ao; U.tMirror.value = this.rt.texture; U.mirrorOn.value = 1; U.under.value = 0;
    }
    off() { const U = root.Surface.uniforms(); U.mirrorOn.value = 0; U.tMirror.value = this.none; }
  }

  /* ---- volumetric fog ---- */
  const LAMPS = 8;
  class Fog {
    constructor(r, type, depth, sun, sunDir) {
      this.r = r; this.sun = sun; const rt = () => new T.WebGLRenderTarget(4, 4, { type, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false }), U = root.Surface.uniforms();
      this.raw = rt(); this.out = rt(); this.clear = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.clear.needsUpdate = true;
      const u = this.u = { tD: { value: depth }, tS: { value: null }, tW: U.tWater, sm: { value: new T.Matrix4() }, sunOn: { value: 1 }, sunDir: { value: sunDir }, P: { value: new T.Vector4() }, nf: { value: new T.Vector2() }, cw: { value: new T.Matrix4() }, t: U.time, lp: { value: Array.from({ length: LAMPS }, () => new T.Vector4()) }, lc: { value: Array.from({ length: LAMPS }, () => new T.Vector3()) } };
      const DEPTH = '#include <packing>\nvarying vec2 u; uniform sampler2D tD; uniform vec2 nf; float zAt(vec2 c) { return perspectiveDepthToViewZ(unpackRGBAToDepth(texture2D(tD, c)), nf.x, nf.y); }\n';
      this.walk = quad(u, DEPTH + `
        uniform sampler2D tS, tW; uniform mat4 sm, cw; uniform float sunOn, t; uniform vec4 P; uniform vec3 sunDir; uniform vec4 lp[${LAMPS}]; uniform vec3 lc[${LAMPS}];
        float thick(vec3 p) { // heavy in the streets, thin wisps over the roofs
          float n = texture2D(tW, p.xz * .021 + vec2(t * .004, p.y * .03)).a * .62 + texture2D(tW, p.zx * .057 - vec2(p.y * .06, t * .009)).a * .38;
          float h = p.y > 0. ? .020 * exp(-p.y * .6) : .020 + .0040 * min(-p.y, 16.); return h * (.25 + 1.75 * smoothstep(.36, .66, n)); }
        float lit(vec3 p) { vec3 c = (sm * vec4(p, 1.)).xyz; vec2 e = abs(c.xy - .5); if (max(e.x, e.y) > .495 || c.z > 1.) return 1.; return step(c.z, unpackRGBAToDepth(texture2D(tS, c.xy)) + .002); }
        void main() {
          float z = zAt(u); vec2 n = u * 2. - 1.; vec3 ray = vec3((n + P.zw) / P.xy, -1.); float far = min(-z, 150.) * length(ray); ray = normalize(ray); vec3 o = cw[3].xyz, d = mat3(cw) * ray;
          float a = 0., b = far; const float TOP = 7.5, LOW = -25.; // only the layer that holds fog is walked
          float k1 = (TOP - o.y) / d.y, k2 = (LOW - o.y) / d.y; a = max(0., min(k1, k2)); b = min(b, max(k1, k2)); if (abs(d.y) < .0001) { a = 0.; b = far; }
          vec3 sum = vec3(0.); float left = 1.;
          if (b > a) {
            vec2 c = floor(mod(gl_FragCoord.xy, 4.)); float j = (mod(c.x * 4. + c.y * 7. + c.x * c.y, 16.) + .5) / 16., s = (b - a) / 18.;
            float ph = .72 + .5 * pow(max(0., dot(d, normalize(vec3(.34, .26, -1.)))), 6.); // the glow behind the dead sun shines through
            for (int i = 0; i < 18; i++) {
              vec3 p = o + d * (a + (float(i) + j) * s); float th = thick(p); vec3 l = vec3(.048, .024, .022) * (p.y < 0. ? max(.3, 1. + p.y * .06) : 1.) + vec3(.40, .180, .095) * ph * mix(1., lit(p), sunOn) * smoothstep(-9., 1., p.y);
              for (int k = 0; k < ${LAMPS}; k++) { vec3 q = p - lp[k].xyz; float r = dot(q, q), w = max(0., 1. - r / (lp[k].w * lp[k].w)); l += lc[k] * w * w / (.35 + r * .5); }
              float keep = exp(-th * s); sum += l * left * (1. - keep); left *= keep;
            }
          }
          gl_FragColor = vec4(sum, left);
        }`);
      this.blur = quad({ tD: u.tD, nf: u.nf, tA: { value: this.raw.texture }, px: { value: new T.Vector2() } }, DEPTH + `
        uniform sampler2D tA; uniform vec2 px;
        void main() { float z = zAt(u), w = 0.; vec4 s = vec4(0.); for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec2 c = u + (vec2(float(x), float(y)) - 1.5) * px; float k = max(.002, 1. - abs(zAt(c) - z) * .5); s += texture2D(tA, c) * k; w += k; } gl_FragColor = s / w; }`);
    }
    size(w, h) { this.raw.setSize(w, h); this.out.setSize(w, h); this.blur.uniforms.px.value.set(1 / w, 1 / h); }
    draw(eye, lamps, focus) {
      const u = this.u, e = eye.projectionMatrix.elements, s = this.sun.shadow; u.P.value.set(e[0], e[5], e[8], e[9]); u.nf.value.set(eye.near, eye.far); u.cw.value.copy(eye.matrixWorld);
      u.sunOn.value = s.map && this.sun.castShadow ? 1 : 0; u.tS.value = s.map ? s.map.texture : this.clear; u.sm.value.copy(s.matrix);
      const near = lamps.map(l => [(l.x - focus.x) ** 2 + (l.z - focus.z) ** 2, l]).sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < LAMPS; i++) { const l = near[i] && near[i][1]; if (l) { u.lp.value[i].set(l.x, l.y, l.z, l.r); u.lc.value[i].set(l.c.r, l.c.g, l.c.b).multiplyScalar(l.p); } else { u.lp.value[i].set(0, -999, 0, 1); u.lc.value[i].set(0, 0, 0); } }
      pass(this.r, this.walk, this.raw); pass(this.r, this.blur, this.out);
    }
  }

  /* ---- glow and film curve ---- */
  const STEPS = 6;
  class Film {
    constructor(r, type) {
      this.r = r; this.type = type; this.scene = new T.WebGLRenderTarget(4, 4, { type, samples: 4, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
      const rt = () => new T.WebGLRenderTarget(4, 4, { type, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false }); this.down = Array.from({ length: STEPS }, rt); this.up = Array.from({ length: STEPS - 1 }, rt);
      const src = () => ({ tA: { value: null }, px: { value: new T.Vector2() } }), H = 'varying vec2 u; uniform sampler2D tA; uniform vec2 px;\n';
      // Keep only what is brighter than white. Averaging by brightness stops single sparkling pixels from flickering.
      this.first = quad(src(), H + `vec4 g(vec2 o) { vec3 c = pow(clamp(texture2D(tA, u + o * px).rgb, 0., 6.), vec3(2.2)); float m = max(c.r, max(c.g, c.b)), k = max(0., m - 1.) ; c *= k / max(m, .0001); return vec4(c, 1.) / (1. + m); }
        void main() { vec4 s = g(vec2(0.)) * 2. + g(vec2(1.2, .4)) + g(vec2(-.4, 1.2)) + g(vec2(-1.2, -.4)) + g(vec2(.4, -1.2)); gl_FragColor = vec4(s.rgb / s.a, 1.); }`);
      this.half = quad(src(), H + `void main() { vec3 s = texture2D(tA, u).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1. : 1., i == 0 || i == 2 ? -1. : 1.); s += texture2D(tA, u + o * px).rgb; } gl_FragColor = vec4(s / 8., 1.); }`);
      this.grow = quad(Object.assign(src(), { tB: { value: null }, w: { value: 1 } }), H + `uniform sampler2D tB; uniform float w; void main() { vec3 s = vec3(0.);
        for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { float k = (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); s += texture2D(tA, u + vec2(float(x), float(y)) * px).rgb * k; } gl_FragColor = vec4(texture2D(tB, u).rgb + s / 16. * w, 1.); }`);
      this.none = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.none.needsUpdate = true;
      this.last = quad({ tA: { value: this.scene.texture }, tF: { value: this.none }, tG: { value: this.up[0].texture }, glow: { value: 0.16 }, exposure: { value: 0.8 } }, `varying vec2 u; uniform sampler2D tA, tF, tG; uniform float glow, exposure;
        vec3 fit(vec3 v) { return (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081); }
        vec3 aces(vec3 c) { // the ACES reference look, in Stephen Hill's short form
          c = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * c; c = fit(c);
          return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.); }
        void main() {
          vec3 c = pow(max(texture2D(tA, u).rgb, 0.), vec3(2.2)); vec4 f = texture2D(tF, u); c = c * f.a + f.rgb + texture2D(tG, u).rgb * glow;
          c = pow(aces(c * exposure / .6), vec3(1. / 2.2)); c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; // a grain too fine to see hides color steps in the smoke
          gl_FragColor = vec4(c, 1.);
        }`);
    }
    size(w, h) {
      this.scene.setSize(Math.round(w), Math.round(h)); let k = Math.min(0.5, 800 / Math.max(w, h));
      for (let i = 0; i < STEPS; i++, k /= 2) { const a = Math.max(2, Math.round(w * k)), b = Math.max(2, Math.round(h * k)); this.down[i].setSize(a, b); if (i < STEPS - 1) this.up[i].setSize(a, b); }
    }
    draw(fog) {
      const r = this.r, go = (m, from, to, px) => { m.uniforms.tA.value = from.texture; m.uniforms.px.value.set(1 / px.width, 1 / px.height); pass(r, m, to); };
      go(this.first, this.scene, this.down[0], this.down[0]); for (let i = 1; i < STEPS; i++) go(this.half, this.down[i - 1], this.down[i], this.down[i - 1]);
      for (let i = STEPS - 2; i >= 0; i--) { const s = i === STEPS - 2 ? this.down[i + 1] : this.up[i + 1]; this.grow.uniforms.tB.value = this.down[i].texture; go(this.grow, s, this.up[i], s); }
      this.last.uniforms.tF.value = fog ? fog.texture : this.none; pass(r, this.last, null);
    }
  }

  root.Light = { format, Mirror, Fog, Film };
})(typeof globalThis !== 'undefined' ? globalThis : this);
