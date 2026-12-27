// The eclipse in World.build is a disc on the sky sphere, not a screen-space light.
// Keep the flare behind the buildings, inside the game's existing film pass.
export function solarFlare(THREE, sky) {
  const material = new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 p;
      void main() {
        p = position.xy / 35.25;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec2 p;
      uniform float time;
      void main() {
        float r = length(p);
        float a = atan(p.y,p.x);
        float t = time * .55;
        float ray = sin(37.*a+t) * sin(93.*a-t) * sin(17.*a + 2.*t);
        float corona = exp(-abs(r-1.) * (9. + 4.*ray));
        vec2 q = mat2(-.8,-.6,.6,-.8) * p;
        float hot = length((q-vec2(1.,0.))*vec2(1.,1.6));
        float spark = .14 / (.01 + hot*hot*4.) + 4. * exp(-abs(q.y)*65.-abs(q.x-1.)*4.);
        float loop = 0.;
        for (int i=0; i<5; i++) {
          float k = float(i);
          float arc = length((q-vec2(1.,.18))*vec2(1.,1.45)) - .32 - .04*sin(t+k*.8+q.y*8.) - k*.019;
          loop += 1.3 * exp(-abs(arc + .017*sin(71.*q.y+k+t))*68.);
        }
        vec3 fire = vec3(1.,.19,.021) * (loop + .7*corona) + vec3(1.,.52,.13)*spark*(.95+.12*sin(t*3.));
        gl_FragColor = vec4(fire, smoothstep(.98,1.025,r)*(1.-smoothstep(1.52,1.85,r)));
      }`
  });
  const flare = new THREE.Mesh(new THREE.PlaneGeometry(132, 132), material);
  flare.position.set(.34, .26, -1).setLength(280);
  flare.lookAt(0, 0, 0);
  flare.renderOrder = -9;
  sky.add(flare);
  return material.uniforms.time;
}
