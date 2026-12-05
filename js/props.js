// Reusable 3D set pieces: snowy terrain, trees, cabins, lights, decorations.
// Every builder takes a "ctx" = { group, colliders, updaters } for the room being built.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { snowNormal, logTexture, woodTexture, signTexture, giftTexture, fbm, noise2 } from './textures.js';
import { Riser } from './particles.js';
import { sculptedPine, logCabin } from './assets-blender.js';

// ---------------- materials ----------------
export const MAT = {
  snow: new THREE.MeshPhysicalMaterial({ color: 0xf3f7ff, roughness: 0.85, specularIntensity: 0.35, sheen: 0.25, sheenColor: 0xdfe8ff, sheenRoughness: 0.7, normalMap: snowNormal(), normalScale: new THREE.Vector2(0.5, 0.5) }),
  snowSoft: new THREE.MeshPhysicalMaterial({ color: 0xf7faff, roughness: 0.85, specularIntensity: 0.4, sheen: 0.3, sheenColor: 0xe0e8ff }),
  pine: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.8, sheen: 0.4, sheenColor: 0x9fe0b8 }),
  bark: new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.9 }),
  iron: new THREE.MeshPhysicalMaterial({ color: 0x1d2430, roughness: 0.35, metalness: 0.8, clearcoat: 0.4 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x7c8394, roughness: 0.85 }),
  stoneDark: new THREE.MeshStandardMaterial({ color: 0x555b69, roughness: 0.9 }),
  windowGlow: new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xffb560, emissiveIntensity: 2.4 }),
  frame: new THREE.MeshStandardMaterial({ color: 0xf2e6d0, roughness: 0.6 }),
  door: new THREE.MeshStandardMaterial({ map: woodTexture('#6b3a1e', '#3a1c0c'), roughness: 0.7 }),
  gold: new THREE.MeshPhysicalMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.15, clearcoat: 0.8 }),
  lampGlow: new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffb257, emissiveIntensity: 4 }),
  red: new THREE.MeshPhysicalMaterial({ color: 0xc8102e, roughness: 0.35, clearcoat: 0.8 }),
  leaf: new THREE.MeshPhysicalMaterial({ color: 0x1c6b3c, roughness: 0.6, sheen: 0.5 }),
  carrot: new THREE.MeshStandardMaterial({ color: 0xff7b1c, roughness: 0.5 }),
  coal: new THREE.MeshPhysicalMaterial({ color: 0x15161a, roughness: 0.2, clearcoat: 1 }),
  ice: new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, roughness: 0.04, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.9 }),
  icicle: new THREE.MeshPhysicalMaterial({ color: 0xe6f6ff, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85 }),
  wood: new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.7 })
};

// Fairy-light bulb materials: four colors that twinkle out of phase (animated in main loop).
export const BULBS = [0xff3b3b, 0x3bff6b, 0xffc93b, 0x3b9bff, 0xff6bf0].map(c =>
  new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 3, roughness: 0.3 }));
export function twinkleBulbs(t) {
  BULBS.forEach((m, i) => { m.emissiveIntensity = 2.2 + Math.sin(t * 2.4 + i * 1.7) * 1.6; });
}

const sphere = (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
const bulbGeo = new THREE.SphereGeometry(0.07, 10, 8);
bulbGeo.scale(1, 1.4, 1);

function shadows(o, cast = true, receive = true) {
  o.traverse(c => { if (c.isMesh) { c.castShadow = cast; c.receiveShadow = receive; } });
  return o;
}

// ---------------- terrain ----------------
// Snowy ground: flat inside the play area, rolling drifts toward the edges.
export function snowGround(ctx, { size = 140, flatR = 20, hillH = 7, seed = 0 } = {}) {
  const geo = new THREE.PlaneGeometry(size, size, 160, 160);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const d = Math.hypot(x, z);
    const edge = THREE.MathUtils.smoothstep(d, flatR, flatR + 22);
    const n = fbm(x * 0.06 + seed, z * 0.06 - seed, 4);
    const ripple = fbm(x * 0.4, z * 0.4, 2) * 0.12;
    p.setY(i, edge * (n * hillH + d * 0.08) + ripple * (0.3 + edge) - 0.05);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, MAT.snow);
  m.receiveShadow = true;
  ctx.group.add(m);
  return m;
}

