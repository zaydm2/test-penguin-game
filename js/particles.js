// GPU snowfall, ground glitter, chimney smoke, embers and burst effects.
import * as THREE from 'three';
import { G } from './state.js';
import { softDot } from './textures.js';

// ---------- falling snow (entirely animated in the vertex shader) ----------
export function createSnowfall(count = 2200, area = 60, height = 26) {
  const pos = new Float32Array(count * 3);
  const rnd = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = Math.random() * area;
    pos[i * 3 + 1] = Math.random() * height;
    pos[i * 3 + 2] = Math.random() * area;
    rnd[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, center: { value: new THREE.Vector3() }, area: { value: area }, height: { value: height }, map: { value: softDot() }, intensity: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float rnd; uniform float time; uniform vec3 center; uniform float area; uniform float height;
      varying float vA;
      void main() {
        vec3 p = position;
        float speed = 0.8 + rnd * 1.2;
        p.y = mod(p.y - time * speed, height);
        p.x += sin(time * (0.5 + rnd) + rnd * 30.0) * 0.6 + time * 0.25;
        p.z += cos(time * (0.4 + rnd) + rnd * 20.0) * 0.4;
        p.xz = mod(p.xz - center.xz + area * 0.5, area) - area * 0.5 + center.xz;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = min((0.6 + rnd * 1.1) * (90.0 / -mv.z), 14.0);
        vA = smoothstep(0.0, 2.0, p.y) * smoothstep(height, height - 4.0, p.y) * smoothstep(2.0, 6.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map; uniform float intensity; varying float vA;
      void main() { vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vec3(1.0), t.a * vA * 0.9 * intensity); }`
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

// ---------- twinkling glitter on the snow ----------
export function createGlitter(count, sampler) {
  const pos = new Float32Array(count * 3);
  const rnd = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = sampler();
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    rnd[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, map: { value: softDot() } },
    vertexShader: /* glsl */`
      attribute float rnd; uniform float time; varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float tw = pow(max(sin(time * (1.0 + rnd * 2.0) + rnd * 60.0 + mv.x * 0.6), 0.0), 12.0);
        vA = tw;
        gl_PointSize = (1.0 + tw * 3.0) * (40.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map; varying float vA;
      void main() { vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vec3(1.6, 1.7, 2.0) * vA, t.a * vA); }`
  });
  return new THREE.Points(geo, mat);
}

// ---------- rising soft particles (chimney smoke / fireplace embers / steam) ----------
export class Riser {
  constructor({ count = 40, origin, color = 0xffffff, size = 1.2, life = 4, rise = 1.2, spread = 0.4, additive = false, opacity = 0.5, drift = 0.4 }) {
    this.count = count; this.origin = origin.clone(); this.life = life; this.rise = rise; this.spread = spread; this.drift = drift;
    this.ages = new Float32Array(count).map(() => Math.random() * life);
    this.seeds = new Float32Array(count * 3).map(() => Math.random() - 0.5);
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(count * 3);
    this.alpha = new Float32Array(count);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const c = new THREE.Color(color);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: softDot() }, color: { value: c }, size: { value: size }, opacity: { value: opacity } },
      vertexShader: /* glsl */`
        attribute float alpha; uniform float size; varying float vA;
        void main() { vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (1.0 + (1.0 - alpha) * 1.5) * (160.0 / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform vec3 color; uniform float opacity; varying float vA;
        void main() { vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(color, t.a * vA * opacity); }`
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
  }
  update(dt, t) {
    for (let i = 0; i < this.count; i++) {
      this.ages[i] += dt;
      if (this.ages[i] > this.life) this.ages[i] -= this.life;
      const k = this.ages[i] / this.life;
      const s = this.seeds;
      this.pos[i * 3] = this.origin.x + s[i * 3] * this.spread + k * this.drift + Math.sin(t + i) * 0.1 * k;
      this.pos[i * 3 + 1] = this.origin.y + k * this.rise * this.life;
      this.pos[i * 3 + 2] = this.origin.z + s[i * 3 + 2] * this.spread + Math.cos(t * 0.7 + i) * 0.1 * k;
      this.alpha[i] = Math.sin(k * Math.PI) * (1 - k * 0.3);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.alpha.needsUpdate = true;
  }
}

// ---------- pooled physical bursts (snowball splats, gift sparkles, confetti) ----------
export class Bursts {
  constructor(max = 400) {
    this.max = max;
    const geo = new THREE.IcosahedronGeometry(0.06, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.0 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.p = [];
    this.dummy = new THREE.Object3D();
    this.col = new THREE.Color();
    for (let i = 0; i < max; i++) {
      this.p.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s: 1 });
      this.mesh.setColorAt(i, this.col.set(0xffffff));
    }
    this.cursor = 0; this.alive = 0; this.idle = false;
    this.mesh.count = max;
    this.update(0);
  }
  emit(pos, { count = 20, color = 0xffffff, speed = 3, up = 3, life = 0.9, size = 1, glow = false, colors = null }) {
    count = Math.max(1, Math.round(count * (G.particleScale ?? 1))); // quality preset density
    this.idle = false;
    for (let n = 0; n < count; n++) {
      const i = this.cursor = (this.cursor + 1) % this.max;
      const p = this.p[i];
      const a = Math.random() * Math.PI * 2, r = Math.random() * speed;
      p.alive = true; p.x = pos.x; p.y = pos.y; p.z = pos.z; p.vx = Math.cos(a) * r; p.vz = Math.sin(a) * r; p.vy = up * (0.4 + Math.random()); p.life = life * (0.6 + Math.random() * 0.6); p.s = size * (0.6 + Math.random() * 0.8);
      p.max = p.life;
      const c = colors ? colors[n % colors.length] : color;
      this.col.set(c);
      if (glow) this.col.multiplyScalar(3);
      this.mesh.setColorAt(i, this.col);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    if (this.idle) return; // pool fully asleep: no matrix uploads at all
    const d = this.dummy;
    let any = false;
    for (let i = 0; i < this.max; i++) {
      const p = this.p[i];
      if (p.alive) {
        any = true;
        p.life -= dt;
        if (p.life <= 0) p.alive = false;
        p.vy -= 9 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      }
      d.position.set(p.x, p.y, p.z);
      d.scale.setScalar(p.alive ? p.s * Math.min(1, p.life / p.max * 2) : 0);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!any) this.idle = true; // every particle is now zero-scaled; skip until the next emit
  }
}
