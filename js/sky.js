// Gradient twilight sky with stars, aurora and moon + matching reflection environment.
import * as THREE from 'three';

const skyVert = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * p;
    gl_Position.z = gl_Position.w; // keep at far plane
  }`;

const skyFrag = /* glsl */`
  uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 glow;
  uniform vec3 sunDir; uniform float time; uniform float stars; uniform float aurora;
  varying vec3 vDir;
  float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.22, y));
    col = mix(col, top, smoothstep(0.2, 0.75, y));
    // warm glow around the low sun
    float s = max(dot(d, normalize(sunDir)), 0.0);
    col += glow * pow(s, 6.0) * 0.9 + glow * pow(s, 60.0) * 1.5;
    // stars
    if (stars > 0.0) {
      vec2 sp = d.xz / (d.y + 0.35) * 160.0;
      float st = step(0.985, h(floor(sp)));
      float tw = 0.6 + 0.4 * sin(time * 3.0 + h(floor(sp) + 3.0) * 40.0);
      col += vec3(st * tw) * smoothstep(0.15, 0.6, y) * stars;
    }
    // aurora ribbons
    if (aurora > 0.0) {
      vec2 ap = d.xz / (d.y + 0.25);
      float band = n(vec2(ap.x * 1.6 + time * 0.05, ap.y * 0.4)) ;
      float wave = sin(ap.x * 2.5 + time * 0.25 + band * 4.0) * 0.5 + 0.5;
      float a = smoothstep(0.55, 1.0, wave) * smoothstep(0.08, 0.35, y) * (1.0 - smoothstep(0.55, 0.9, y));
      float streak = n(vec2(ap.x * 30.0, time * 0.3)) * 0.6 + 0.4;
      vec3 ac = mix(vec3(0.15, 1.0, 0.6), vec3(0.6, 0.3, 1.0), smoothstep(0.2, 0.6, y));
      col += ac * a * streak * aurora;
    }
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export const SKY_PRESETS = {
  dusk: { top: 0x1a2c66, mid: 0x5f78c9, horizon: 0xf7b9a4, glow: 0xffb070, stars: 0.6, aurora: 0.35, fog: 0xc8b8d8 },
  night: { top: 0x070d26, mid: 0x1b2f6e, horizon: 0x5f6fb3, glow: 0x7a8cff, stars: 1.0, aurora: 1.0, fog: 0x3b4a85 }
};

export function createSky(sunDir) {
  const uniforms = {
    top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    glow: { value: new THREE.Color() }, sunDir: { value: sunDir.clone() }, time: { value: 0 },
    stars: { value: 0.6 }, aurora: { value: 0.4 }
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  // Moon (blooms nicely)
  const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.1, 1.9), fog: false }));
  moon.position.set(-140, 120, -260);
  mesh.add(moon);

  return {
    mesh, uniforms, moon,
    apply(preset) {
      const p = SKY_PRESETS[preset];
      uniforms.top.value.set(p.top); uniforms.mid.value.set(p.mid); uniforms.horizon.value.set(p.horizon);
      uniforms.glow.value.set(p.glow); uniforms.stars.value = p.stars; uniforms.aurora.value = p.aurora;
    }
  };
}

// Bakes the sky (plus a few warm "lamp" blobs) into a prefiltered reflection map,
// which is what gives ornaments, eyes and ice their glossy ray-traced look.
export function buildEnvironment(renderer, preset) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const sky = createSky(new THREE.Vector3(0.6, 0.12, 0.4));
  sky.apply(preset);
  sky.uniforms.stars.value = 0; sky.uniforms.aurora.value = 0;
  sky.mesh.material.fragmentShader = sky.mesh.material.fragmentShader
    .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '');
  sky.mesh.scale.setScalar(0.1);
  envScene.add(sky.mesh);
  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.6, 1.6) });
  [[12, 3, 8], [-14, 4, -5], [3, 2, -15], [-6, 2, 14]].forEach(([x, y, z]) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 8), warm);
    b.position.set(x, y, z); envScene.add(b);
  });
  const snow = new THREE.Mesh(new THREE.CircleGeometry(30, 32), new THREE.MeshBasicMaterial({ color: 0xb8c4e8 }));
  snow.rotation.x = -Math.PI / 2; snow.position.y = -2;
  envScene.add(snow);
  const rt = pmrem.fromScene(envScene, 0.02);
  pmrem.dispose();
  return rt.texture;
}