// Noisy vertex-coloured cone used for pine tiers.
function tierGeometry(r, h, seed, snowAmt = 0.45) {
  const g = new THREE.ConeGeometry(r, h, 30, 5, true);
  const p = g.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const green = new THREE.Color(0x1f5c3a), dark = new THREE.Color(0x0f3b24), snow = new THREE.Color(0xf4f8ff);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const t = (y + h / 2) / h; // 0 bottom .. 1 top
    const scallop = 1 + Math.sin(a * 9 + seed) * 0.1 * (1 - t);
    const jitter = 1 + (noise2(a * 3 + seed, t * 4) - 0.5) * 0.18;
    p.setX(i, x * scallop * jitter);
    p.setZ(i, z * scallop * jitter);
    if (t < 0.05) p.setY(i, y - Math.abs(Math.sin(a * 9 + seed)) * 0.12);
    const sn = noise2(a * 2.2 + seed * 3, t * 3 + seed);
    c.copy(green).lerp(dark, (1 - t) * 0.6 + (noise2(a * 6, t * 9) - 0.5) * 0.3);
    if (sn > 1 - snowAmt && t > 0.15) c.lerp(snow, Math.min(1, (sn - (1 - snowAmt)) * 6));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

const pineVariants = [];
function pineVariant(i) {
  if (!pineVariants[i]) {
    const tiers = [];
    const n = 4;
    for (let k = 0; k < n; k++) {
      const r = 1.6 - k * 0.32, h = 1.7 - k * 0.15;
      const g = tierGeometry(r, h, i * 10 + k, 0.5);
      g.translate(0, 1.1 + k * 0.85 + h / 2, 0);
      tiers.push(g);
    }
    pineVariants[i] = tiers;
  }
  return pineVariants[i];
}
const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.4, 10);
trunkGeo.translate(0, 0.7, 0);
const snowCapGeo = new THREE.ConeGeometry(0.42, 0.55, 14);

export function pineTree(ctx, x, z, scale = 1, y = 0) {
  // sculpted lathe pine (drooping snow-laden tiers, flared roots, wind sway)
  const g = sculptedPine(scale, Math.floor(Math.abs(x * 7 + z * 3)) % 4);
  g.position.set(x, y, z);
  g.rotation.y = Math.random() * Math.PI;
  ctx.group.add(g);
  ctx.colliders.push({ x, z, r: 0.9 * scale });
  return g;
}

// Ring of trees around a room, avoiding given keep-out circles.
export function forestRing(ctx, { rMin = 22, rMax = 34, count = 40, keepOut = [], groundAt = null }) {
  let placed = 0, tries = 0;
  while (placed < count && tries < count * 20) {
    tries++;
    const a = Math.random() * Math.PI * 2;
    const r = rMin + Math.random() * (rMax - rMin);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (keepOut.some(k => Math.hypot(k.x - x, k.z - z) < k.r)) continue;
    const y = groundAt ? groundAt(x, z) : 0;
    pineTree(ctx, x, z, 0.9 + Math.random() * 0.9, y);
    placed++;
  }
}

// ---------------- fairy lights ----------------
// Sagging string of bulbs between points.
export function lightString(ctx, a, b, { sag = 0.35, count = 12, wire = true } = {}) {
  const pts = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  if (wire) ctx.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.015, 5), MAT.iron));
  for (let i = 0; i < count; i++) {
    const p = curve.getPoint((i + 0.5) / count);
    const bulb = new THREE.Mesh(bulbGeo, BULBS[i % BULBS.length]);
    bulb.position.copy(p); bulb.position.y -= 0.07;
    ctx.group.add(bulb);
  }
}

// ---------------- lamp post ----------------
export function lampPost(ctx, x, z, { light = true, ry = 0 } = {}) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.6, 12), MAT.iron);
  pole.position.y = 1.8; g.add(pole);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.35, 12), MAT.iron);
  base.position.y = 0.17; g.add(base);
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.18, 0.55, 6, 1, true), MAT.iron);
  cage.material = MAT.iron; cage.position.y = 3.85; g.add(cage);
  const glow = new THREE.Mesh(sphere(0.2), MAT.lampGlow);
  glow.position.y = 3.85; g.add(glow);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.3, 6), MAT.iron);
  cap.position.y = 4.25; g.add(cap);
  const snow = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.snowSoft);
  snow.scale.y = 0.45; snow.position.y = 4.33; g.add(snow);
  // garland spiral + bow
  const spiral = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40; spiral.push(new THREE.Vector3(Math.cos(t * 18) * 0.13, 0.5 + t * 2.8, Math.sin(t * 18) * 0.13)); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiral), 120, 0.045, 6), MAT.red));
  const bow = makeBow(0.5); bow.position.set(0, 3.45, 0.13); g.add(bow);
  if (light) {
    const pl = new THREE.PointLight(0xffb25e, 9, 11, 1.6);
    pl.position.y = 3.85;
    g.add(pl);
  }
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  shadows(g, true, false);
  glow.castShadow = false;
  ctx.group.add(g);
  ctx.colliders.push({ x, z, r: 0.35 });
  return g;
}

