// Game feel: walking, belly-sliding, scarf-gliding, katamari snowball rolling, squash & stretch
// springs, persistent snow trails and the Snowpuff pet's little brain.
import * as THREE from 'three';
import { G } from './state.js';
import { GRAVITY, JUMP_V, STEP, supportAt, slopeAt, groundAt, resolveCollisions, moveWithTerrain, placeOnSupport } from './physics.js';
import { surfaceAt, terrainHeight, chuteInfo, killY } from './world.js';
import { Audio } from './audio.js';
import { MB } from './materials.js';

const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const perks = () => (G.save && G.save.perks) || {};
export const WALK_SPEED = 5.6;

// ------------------------------------------------------------------ persistent trail decals
// One instanced quad per mark, oriented to the ground normal, fading out over `life` seconds.
export class Decals {
  constructor(max, { color = 0x8fa8d6, opacity = 0.4, life = 45, shape = 'oval' } = {}) {
    this.max = max; this.i = 0; this.life = life;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    this.off = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.nrm = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(0), 3);
    // rot, sx, sz, birth. Empty slots must have zero size: they used to be (-1e5, -1e5, -1e5, -1e5), i.e. an
    // invisible 100 km quad each, thousands of full-screen transparent layers per frame.
    this.par = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.clearPar();
    [this.off, this.nrm, this.par].forEach(a => a.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('iOff', this.off); geo.setAttribute('iNrm', this.nrm); geo.setAttribute('iPar', this.par);
    this.used = 0; geo.instanceCount = 0; // only draw slots that have ever held a mark
    this.geo = geo;
    this.uniforms = { time: { value: 0 }, life: { value: life }, color: { value: new THREE.Color(color) }, opacity: { value: opacity } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: `
        attribute vec3 iOff; attribute vec3 iNrm; attribute vec4 iPar; uniform float time; uniform float life;
        varying vec2 vUv; varying float vA;
        void main() {
          vUv = uv;
          vec3 n = normalize(iNrm + vec3(0.0, 1e-4, 0.0));
          vec3 f = vec3(sin(iPar.x), 0.0, cos(iPar.x)); f = normalize(f - n * dot(f, n));
          vec3 s = cross(n, f);
          vec3 p = iOff + s * position.x * iPar.y + f * position.z * iPar.z + n * 0.03;
          float age = time - iPar.w;
          vA = clamp(1.0 - age / life, 0.0, 1.0) * step(0.0, age);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // faded out: no pixels at all
        }`,
      fragmentShader: `
        uniform vec3 color; uniform float opacity; varying vec2 vUv; varying float vA;
        void main() {
          vec2 q = vUv * 2.0 - 1.0;
          float a = ${shape === 'oval' ? '1.0 - smoothstep(0.55, 1.0, length(q))' : '(1.0 - smoothstep(0.7, 1.0, abs(q.x))) * (1.0 - smoothstep(0.85, 1.0, abs(q.y)))'};
          gl_FragColor = vec4(color, a * opacity * vA);
          #include <colorspace_fragment>
        }`
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  add(x, y, z, rot, sx, sz, n) {
    const i = this.i; this.i = (this.i + 1) % this.max;
    this.off.setXYZ(i, x, y, z);
    this.nrm.setXYZ(i, n ? n.x : 0, n ? n.y : 1, n ? n.z : 0);
    this.par.setXYZW(i, rot, sx, sz, this.uniforms.time.value);
    this.off.needsUpdate = this.nrm.needsUpdate = this.par.needsUpdate = true;
    if (this.used < this.max) this.geo.instanceCount = ++this.used;
  }
  clearPar() { const a = this.par.array; for (let i = 0; i < this.max; i++) { a[i * 4] = 0; a[i * 4 + 1] = 0; a[i * 4 + 2] = 0; a[i * 4 + 3] = -1e5; } }
  clear() { this.clearPar(); this.par.needsUpdate = true; this.used = 0; this.geo.instanceCount = 0; }
}
const _n = new THREE.Vector3(), _ev = new THREE.Vector3(); // _ev: scratch for burst emits (no per-frame garbage)
function groundNormal(x, z) {
  if (!G.current.def.terrain) return _n.set(0, 1, 0);
  const e = 0.5;
  return _n.set(terrainHeight(x - e, z) - terrainHeight(x + e, z), 2 * e, terrainHeight(x, z - e) - terrainHeight(x, z + e)).normalize();
}

// ------------------------------------------------------------------ springs (squash & stretch)
export function kick(e, amt) { if (!e.spring) e.spring = { s: 0, v: 0 }; e.spring.v += amt * 14; }
function stepSpring(sp, dt, k = 170, c = 11) { sp.v += (-k * sp.s - c * sp.v) * dt; sp.s += sp.v * dt; sp.s = clamp(sp.s, -0.45, 0.5); }

// ------------------------------------------------------------------ walking (player + NPCs)
export function moveEntity(e, dt, wantX, wantZ, speed) {
  const len = Math.hypot(wantX, wantZ);
  const surf = e.surface || 'snow';
  const ice = surf === 'ice' && e.onGround;
  const cur = Math.hypot(e.vx, e.vz);
  // in the air keep whatever momentum we had (momentum hops), steer gently
  const airSpeed = Math.max(speed, cur * 0.995);
  const accel = !e.onGround ? (e.gliding ? 5 : 3) : ice ? 1.6 : 14;
  const sp = e.onGround ? speed : airSpeed;
  const tvx = len > 0 ? wantX / len * sp : (e.onGround ? 0 : e.vx), tvz = len > 0 ? wantZ / len * sp : (e.onGround ? 0 : e.vz);
  e.vx += (tvx - e.vx) * Math.min(1, accel * dt);
  e.vz += (tvz - e.vz) * Math.min(1, accel * dt);
  const ox = e.x, oz = e.z;
  moveWithTerrain(e, e.x + e.vx * dt, e.z + e.vz * dt);
  resolveCollisions(e);
  if (dt > 0) { e.vx = (e.x - ox) / dt; e.vz = (e.z - oz) / dt; }
  const real = Math.hypot(e.vx, e.vz);
  e.isMoving = len > 0 && real > 0.4;
  e.sliding = ice && real > 0.8;
  if (len > 0) {
    const tr = Math.atan2(wantX, wantZ);
    const d = Math.atan2(Math.sin(tr - e.rotY), Math.cos(tr - e.rotY));
    e.rotY += d * Math.min(1, dt * 12);
  }
  if (e.isMoving) {
    e.walkPhase += dt * 13 * Math.min(1.2, real / 5);
    if (e.action && e.action !== 'throw') e.action = null;
    if (e.onGround && !e.sliding) {
      e.stepT -= dt;
      if (e.stepT <= 0) {
        e.stepT = 0.24 * (WALK_SPEED / Math.max(3, Math.min(real, 7)));
        if (e.isPlayer) Audio.footstep ? Audio.footstep(surf) : Audio.sfx('step');
        // footprints in the snow
        if (surf === 'snow' && G.decals && Math.hypot(e.x - G.camera.position.x, e.z - G.camera.position.z) < 60) {
          e.foot = -(e.foot || 1);
          const s = Math.sin(e.rotY), c = Math.cos(e.rotY);
          G.decals.prints.add(e.x + c * 0.14 * e.foot, e.y, e.z - s * 0.14 * e.foot, e.rotY, 0.2, 0.3, groundNormal(e.x, e.z));
        }
      }
    }
  }
}

// ------------------------------------------------------------------ vertical motion
export function updateVertical(e, dt, wantJump = false) {
  if (e.onGround && e.plat && e.plat.dx !== undefined) { e.x += e.plat.dx; e.z += e.plat.dz; resolveCollisions(e); }
  if (e.onGround) e.coyote = 0.12; else e.coyote -= dt;
  const hs = Math.hypot(e.vx, e.vz);
  if (wantJump && e.coyote > 0 && e.vy <= 0.5) {
    const warm = G.warmth > 0 && e.isPlayer ? 1.12 : 1;
    if (e.mode === 'slide') {
      // momentum hop out of a belly slide: keep the speed, pop up a bit higher the faster you go
      e.vy = JUMP_V * 0.8 * warm + Math.min(3.5, hs * 0.12);
      e.mode = 'walk';
      kick(e, 0.32);
      Audio.sfx('boing');
    } else { e.vy = JUMP_V * warm; kick(e, 0.24); Audio.sfx('jump'); }
    e.onGround = false; e.coyote = 0; e.plat = null; e.jumped = true;
    if (e.action !== 'throw') e.action = null;
    if (e.isPlayer) G.jumpBuffer = 0;
  }
  const prevY = e.y;
  if (e.gliding) e.vy = Math.max(e.vy - GRAVITY * 0.22 * dt, -1.7);
  else e.vy = Math.max(e.vy - GRAVITY * dt, -30);
  // warm updrafts lift gliders (and give back stamina)
  if (e.isPlayer && G.current.updrafts) {
    e.inUpdraft = false;
    for (const u of G.current.updrafts) {
      if (Math.hypot(e.x - u.x, e.z - u.z) < u.r + 0.6 && e.y > u.y0 - 2 && e.y < u.y1 + 1.5) {
        e.inUpdraft = true;
        if (e.gliding) e.vy = Math.min(e.vy + 30 * dt, 6.5);
        e.stamina = Math.min(e.staminaMax || 2.2, (e.stamina || 0) + dt * 2);
      }
    }
  }
  e.y += e.vy * dt;
  const s = supportAt(e.x, e.z, prevY);
  e.supportY = s.y;
  // stick to the ground when walking/sliding downhill instead of skipping into the air
  const snap = 0.25 + hs * dt * 1.1;
  if (e.onGround && !e.jumped && e.vy <= 0 && s.y < e.y && prevY - s.y < snap) e.y = s.y;
  if (e.y <= s.y) {
    const impact = -e.vy;
    e.y = s.y;
    if (s.plat && s.plat.bounce) {
      e.vy = s.plat.bounce; e.onGround = false; e.plat = null; e.coyote = 0;
      s.plat.squish = 1;
      kick(e, -0.3); setTimeout(() => kick(e, 0.4), 60);
      Audio.sfx('boing');
      G.bursts.emit(_ev.set(e.x, s.y + 0.2, e.z), { count: 14, colors: [0xff7ab8, 0xffffff, 0xffd24a], speed: 2.5, up: 2, life: 0.7, glow: true });
    } else {
      if (!e.onGround) {
        if (impact > 6) {
          kick(e, -Math.min(0.38, impact * 0.028));
          if (e.isPlayer) Audio.sfx('land');
          G.bursts.emit(_ev.set(e.x, s.y + 0.1, e.z), { count: 10, color: 0xffffff, speed: 1.6, up: 1.2, life: 0.6 });
        }
        if (e.isPlayer) e.stamina = e.staminaMax || 2.2;
      }
      e.vy = 0; e.onGround = true; e.plat = s.plat; e.lastGroundY = s.y; e.jumped = false; e.gliding = false;
    }
  } else if (e.y > s.y + 0.04) {
    e.onGround = false; e.plat = null;
  }
  e.surface = surfaceAt(e.x, e.z, e.onGround ? e.plat : null);
}

// ------------------------------------------------------------------ the player's traversal state machine
export function updatePlayerMotion(p, dt, inp) {
  const perk = perks();
  p.staminaMax = 2.2 + (perk.scarf ? 1.6 : 0) + (G.warmth > 0 ? 1.0 : 0);
  if (p.stamina === undefined) p.stamina = p.staminaMax;
  const outdoors = !!G.current.def.terrain;
  // ---- start a belly slide (Shift / right mouse)
  if (inp.slidePressed && p.mode !== 'slide' && !p.ball) {
    p.mode = 'slide';
    const sp = Math.hypot(p.vx, p.vz);
    const dir = sp > 0.5 ? Math.atan2(p.vx, p.vz) : p.rotY;
    const v = Math.max(sp, 7.5);
    p.vx = Math.sin(dir) * v; p.vz = Math.cos(dir) * v;
    if (p.onGround) { p.vy = 3.2; p.onGround = false; p.plat = null; p.jumped = true; }
    kick(p, -0.25);
    p.action = null; p.target = null;
    Audio.sfx('whoosh');
  }
  // ---- glide: hold Space while falling
  p.gliding = !p.onGround && p.mode !== 'slide' && inp.jumpHeld && p.vy < 0.4 && p.stamina > 0 && !p.ball;
  if (p.gliding && !p.inUpdraft) p.stamina -= dt;
  // ---- snowball rolling: hold E on snow
  const canRoll = outdoors && inp.rollHeld && p.onGround && p.mode === 'walk' && (p.surface === 'snow');
  if (canRoll && !p.ball) startBall(p);
  if (p.ball && (!inp.rollHeld || !p.onGround)) releaseBall(p);

  if (p.mode === 'slide') updateSlide(p, dt, inp);
  else {
    const slow = p.ball ? clamp(1 - p.ball.r * 0.28, 0.55, 1) : 1;
    const sp = (p.gliding ? 7.2 : WALK_SPEED) * slow;
    moveEntity(p, dt, inp.wx, inp.wz, sp);
    if (p.ball) updateBall(p, dt);
  }
  updateVertical(p, dt, inp.jump);
  if (p.mode === 'slide' && !p.onGround) p.slideAir = (p.slideAir || 0) + dt; else p.slideAir = 0;
}

function updateSlide(p, dt, inp) {
  const perk = perks();
  const surf = p.surface || 'snow';
  let sp = Math.hypot(p.vx, p.vz);
  if (p.onGround) {
    const g = p.plat ? { gx: 0, gz: 0 } : slopeAt(p.x, p.z);
    const pull = 21;
    p.vx -= g.gx * pull * dt; p.vz -= g.gz * pull * dt;
    const base = surf === 'chute' ? 0.15 : surf === 'ice' ? 0.25 : (surf === 'wood' || surf === 'stone') ? 4.5 : 1.3;
    const fr = base * (perk.board ? 0.55 : 1) + sp * 0.018;
    sp = Math.hypot(p.vx, p.vz);
    const ns = Math.max(0, sp - fr * dt);
    if (sp > 1e-3) { p.vx *= ns / sp; p.vz *= ns / sp; }
  }
  sp = Math.hypot(p.vx, p.vz);
  // steering: carve toward the stick direction, pull back to brake, paddle when slow
  if (inp.wx || inp.wz) {
    const want = Math.atan2(inp.wx, inp.wz), cur = sp > 0.2 ? Math.atan2(p.vx, p.vz) : want;
    const d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
    if (Math.abs(d) > 2.4 && sp > 2) { const k = Math.max(0, sp - 9 * dt) / sp; p.vx *= k; p.vz *= k; }
    else {
      const turn = clamp(d, -2.4 * dt, 2.4 * dt), nh = cur + turn;
      let v = sp; if (v < 7) v += 5 * dt;
      p.vx = Math.sin(nh) * v; p.vz = Math.cos(nh) * v;
    }
  }
  const max = 24 * (perk.board ? 1.18 : 1);
  sp = Math.hypot(p.vx, p.vz);
  if (sp > max) { p.vx *= max / sp; p.vz *= max / sp; }
  const ox = p.x, oz = p.z;
  // the shoreline acts like a snowbank: a slide never carries you off into the sea
  if (p.onGround && G.current.def.terrain) {
    const nx = p.x + p.vx * dt * 6, nz = p.z + p.vz * dt * 6, ky = killY(nx, nz);
    if (ky !== null && supportAt(nx, nz, p.y).y < ky + 0.6) {
      const g = slopeAt(nx, nz), gl = Math.hypot(g.gx, g.gz) || 1;
      // bounce off along the bank's normal and shed most of the speed
      const nxn = -g.gx / gl, nzn = -g.gz / gl, dot = p.vx * nxn + p.vz * nzn;
      if (dot > 0) { p.vx = (p.vx - 1.6 * dot * nxn) * 0.45; p.vz = (p.vz - 1.6 * dot * nzn) * 0.45; kick(p, -0.2); G.bursts.emit(_ev.set(p.x + nxn, p.y + 0.3, p.z + nzn), { count: 16, color: 0xffffff, speed: 3, up: 2.5, life: 0.7, size: 0.8 }); }
    }
  }
  moveWithTerrain(p, p.x + p.vx * dt, p.z + p.vz * dt, 1.1);
  resolveCollisions(p);
  if (dt > 0) {
    // hitting a wall bleeds the speed off in that direction
    const rvx = (p.x - ox) / dt, rvz = (p.z - oz) / dt;
    if (Math.hypot(rvx - p.vx, rvz - p.vz) > 0.5) { p.vx = lerp(p.vx, rvx, 0.6); p.vz = lerp(p.vz, rvz, 0.6); }
  }
  sp = Math.hypot(p.vx, p.vz);
  if (sp > 0.3) {
    const h = Math.atan2(p.vx, p.vz);
    const d = Math.atan2(Math.sin(h - p.rotY), Math.cos(h - p.rotY));
    p.rotY += d * Math.min(1, dt * 10);
  }
  p.isMoving = sp > 0.4; p.walkPhase += dt * 3;
  // persistent belly trail + powder spray
  if (p.onGround && (p.surface === 'snow' || p.surface === 'chute')) {
    p.trailD = (p.trailD || 0) + sp * dt;
    if (p.trailD > 0.32) { p.trailD = 0; G.decals.slide.add(p.x, p.y, p.z, p.rotY, 0.75, 0.6, groundNormal(p.x, p.z)); }
    p.sprayT = (p.sprayT || 0) - dt;
    if (sp > 3.5 && p.sprayT <= 0) {
      p.sprayT = 0.05;
      const s = Math.sin(p.rotY), c = Math.cos(p.rotY);
      [-1, 1].forEach(k => G.bursts.emit(_ev.set(p.x + c * 0.45 * k, p.y + 0.15, p.z - s * 0.45 * k), { count: 2, color: 0xffffff, speed: 1.2 + sp * 0.08, up: 1.2 + sp * 0.05, life: 0.5, size: 0.6 }));
    }
    if (!p.slideSound || p.slideSound <= 0) { p.slideSound = 0.18; if (Audio.slide) Audio.slide(sp, p.surface); }
    p.slideSound -= dt;
  }
  if (p.isPlayer && p.surface === 'chute' && sp > 10) G.chuteRide = true;
  // stand back up once we've stopped
  if (sp < 1.0 && p.onGround && !inp.slideHeld) { p.mode = 'walk'; kick(p, 0.18); }
}

// ------------------------------------------------------------------ katamari snowballs
const ballGeo = new THREE.IcosahedronGeometry(1, 4);
(() => { // lumpy packed-snow surface
  const pp = ballGeo.attributes.position;
  for (let i = 0; i < pp.count; i++) { const v = new THREE.Vector3(pp.getX(i), pp.getY(i), pp.getZ(i)); const n = Math.sin(v.x * 7.1) * Math.sin(v.y * 6.3) * Math.sin(v.z * 5.7); v.multiplyScalar(1 + n * 0.04); pp.setXYZ(i, v.x, v.y, v.z); }
  ballGeo.computeVertexNormals();
})();
function ballList() { return G.current.balls || (G.current.balls = []); }
function startBall(p) {
  const s = Math.sin(p.rotY), c = Math.cos(p.rotY);
  const mesh = new THREE.Mesh(ballGeo, MB.snow);
  mesh.castShadow = true; mesh.receiveShadow = true;
  G.current.group.add(mesh);
  p.ball = { mesh, r: 0.28, x: p.x + s * 0.8, z: p.z + c * 0.8, y: 0, q: new THREE.Quaternion(), dist: 0 };
  Audio.sfx('pop');
}
function updateBall(p, dt) {
  const b = p.ball;
  const s = Math.sin(p.rotY), c = Math.cos(p.rotY);
  const tx = p.x + s * (0.5 + b.r), tz = p.z + c * (0.5 + b.r);
  const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
  b.x = tx; b.z = tz;
  b.y = groundAt(b.x, b.z);
  if (d > 1e-4 && d < 2) {
    // roll: rotate around the axis perpendicular to the motion
    const axis = new THREE.Vector3(dz, 0, -dx).normalize();
    b.q.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, d / b.r));
    b.dist += d;
    if (p.surface === 'snow') {
      b.r = Math.min(1.5, b.r + d * 0.04 / (1 + b.r));
      b.trailD = (b.trailD || 0) + d;
      if (b.trailD > 0.25) { b.trailD = 0; G.decals.roll.add(b.x, b.y, b.z, p.rotY, b.r * 1.6, 0.45, groundNormal(b.x, b.z)); }
    }
    b.rollT = (b.rollT || 0) - dt;
    if (b.rollT <= 0 && Audio.roll) { b.rollT = 0.22; Audio.roll(b.r); }
  }
  b.mesh.position.set(b.x, b.y + b.r * 0.92, b.z);
  b.mesh.quaternion.copy(b.q);
  b.mesh.scale.setScalar(b.r);
}
function releaseBall(p) {
  const b = p.ball; p.ball = null;
  if (b.r < 0.32) { G.current.group.remove(b.mesh); return; } // too tiny to keep
  const list = ballList();
  // stack onto a bigger ball we've pushed into?
  const base = list.find(o => o.stack.length < 3 && Math.hypot(o.x - b.x, o.z - b.z) < o.r + b.r * 0.9 && b.r < o.topR * 1.05);
  if (base) {
    const top = base.stack[base.stack.length - 1];
    b.x = base.x; b.z = base.z;
    b.y = top.y + top.r * 0.82 + b.r * 0.78;
    b.mesh.position.set(b.x, b.y, b.z);
    base.stack.push({ mesh: b.mesh, r: b.r, y: b.y });
    base.topR = b.r;
    base.plat.top = b.y + b.r * 0.92;
    G.bursts.emit(_ev.set(b.x, b.y, b.z), { count: 16, color: 0xffffff, speed: 2, up: 2, life: 0.7 });
    Audio.sfx('pop');
    if (base.stack.length === 3) makeSnowman(base);
    return;
  }
  b.y = groundAt(b.x, b.z);
  const entry = { x: b.x, z: b.z, r: b.r, topR: b.r, stack: [{ mesh: b.mesh, r: b.r, y: b.y + b.r * 0.92 }] };
  entry.plat = { type: 'cyl', x: b.x, z: b.z, r: b.r * 0.85, top: b.y + b.r * 1.84, bottom: b.y, surface: 'snow', ball: true };
  G.current.platforms.push(entry.plat);
  list.push(entry);
  // the oldest loose balls melt away
  const loose = list.filter(o => !o.snowman);
  if (loose.length > 10) removeBall(loose[0]);
  if (G.onBallPlaced) G.onBallPlaced(entry);
}
function removeBall(o) {
  const list = ballList();
  o.stack.forEach(s => G.current.group.remove(s.mesh));
  list.splice(list.indexOf(o), 1);
  const i = G.current.platforms.indexOf(o.plat); if (i >= 0) G.current.platforms.splice(i, 1);
}
function makeSnowman(base) {
  base.snowman = true;
  const top = base.stack[2];
  const head = top.mesh;
  const face = new THREE.Group();
  const coal = new THREE.MeshPhysicalMaterial({ color: 0x15161a, roughness: 0.2, clearcoat: 1 });
  [-0.3, 0.3].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), coal); e.position.set(x, 0.25, 0.9); face.add(e); });
  const nose = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.12, 0), new THREE.Vector2(0.08, 0.3), new THREE.Vector2(0.01, 0.65), new THREE.Vector2(0, 0.66)], 10), new THREE.MeshStandardMaterial({ color: 0xff7b1c, roughness: 0.5 }));
  nose.rotation.x = Math.PI / 2; nose.position.set(0, 0, 0.92); face.add(nose);
  for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.28; const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), coal); m.position.set(Math.sin(a) * 0.6, -0.4 + Math.abs(i - 2) * 0.08, Math.cos(a) * 0.75); face.add(m); }
  // face points at the player
  head.quaternion.identity();
  head.rotation.y = Math.atan2(G.player.x - base.x, G.player.z - base.z);
  head.add(face);
  const mid = base.stack[1];
  [-1, 1].forEach(sx => {
    const arm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(sx * 0.6, 0.3, 0), new THREE.Vector3(sx * 1.0, 0.75, 0.1)]), 8, 0.035, 5), MB.bark);
    arm.position.set(base.x + sx * mid.r * 0.9, mid.y + 0.1, base.z);
    arm.rotation.y = head.rotation.y;
    G.current.group.add(arm); base.stack.push({ mesh: arm, r: 0, y: 0 });
  });
  G.bursts.emit(_ev.set(base.x, top.y + 1, base.z), { count: 40, colors: [0xffffff, 0xffd24a, 0x9fdcff], speed: 3, up: 4, life: 1.2, glow: true });
  if (G.onSnowman) G.onSnowman(base);
}
export function clearBalls(ctx) { (ctx.balls || []).slice().forEach(o => { if (!o.snowman) removeBall(o); }); }