export function makeBow(s = 1) {
  const g = new THREE.Group();
  [-1, 1].forEach(side => {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.12 * s, 0.04 * s, 8, 16), MAT.red);
    loop.scale.set(1, 0.7, 0.5); loop.position.x = side * 0.11 * s; loop.rotation.z = side * 0.3;
    g.add(loop);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06 * s, 0.25 * s, 0.02 * s), MAT.red);
    tail.position.set(side * 0.06 * s, -0.15 * s, 0); tail.rotation.z = side * 0.35;
    g.add(tail);
  });
  g.add(new THREE.Mesh(sphere(0.05 * s, 10, 8), MAT.red));
  return g;
}

// ---------------- the big Christmas tree ----------------
export function christmasTree(ctx, x, z, scale = 1) {
  const g = new THREE.Group();
  const tiers = 6;
  const ornamentMats = [
    new THREE.MeshPhysicalMaterial({ color: 0xd4142f, metalness: 0.7, roughness: 0.12, clearcoat: 1 }),
    new THREE.MeshPhysicalMaterial({ color: 0xffd24a, metalness: 1, roughness: 0.1, clearcoat: 1 }),
    new THREE.MeshPhysicalMaterial({ color: 0xdfe8f5, metalness: 1, roughness: 0.06, clearcoat: 1 }),
    new THREE.MeshPhysicalMaterial({ color: 0x2156d9, metalness: 0.7, roughness: 0.12, clearcoat: 1 })
  ];
  const ornamentGeo = sphere(0.17, 20, 16);
  const ornaments = ornamentMats.map(m => []);
  const bulbs = BULBS.map(() => []);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 1.6, 12), MAT.bark);
  trunk.position.y = 0.8; g.add(trunk);
  let y = 1.0;
  for (let k = 0; k < tiers; k++) {
    const r = 3.6 - k * 0.55, h = 2.4 - k * 0.15;
    const geo = tierGeometry(r, h, k * 3.3 + 1, 0.32);
    const m = new THREE.Mesh(geo, MAT.pine);
    m.position.y = y + h / 2;
    g.add(m);
    // ornaments on this tier
    const nOrn = Math.round(10 - k * 1.2);
    for (let i = 0; i < nOrn; i++) {
      const a = i / nOrn * Math.PI * 2 + k * 0.7;
      const t = 0.12 + Math.random() * 0.25;
      const rr = r * (1 - t) + 0.08;
      ornaments[(i + k) % 4].push(new THREE.Vector3(Math.cos(a) * rr, y + h * t - 0.1, Math.sin(a) * rr));
    }
    y += h * 0.62;
  }
  const topY = y + 0.9;
  // spiral of fairy lights
  for (let i = 0; i < 140; i++) {
    const t = i / 140;
    const yy = 1.2 + t * (topY - 1.6);
    const rr = (1 - t) * 3.5 + 0.2;
    const a = t * Math.PI * 2 * 6;
    bulbs[i % BULBS.length].push(new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr));
  }
  const dummy = new THREE.Object3D();
  ornaments.forEach((list, i) => {
    const im = new THREE.InstancedMesh(ornamentGeo, ornamentMats[i], list.length);
    list.forEach((p, j) => { dummy.position.copy(p); dummy.scale.setScalar(0.8 + Math.random() * 0.5); dummy.updateMatrix(); im.setMatrixAt(j, dummy.matrix); });
    im.castShadow = true;
    g.add(im);
  });
  bulbs.forEach((list, i) => {
    const im = new THREE.InstancedMesh(bulbGeo, BULBS[i], list.length);
    list.forEach((p, j) => { dummy.position.copy(p); dummy.scale.setScalar(1.2); dummy.updateMatrix(); im.setMatrixAt(j, dummy.matrix); });
    g.add(im);
  });
  // star
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? 0.28 : 0.62;
    const a = i / 10 * Math.PI * 2 + Math.PI / 2;
    if (i === 0) star.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else star.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 3 });
  starGeo.center();
  const starMesh = new THREE.Mesh(starGeo, new THREE.MeshStandardMaterial({ color: 0xffd860, emissive: 0xffc23a, emissiveIntensity: 5, metalness: 0.5, roughness: 0.2 }));
  starMesh.position.y = topY;
  g.add(starMesh);
  const starLight = new THREE.PointLight(0xffd08a, 25, 18, 1.5);
  starLight.position.y = topY;
  g.add(starLight);
  const treeLight = new THREE.PointLight(0xff9f5a, 14, 10, 1.6);
  treeLight.position.set(0, 3, 3.6);
  g.add(treeLight);
  ctx.updaters.push((dt, t) => { starMesh.rotation.y = t * 0.8; starLight.intensity = 22 + Math.sin(t * 3) * 4; });

  // presents
  const presentColors = [['#c8102e', '#ffd24a'], ['#1d6b3f', '#ffffff'], ['#2a5bd7', '#ffd24a'], ['#f4f1de', '#c8102e'], ['#7b2cbf', '#ffffff']];
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + 0.3;
    const rr = 3.4 + Math.random() * 0.9;
    const s = 0.45 + Math.random() * 0.45;
    const [b, st] = presentColors[i % presentColors.length];
    const p = giftBox(s, b, st);
    p.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr);
    p.rotation.y = Math.random() * Math.PI;
    g.add(p);
  }
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  shadows(g, true, true);
  starMesh.castShadow = false;
  ctx.group.add(g);
  ctx.colliders.push({ x, z, r: 4.2 * scale });
  return g;
}