// ------------------------------------------------------------------ penguin visual: poses + springs
export function applyTraversalPose(e, dt, t) {
  const P = e.P;
  if (!e.spring) e.spring = { s: 0, v: 0 };
  stepSpring(e.spring, dt);
  const s = e.spring.s;
  let lift = 0;
  // animatePenguin resets the body each frame, so the belly-flop blend lives on the entity
  e.slideK = lerp(e.slideK || 0, e.mode === 'slide' ? 1 : 0, Math.min(1, dt * 14));
  P.flippers[0].rotation.x = P.flippers[1].rotation.x = 0.9 * e.slideK;
  if (e.mode === 'slide') {
    // belly down, flippers swept back, feet kicked up
    P.bodyPivot.rotation.x = lerp(P.bodyPivot.rotation.x, 1.32, e.slideK);
    P.flippers[0].rotation.z = -0.35; P.flippers[1].rotation.z = 0.35;
    lift = 0.42 * e.slideK;
  } else if (e.gliding) {
    // scarf glide: flippers spread wide like wings, body leaning forward
    P.flippers[0].rotation.z = -1.5 + Math.sin(t * 18) * 0.08; P.flippers[1].rotation.z = 1.5 - Math.sin(t * 18) * 0.08;
    P.bodyPivot.rotation.x = 0.45;
    if (P.scarf && P.scarf.userData.tail) P.scarf.userData.tail.rotation.x = -1.2 + Math.sin(t * 22) * 0.25;
  } else if (!e.onGround) {
    const up = clamp(e.vy / 9, -1, 1);
    P.flippers[0].rotation.z = -1.25 - up * 0.35; P.flippers[1].rotation.z = 1.25 + up * 0.35;
    P.bodyPivot.rotation.x = 0.12 - up * 0.1;
  } else if (e.sliding) {
    P.bodyPivot.rotation.x = 0.35; P.flippers[0].rotation.z = -1.2; P.flippers[1].rotation.z = 1.2;
  }
  if (e.ball) { P.flippers[0].rotation.x = P.flippers[1].rotation.x = -1.1; P.bodyPivot.rotation.x = 0.3; }
  P.bodyPivot.scale.set(1 - s * 0.45, 1 + s, 1 - s * 0.45);
  return lift;
}

// ------------------------------------------------------------------ Snowpuff AI
// follow → hop onto your head after 5 s idle → chase rolled snowballs → point at nearby gifts → dig up coins
export function updatePet(e, dt, t, baseY) {
  if (e.puff === 'none') return;
  if (!e.pet) e.pet = { state: 'follow', t: 0, digCd: 40 + Math.random() * 40, spring: { s: 0, v: 0 }, hopAir: false };
  const pet = e.pet;
  const m = e.puffMesh;
  let tx, tz, ty = null, speed = 4, excited = false, look = null;
  const isP = e.isPlayer;
  const idle = isP && (G.idleT || 0) > 5 && e.onGround && e.mode === 'walk' && !e.action;
  pet.t -= dt;
  // pick a behaviour (player's pet only)
  if (isP) {
    const gift = G.nearestGift && G.nearestGift(e.x, e.z, 14);
    const ball = (e.ball) || null;
    if (idle) pet.state = 'head';
    else if (pet.state === 'dig' && pet.t > 0) { /* keep digging */ }
    else if (ball) pet.state = 'ball';
    else if (gift) { pet.state = 'gift'; pet.gift = gift; }
    else {
      pet.state = 'follow';
      pet.digCd -= dt;
      if (pet.digCd <= 0 && e.onGround && e.surface === 'snow' && G.current.def.terrain && Math.hypot(e.vx, e.vz) < 3) { pet.state = 'dig'; pet.t = 2.2; pet.digCd = 50 + Math.random() * 50; pet.digAt = m.position.clone(); }
    }
  }
  const s = Math.sin(e.rotY), c = Math.cos(e.rotY);
  switch (pet.state) {
    case 'head': {
      tx = e.x; tz = e.z; ty = baseY + 2.35 + (e.hat === 'elf' || e.hat === 'antlers' ? 0.3 : e.hat !== 'none' ? 0.2 : 0); speed = 9; look = e.rotY + Math.PI; break;
    }
    case 'ball': {
      const b = e.ball; const a = t * 3.2;
      tx = b.x + Math.cos(a) * (b.r + 0.9); tz = b.z + Math.sin(a) * (b.r + 0.9); speed = 8; excited = true; break;
    }
    case 'gift': {
      const g = pet.gift; const dx = g.x - e.x, dz = g.z - e.z, d = Math.hypot(dx, dz) || 1;
      const lead = Math.min(3.2, d - 0.8);
      tx = e.x + dx / d * lead; tz = e.z + dz / d * lead; speed = 7; excited = true; look = Math.atan2(dx, dz);
      if (Math.random() < dt * 0.6) G.petEmote && G.petEmote(e, '❗');
      break;
    }
    case 'dig': {
      tx = pet.digAt.x; tz = pet.digAt.z; speed = 3;
      if (Math.random() < dt * 14) G.bursts.emit(_ev.set(tx, m.position.y, tz), { count: 3, color: 0xffffff, speed: 1.6, up: 2.2, life: 0.5 });
      if (pet.t <= 0.05 && !pet.dug) { pet.dug = true; G.spawnCoinPickup && G.spawnCoinPickup(tx, tz, 3 + Math.floor(Math.random() * 6)); }
      if (pet.t <= 0) { pet.state = 'follow'; pet.dug = false; }
      break;
    }
    default: {
      tx = e.x - s * 1.3 + c * 0.6; tz = e.z - c * 1.3 - s * 0.6;
    }
  }
  const dx = tx - e.puffPos.x, dz = tz - e.puffPos.z, d = Math.hypot(dx, dz);
  const k = Math.min(1, dt * speed);
  e.puffPos.x += dx * k; e.puffPos.z += dz * k;
  // ground under the pet (it hops along the terrain)
  const gy = ty !== null ? ty : (isP || G.current.def.terrain ? supportAt(e.puffPos.x, e.puffPos.z, (e.petY || 0) + 1.2).y : e.petY);
  const groundY = isFinite(gy) ? gy : e.petY;
  if (ty === null) e.petY += (groundY - e.petY) * Math.min(1, dt * 8);
  else e.petY += (ty - e.petY) * Math.min(1, dt * 10);
  const hopRate = excited ? 16 : 11;
  e.puffHop = (d > 0.2 || excited || pet.state === 'dig') ? e.puffHop + dt * hopRate : e.puffHop * 0.9;
  const hopH = (excited ? 0.6 : 0.35) * (pet.state === 'dig' ? 0.3 : 1);
  const hop = Math.abs(Math.sin(e.puffHop)) * hopH;
  // landing squash on every hop contact
  const contact = hop < 0.04;
  if (contact && pet.hopAir) { pet.spring.v -= (excited ? 4 : 2.5); }
  pet.hopAir = !contact;
  stepSpring(pet.spring, dt, 220, 12);
  m.position.set(e.puffPos.x, e.petY + hop + (e.action === 'dance' ? Math.abs(Math.sin(t * 8)) * 0.3 : 0), e.puffPos.z);
  m.rotation.y = look !== null ? look : Math.atan2(e.x - e.puffPos.x, e.z - e.puffPos.z);
  if (pet.state === 'dig') { m.rotation.x = 0.6 + Math.sin(t * 30) * 0.2; } else m.rotation.x = 0;
  const sq = pet.spring.s;
  const rest = 1 - Math.max(0, 0.08 - hop) * 0.8;
  m.scale.set((2 - rest) * (1 - sq * 0.5), rest * (1 + sq), (2 - rest) * (1 - sq * 0.5));
}
export function petHeadHop(e) { if (e.pet) { e.pet.spring.v += 5; } }