// ---------------- gift box ----------------
const giftMats = {};
export function giftBox(s, base, stripe) {
  const key = base + stripe;
  const mat = giftMats[key] || (giftMats[key] = new THREE.MeshPhysicalMaterial({ map: giftTexture(base, stripe), roughness: 0.4, clearcoat: 0.6 }));
  const g = new THREE.Group();
  const box = new THREE.Mesh(new RoundedBoxGeometry(s, s * 0.8, s, 3, s * 0.06), mat);
  box.position.y = s * 0.4;
  g.add(box);
  const ribMat = MAT.gold;
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(s * 1.02, s * 0.82, s * 0.14), ribMat); r1.position.y = s * 0.4; g.add(r1);
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(s * 0.14, s * 0.82, s * 1.02), ribMat); r2.position.y = s * 0.4; g.add(r2);
  const bow = makeBow(s * 1.4); bow.position.y = s * 0.85; bow.traverse(c => { if (c.isMesh) c.material = ribMat; }); g.add(bow);
  shadows(g);
  return g;
}

// ---------------- snowman ----------------
export function snowman(ctx, x, z, ry = 0) {
  const g = new THREE.Group();
  [[0.75, 0.7], [0.55, 1.75], [0.4, 2.5]].forEach(([r, y]) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), MAT.snowSoft);
    s.position.y = y; s.scale.y = 0.92; g.add(s);
  });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.45, 12), MAT.carrot);
  nose.rotation.x = Math.PI / 2; nose.position.set(0, 2.5, 0.55); g.add(nose);
  [-0.14, 0.14].forEach(ex => { const e = new THREE.Mesh(sphere(0.055), MAT.coal); e.position.set(ex, 2.65, 0.35); g.add(e); });
  for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.22; const c = new THREE.Mesh(sphere(0.04), MAT.coal); c.position.set(Math.sin(a) * 0.36, 2.34 - Math.cos(a * 2) * 0.05, Math.cos(a) * 0.36 - 0.02); g.add(c); }
  [1.6, 1.85, 2.1].forEach(y => { const b = new THREE.Mesh(sphere(0.06), MAT.coal); b.position.set(0, y, 0.53 - (y - 1.6) * 0.1); g.add(b); });
  // scarf + top hat
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.09, 10, 32), MAT.red);
  scarf.rotation.x = Math.PI / 2; scarf.position.y = 2.15; g.add(scarf);
  const hat = new THREE.Group();
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 24), MAT.coal); hat.add(brim);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.48, 24), MAT.coal); top.position.y = 0.26; hat.add(top);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.1, 24), MAT.red); band.position.y = 0.08; hat.add(band);
  hat.position.y = 2.82; hat.rotation.z = 0.15; g.add(hat);
  // stick arms
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.1, 6), MAT.bark);
    arm.position.set(side * 0.85, 1.95, 0); arm.rotation.z = side * -1.0; g.add(arm);
  });
  g.position.set(x, 0, z); g.rotation.y = ry;
  shadows(g);
  ctx.group.add(g);
  ctx.colliders.push({ x, z, r: 0.85 });
  return g;
}

// ---------------- bench ----------------
export function bench(ctx, x, z, ry = 0) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.08, 0.22, 2, 0.03), MAT.wood);
    slat.position.set(0, 0.55, -0.25 + i * 0.25); g.add(slat);
  }
  for (let i = 0; i < 2; i++) {
    const back = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.2, 0.06, 2, 0.03), MAT.wood);
    back.position.set(0, 0.85 + i * 0.28, -0.42); back.rotation.x = -0.15; g.add(back);
  }
  [-0.95, 0.95].forEach(lx => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.7), MAT.iron);
    leg.position.set(lx, 0.55, -0.1); g.add(leg);
  });
  const snow = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.12, 0.6, 2, 0.06), MAT.snowSoft);
  snow.position.set(0.1, 0.65, 0); g.add(snow);
  g.position.set(x, 0, z); g.rotation.y = ry;
  shadows(g);
  ctx.group.add(g);
  ctx.colliders.push({ type: 'box', x, z, hw: 1.15, hd: 0.45, rot: ry });
  return g;
}

// ---------------- candy cane ----------------
const caneMat = new THREE.MeshPhysicalMaterial({ map: giftTexture('#ffffff', '#d62839'), roughness: 0.25, clearcoat: 1 });
export function candyCane(ctx, x, z, h = 2.2, ry = 0) {
  const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, h, 0), new THREE.Vector3(0.12, h + 0.35, 0), new THREE.Vector3(0.45, h + 0.4, 0), new THREE.Vector3(0.62, h + 0.1, 0)];
  const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.09, 12), caneMat);
  m.position.set(x, 0, z); m.rotation.y = ry;
  m.castShadow = true;
  ctx.group.add(m);
  ctx.colliders.push({ x, z, r: 0.2 });
  return m;
}

// ---------------- wooden fence ----------------
export function fence(ctx, a, b) {
  const len = a.distanceTo(b);
  const n = Math.max(2, Math.round(len / 1.4));
  const g = new THREE.Group();
  for (let i = 0; i <= n; i++) {
    const p = new THREE.Vector3().lerpVectors(a, b, i / n);
    const post = new THREE.Mesh(new RoundedBoxGeometry(0.18, 1.2, 0.18, 2, 0.04), MAT.wood);
    post.position.set(p.x, 0.6, p.z); g.add(post);
    const cap = new THREE.Mesh(sphere(0.14, 12, 8), MAT.snowSoft); cap.scale.y = 0.5; cap.position.set(p.x, 1.22, p.z); g.add(cap);
  }
  const mid = new THREE.Vector3().lerpVectors(a, b, 0.5);
  const ang = Math.atan2(b.x - a.x, b.z - a.z);
  [0.45, 0.9].forEach(y => {
    const rail = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.14, len, 2, 0.03), MAT.wood);
    rail.position.set(mid.x, y, mid.z); rail.rotation.y = ang; g.add(rail);
  });
  const snowRail = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.07, len, 2, 0.03), MAT.snowSoft);
  snowRail.position.set(mid.x, 0.99, mid.z); snowRail.rotation.y = ang; g.add(snowRail);
  shadows(g);
  ctx.group.add(g);
  for (let i = 0; i <= n * 2; i++) {
    const p = new THREE.Vector3().lerpVectors(a, b, i / (n * 2));
    ctx.colliders.push({ x: p.x, z: p.z, r: 0.4 });
  }
}

// ---------------- wreath ----------------
export function wreath(s = 1) {
  const g = new THREE.Group();
  const leafGeo = new THREE.IcosahedronGeometry(0.09 * s, 0);
  const im = new THREE.InstancedMesh(leafGeo, MAT.leaf, 60);
  const d = new THREE.Object3D();
  for (let i = 0; i < 60; i++) {
    const a = i / 60 * Math.PI * 2;
    const r = 0.38 * s + (Math.random() - 0.5) * 0.08 * s;
    d.position.set(Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * 0.08);
    d.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    d.scale.set(1.4, 0.7, 1);
    d.updateMatrix(); im.setMatrixAt(i, d.matrix);
  }
  g.add(im);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + 0.2;
    const berry = new THREE.Mesh(sphere(0.035 * s, 8, 6), MAT.red);
    berry.position.set(Math.cos(a) * 0.4 * s, Math.sin(a) * 0.4 * s, 0.07);
    g.add(berry);
  }
  const bow = makeBow(s * 1.1); bow.position.set(0, -0.4 * s, 0.08); g.add(bow);
  return g;
}

// ---------------- cozy cabin / shop ----------------
// Front of the cabin faces local +z. Now built by the sculpted log-cabin generator; this wrapper
// adds the fairy lights along the front eave.
export function cabin(ctx, opts) {
  const r = logCabin(ctx, opts);
  const curve = r.eaveCurve, n = Math.round((opts.w || 7) * 2.2);
  const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.015, 5), MAT.iron); r.group.add(wire);
  for (let i = 0; i < n; i++) { const b = new THREE.Mesh(bulbGeo, BULBS[i % BULBS.length]); b.position.copy(curve.getPoint((i + 0.5) / n)); b.position.y -= 0.07; r.group.add(b); }
  return r;
}
export function oldCabin(ctx, { x, z, ry = 0, w = 7, d = 5.5, h = 3.4, roof = 0x8e2b2b, wall = null, sign = 'Shop', signColor = '#7b3f1e', windowColor = null, chimney = true }) {
  const g = new THREE.Group();
  const wallTex = logTexture().clone();
  wallTex.repeat.set(w / 3, h / 2.2);
  wallTex.needsUpdate = true;
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85, color: wall || 0xffffff });
  const walls = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, 0.12), wallMat);
  walls.position.y = h / 2; g.add(walls);
  const found = new THREE.Mesh(new RoundedBoxGeometry(w + 0.3, 0.5, d + 0.3, 2, 0.1), MAT.stone);
  found.position.y = 0.25; g.add(found);
  // corner posts
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const post = new THREE.Mesh(new RoundedBoxGeometry(0.35, h, 0.35, 2, 0.08), MAT.wood);
    post.position.set(sx * w / 2, h / 2, sz * d / 2); g.add(post);
  });

  // roof: thick chevron shell + snow blanket shell above it
  const roofH = 2.1, over = 0.55, thick = 0.25;
  const halfD = d / 2 + over;
  function chevron(hd, rh, t) {
    const s = new THREE.Shape();
    s.moveTo(-hd, 0); s.lineTo(0, rh); s.lineTo(hd, 0);
    s.lineTo(hd - t * 0.6, -t); s.lineTo(0, rh - t * 1.2); s.lineTo(-hd + t * 0.6, -t); s.closePath();
    return s;
  }
  const roofMat = new THREE.MeshPhysicalMaterial({ color: roof, roughness: 0.6, clearcoat: 0.3 });
  const roofGeo = new THREE.ExtrudeGeometry(chevron(halfD, roofH, thick), { depth: w + 0.9, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
  roofGeo.translate(0, 0, -(w + 0.9) / 2); roofGeo.rotateY(Math.PI / 2);
  const roofM = new THREE.Mesh(roofGeo, roofMat); roofM.position.y = h + 0.05; g.add(roofM);
  const snowGeo = new THREE.ExtrudeGeometry(chevron(halfD - 0.05, roofH, 0.22), { depth: w + 0.7, bevelEnabled: true, bevelSize: 0.14, bevelThickness: 0.16, bevelSegments: 5, curveSegments: 4 });
  snowGeo.translate(0, 0, -(w + 0.7) / 2); snowGeo.rotateY(Math.PI / 2);
  const snowRoof = new THREE.Mesh(snowGeo, MAT.snowSoft); snowRoof.position.y = h + 0.3; g.add(snowRoof);
  // gable wall triangles
  const gable = new THREE.Shape(); gable.moveTo(-d / 2, 0); gable.lineTo(0, roofH * (d / 2) / halfD); gable.lineTo(d / 2, 0); gable.closePath();
  const gGeo = new THREE.ExtrudeGeometry(gable, { depth: w - 0.1, bevelEnabled: false });
  gGeo.translate(0, 0, -(w - 0.1) / 2); gGeo.rotateY(Math.PI / 2);
  const gableM = new THREE.Mesh(gGeo, wallMat); gableM.position.y = h; g.add(gableM);

  // icicles + fairy lights along the front eave
  const eaveZ = halfD - 0.1, eaveY = h + 0.05 - thick * 0.6;
  for (let i = 0; i < Math.floor(w * 3); i++) {
    const len = 0.15 + Math.random() * 0.45;
    const ic = new THREE.Mesh(new THREE.ConeGeometry(0.04 + Math.random() * 0.03, len, 6), MAT.icicle);
    ic.rotation.x = Math.PI;
    ic.position.set(-w / 2 - 0.2 + (i + 0.5) / (w * 3) * (w + 0.4), eaveY - len / 2, eaveZ);
    g.add(ic);
  }
  lightString({ group: g, colliders: [], updaters: [] }, new THREE.Vector3(-w / 2 - 0.3, eaveY + 0.02, eaveZ + 0.05), new THREE.Vector3(w / 2 + 0.3, eaveY + 0.02, eaveZ + 0.05), { sag: 0.3, count: Math.round(w * 2.2) });

  // windows
  const winMat = windowColor ? new THREE.MeshStandardMaterial({ color: 0x220a00, emissive: windowColor, emissiveIntensity: 2.4 }) : MAT.windowGlow;
  const addWindow = (px, py, pz, ryW, ww = 1.1, wh = 1.2) => {
    const wg = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), winMat); wg.add(pane);
    const fr = (fw, fh, fx, fy) => { const b = new THREE.Mesh(new RoundedBoxGeometry(fw, fh, 0.12, 2, 0.03), MAT.frame); b.position.set(fx, fy, 0.03); wg.add(b); };
    fr(ww + 0.2, 0.12, 0, wh / 2 + 0.04); fr(ww + 0.2, 0.12, 0, -wh / 2 - 0.04); fr(0.12, wh, -ww / 2 - 0.04, 0); fr(0.12, wh, ww / 2 + 0.04, 0);
    fr(0.06, wh, 0, 0); fr(ww, 0.06, 0, 0);
    const sill = new THREE.Mesh(new RoundedBoxGeometry(ww + 0.35, 0.14, 0.32, 2, 0.06), MAT.snowSoft); sill.position.set(0, -wh / 2 - 0.13, 0.12); wg.add(sill);
    // tiny wreath on the window
    const wr = wreath(0.35); wr.position.set(0, 0.05, 0.1); wg.add(wr);
    wg.position.set(px, py, pz); wg.rotation.y = ryW;
    g.add(wg);
  };
  addWindow(-w / 2 + 1.35, h * 0.55, d / 2 + 0.07, 0);
  addWindow(w / 2 - 1.35, h * 0.55, d / 2 + 0.07, 0);
  addWindow(w / 2 + 0.07, h * 0.55, 0, Math.PI / 2, 1.0, 1.0);
  addWindow(-w / 2 - 0.07, h * 0.55, 0, -Math.PI / 2, 1.0, 1.0);

  // door + wreath + step
  const door = new THREE.Mesh(new RoundedBoxGeometry(1.25, 2.2, 0.16, 3, 0.06), MAT.door);
  door.position.set(0, 1.1 + 0.2, d / 2 + 0.04); g.add(door);
  const knob = new THREE.Mesh(sphere(0.06), MAT.gold); knob.position.set(0.42, 1.25, d / 2 + 0.16); g.add(knob);
  const dw = wreath(0.9); dw.position.set(0, 1.85, d / 2 + 0.17); g.add(dw);
  const step = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.22, 0.9, 2, 0.08), MAT.stone); step.position.set(0, 0.11, d / 2 + 0.45); g.add(step);
  const doorLight = new THREE.PointLight(0xffb066, 6, 7, 1.7); doorLight.position.set(0, 2.8, d / 2 + 1.0); g.add(doorLight);
  const lantern = new THREE.Mesh(sphere(0.12), MAT.lampGlow); lantern.position.set(-0.95, 2.4, d / 2 + 0.25); g.add(lantern);

  // sign
  const signM = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.85), new THREE.MeshStandardMaterial({ map: signTexture(sign, { bg: signColor }), roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.12, emissiveMap: signTexture(sign, { bg: signColor }) }));
  signM.position.set(0, h + 1.55, d / 2 - 0.1);
  g.add(signM);
  const signBack = new THREE.Mesh(new RoundedBoxGeometry(3.0, 1.0, 0.12, 2, 0.05), MAT.wood);
  signBack.position.set(0, h + 1.55, d / 2 - 0.18); g.add(signBack);
  [-1.1, 1.1].forEach(px => {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8), MAT.wood);
    sp.position.set(px, h + 0.85, d / 2 - 0.2); g.add(sp);
  });
  const signSnow = new THREE.Mesh(new RoundedBoxGeometry(3.0, 0.12, 0.3, 2, 0.05), MAT.snowSoft);
  signSnow.position.set(0, h + 2.1, d / 2 - 0.16); g.add(signSnow);

  if (chimney) {
    const ch = new THREE.Mesh(new RoundedBoxGeometry(0.8, 2.2, 0.8, 2, 0.08), MAT.stoneDark);
    ch.position.set(w * 0.28, h + 1.6, -d * 0.18); g.add(ch);
    const chs = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.2, 0.95, 2, 0.09), MAT.snowSoft);
    chs.position.set(w * 0.28, h + 2.75, -d * 0.18); g.add(chs);
  }

  g.position.set(x, 0, z); g.rotation.y = ry;
  shadows(g);
  signM.castShadow = false;
  ctx.group.add(g);
  ctx.colliders.push({ type: 'box', x, z, hw: w / 2 + 0.3, hd: d / 2 + 0.3, rot: ry });

  if (chimney) {
    g.updateMatrixWorld(true);
    const top = new THREE.Vector3(w * 0.28, h + 3.0, -d * 0.18).applyMatrix4(g.matrix);
    const smoke = new Riser({ count: 26, origin: top, color: 0xdfe3ee, size: 2.4, life: 5, rise: 0.7, spread: 0.2, opacity: 0.35, drift: 1.6 });
    ctx.group.add(smoke.points);
    ctx.updaters.push((dt, t) => smoke.update(dt, t));
  }
  // world-space position of the doorstep (for portals)
  const doorPos = new THREE.Vector3(0, 0, d / 2 + 1.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(new THREE.Vector3(x, 0, z));
  return { group: g, doorPos };
}

// ---------------- frozen pond ----------------
export function pond(ctx, x, z, r = 4) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 48; i++) {
    const a = i / 48 * Math.PI * 2;
    const rr = r * (1 + Math.sin(a * 3) * 0.08 + Math.cos(a * 5) * 0.05);
    if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const ice = new THREE.Mesh(new THREE.ShapeGeometry(shape, 48), new THREE.MeshPhysicalMaterial({ color: 0x9fd8ff, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.92 }));
  ice.rotation.x = -Math.PI / 2; ice.position.set(x, 0.03, z);
  ice.receiveShadow = true;
  ctx.group.add(ice);
  // snow rim
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 1.02, 0.28, 10, 64), MAT.snowSoft);
  rim.rotation.x = -Math.PI / 2; rim.scale.z = 0.4; rim.position.set(x, 0.02, z);
  rim.receiveShadow = true;
  ctx.group.add(rim);
  return ice;
}

// ---------------- room exit portal ----------------
export function portal(ctx, x, z, label, color = 0x7fe3ff) {
  const g = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.5), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 48), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { color: { value: new THREE.Color(color) }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'uniform vec3 color; uniform float time; varying vec2 vUv; void main(){ float a=(1.0-vUv.y)*(0.55+0.25*sin(vUv.x*40.0+time*3.0)); gl_FragColor=vec4(color*1.6, a*0.55);}'
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.05, 2.4, 40, 1, true), beamMat);
  beam.position.y = 1.2; g.add(beam);
  // signpost
  const post = new THREE.Mesh(new RoundedBoxGeometry(0.16, 2.4, 0.16, 2, 0.04), MAT.wood);
  post.position.set(1.5, 1.2, 0); g.add(post);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.62), new THREE.MeshStandardMaterial({ map: signTexture(label, { bg: '#1c4f8f', h: 150 }), roughness: 0.6, side: THREE.DoubleSide }));
  board.position.set(1.5, 2.2, 0.1); g.add(board);
  const pcap = new THREE.Mesh(sphere(0.14), MAT.snowSoft); pcap.scale.y = 0.6; pcap.position.set(1.5, 2.42, 0); g.add(pcap);
  g.position.set(x, 0, z);
  ctx.group.add(g);
  ctx.updaters.push((dt, t) => { beamMat.uniforms.time.value = t; ring.scale.setScalar(1 + Math.sin(t * 3) * 0.05); });
  return g;
}

// Billboard that always faces the camera (used for portal labels if needed)
export function faceCamera(obj, camera) { obj.quaternion.copy(camera.quaternion); }
