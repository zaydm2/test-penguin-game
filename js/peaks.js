// Frosty Peaks: an easy parkour course of floating snowy islands above a sea of clouds.
// Each platform registers itself in ctx.platforms so main.js can stand on it / bump into it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAT, pineTree, lightString, candyCane, lampPost, snowman, portal, giftBox, makeBow } from './props.js';
import { noise2, fbm, signTexture, softDot } from './textures.js';

const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
const iceMat = new THREE.MeshPhysicalMaterial({ color: 0x9fdcff, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.25, emissive: 0x1a5a9a, emissiveIntensity: 0.22, sheen: 0.4, sheenColor: 0xd8f4ff });
const padMat = new THREE.MeshPhysicalMaterial({ color: 0xff5fa2, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, sheen: 0.6, sheenColor: 0xffc0dc, emissive: 0x5a0830, emissiveIntensity: 0.3 });
const dotMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, clearcoat: 1 });
const icicleGeo = new THREE.ConeGeometry(0.07, 0.5, 6); icicleGeo.rotateX(Math.PI); icicleGeo.translate(0, -0.25, 0);

function shade(g) { g.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); }

// jagged rocky cone that hangs under an island, snow-dusted near the top
function rockUnderside(r, seed) {
  const h = r * 1.4 + 1.2;
  const geo = new THREE.ConeGeometry(r * 0.97, h, 10, 5);
  geo.rotateX(Math.PI);
  geo.translate(0, -h / 2 - 0.3, 0);
  const p = geo.attributes.position;
  const col = [];
  const rock = new THREE.Color(0x6c7592), rockDark = new THREE.Color(0x454b63), snow = new THREE.Color(0xeef4ff);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const top = y > -0.35;
    const k = top ? 1 : 1 + noise2(a * 2.5 + seed, y * 0.7) * 0.28;
    p.setXYZ(i, x * k, y + (top ? 0 : noise2(a * 4, seed) * 0.25), z * k);
    const t = THREE.MathUtils.clamp(-y / h, 0, 1);
    const c = t < 0.12 ? snow.clone() : rock.clone().lerp(rockDark, t);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo.toNonIndexed(), rockMat);
}

function addIcicles(g, pts) {
  const im = new THREE.InstancedMesh(icicleGeo, MAT.icicle, pts.length);
  const d = new THREE.Object3D();
  pts.forEach(([x, y, z], i) => { d.position.set(x, y, z); d.scale.set(1, 0.6 + Math.random() * 1.2, 1); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
  g.add(im);
}

// round floating island with a flat snowy top at height `top`
function island(ctx, x, z, top, r, seed = 0) {
  const g = new THREE.Group();
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.96, 0.45, 56), MAT.snow);
  cap.position.y = -0.225; g.add(cap);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r - 0.05, 0.17, 10, 64), MAT.snowSoft);
  rim.rotation.x = Math.PI / 2; rim.position.y = -0.14; rim.scale.z = 0.8; g.add(rim);
  g.add(rockUnderside(r, seed + x * 0.3));
  const n = Math.round(r * 5), ic = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + Math.random() * 0.3; ic.push([Math.cos(a) * (r - 0.1), -0.42, Math.sin(a) * (r - 0.1)]); }
  addIcicles(g, ic);
  // a few soft snow lumps on top for detail
  for (let i = 0; i < Math.round(r * 1.5); i++) {
    const a = Math.random() * Math.PI * 2, d = (0.55 + Math.random() * 0.35) * r;
    const lump = new THREE.Mesh(new THREE.SphereGeometry(0.25 + Math.random() * 0.25, 12, 8), MAT.snowSoft);
    lump.scale.y = 0.35; lump.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); g.add(lump);
  }
  g.position.set(x, top, z);
  shade(g);
  ctx.group.add(g);
  const plat = { type: 'cyl', x, z, r, top, bottom: top - 1.2, mesh: g };
  ctx.platforms.push(plat);
  return plat;
}

// rectangular ice block with a snow cushion on top; optionally slides side to side
function iceBlock(ctx, x, z, top, w, d, move = null) {
  const g = new THREE.Group();
  const ice = new THREE.Mesh(new RoundedBoxGeometry(w, 0.85, d, 3, 0.14), iceMat); ice.position.y = -0.52; g.add(ice);
  const cap = new THREE.Mesh(new RoundedBoxGeometry(w - 0.04, 0.24, d - 0.04, 3, 0.11), MAT.snowSoft); cap.position.y = -0.12; g.add(cap);
  const ic = [];
  for (let i = 0; i < Math.round(w * 2.5); i++) ic.push([(Math.random() - 0.5) * (w - 0.3), -0.92, (Math.random() < 0.5 ? -1 : 1) * (d / 2 - 0.15)]);
  addIcicles(g, ic);
  g.position.set(x, top, z);
  shade(g);
  ctx.group.add(g);
  const plat = { type: 'box', x, z, hw: w / 2, hd: d / 2, rot: 0, top, bottom: top - 1.0, mesh: g };
  if (move) {
    // little glowing rails show where it slides
    const rail = new THREE.Mesh(new THREE.BoxGeometry(move.amp * 2 + w, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.4, 2.2), transparent: true, opacity: 0.5 }));
    rail.position.set(x, top - 1.2, z); ctx.group.add(rail);
    plat.dx = 0; plat.dz = 0;
    ctx.updaters.push((dt, t) => {
      const nx = x + Math.sin(t * move.speed + (move.phase || 0)) * move.amp;
      plat.dx = Math.abs(nx - plat.x) < 0.5 ? nx - plat.x : 0;
      plat.x = nx; g.position.x = nx;
    });
  }
  ctx.platforms.push(plat);
  return plat;
}

// springy candy mushroom: lands you high in the air
function bouncePad(ctx, x, z, top, r, power) {
  island(ctx, x, z, top - 0.32, r + 0.35, 3); // you can stand on the rim; the dome itself bounces
  const g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2), padMat);
  dome.scale.y = 0.32; g.add(dome);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2, d = i === 0 ? 0 : r * 0.62;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.14, 12, 8), dotMat);
    dot.position.set(Math.cos(a) * d, Math.sqrt(r * r - d * d), Math.sin(a) * d);
    dot.scale.set(1, 1.1, 1);
    dome.add(dot);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r * 0.8, 0.18, 32), MAT.snowSoft); stem.position.y = -0.05; g.add(stem);
  g.position.set(x, top - 0.32, z);
  shade(g);
  ctx.group.add(g);
  const plat = { type: 'cyl', x, z, r: r + 0.1, top, bottom: top - 1.2, bounce: power, squish: 0 };
  ctx.platforms.push(plat);
  ctx.updaters.push(dt => {
    plat.squish *= Math.pow(0.004, dt);
    dome.scale.y = 0.32 * (1 - plat.squish * 0.55 + Math.sin(plat.squish * 12) * 0.08 * plat.squish);
    dome.scale.x = dome.scale.z = 1 + plat.squish * 0.15;
  });
  return plat;
}

// checkpoint flag that lights up green when reached
function checkpoint(ctx, x, z, top, r, fx, fz) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.2, 10), MAT.iron); pole.position.y = 1.6; g.add(pole);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), MAT.gold); knob.position.y = 3.25; g.add(knob);
  const flagMat = new THREE.MeshPhysicalMaterial({ color: 0x9aa3b8, roughness: 0.6, sheen: 1, side: THREE.DoubleSide, emissive: 0x000000 });
  const flagGeo = new THREE.PlaneGeometry(1.2, 0.75, 10, 4); flagGeo.translate(0.6, 0, 0);
  const flag = new THREE.Mesh(flagGeo, flagMat); flag.position.y = 2.75; g.add(flag);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(0.3, 2, 0.9), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.setScalar(2.4); glow.position.y = 2.8; g.add(glow);
  const base = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.snowSoft); base.scale.y = 0.5; g.add(base);
  g.position.set(fx, top, fz);
  shade(g); glow.castShadow = false;
  ctx.group.add(g);
  ctx.colliders.push({ x: fx, z: fz, r: 0.2 });
  const base0 = flagGeo.attributes.position.array.slice();
  ctx.updaters.push((dt, t) => {
    const p = flagGeo.attributes.position;
    for (let i = 0; i < p.count; i++) { const px = base0[i * 3]; p.setZ(i, Math.sin(px * 4 - t * 6) * 0.1 * px); }
    p.needsUpdate = true; flagGeo.computeVertexNormals();
  });
  return {
    x, z, y: top, r,
    setLit(on) {
      flagMat.color.set(on ? 0x2fe07a : 0x9aa3b8);
      flagMat.emissive.set(on ? 0x0b6b34 : 0x000000);
      glow.material.opacity = on ? 0.8 : 0;
    }
  };
}

function arch(ctx, x, z, top, w, label, colorBg) {
  const g = new THREE.Group();
  [-1, 1].forEach(s => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.4, 16), new THREE.MeshPhysicalMaterial({ map: candyStripe(), roughness: 0.25, clearcoat: 1 }));
    post.position.set(s * w / 2, 1.7, 0); g.add(post);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), MAT.gold); cap.position.set(s * w / 2, 3.45, 0); g.add(cap);
    ctx.colliders.push({ x: x + s * w / 2, z, r: 0.2 });
  });
  const board = new THREE.Mesh(new RoundedBoxGeometry(w * 0.8, 0.8, 0.12, 2, 0.05), new THREE.MeshStandardMaterial({ map: signTexture(label, { bg: colorBg, w: 640, h: 150 }), roughness: 0.5 }));
  board.position.y = 3.0; g.add(board);
  const garland = new THREE.Mesh(new THREE.TorusGeometry(w / 2, 0.11, 8, 40, Math.PI), MAT.leaf);
  garland.position.y = 2.95; garland.scale.y = 0.35; g.add(garland);
  const bow = makeBow(0.7); bow.position.set(0, 3.45, 0.1); g.add(bow);
  g.position.set(x, top, z);
  shade(g);
  ctx.group.add(g);
  lightString(ctx, new THREE.Vector3(x - w / 2, top + 3.3, z + 0.05), new THREE.Vector3(x + w / 2, top + 3.3, z + 0.05), { sag: 0.5, count: 12 });
  return g;
}

let _stripe;
function candyStripe() {
  if (_stripe) return _stripe;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#d62839';
  for (let i = -64; i < 128; i += 22) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 10, 0); g.lineTo(i + 10 + 64, 64); g.lineTo(i + 64, 64); g.fill(); }
  _stripe = new THREE.CanvasTexture(c); _stripe.colorSpace = THREE.SRGBColorSpace;
  _stripe.wrapS = _stripe.wrapT = THREE.RepeatWrapping; _stripe.repeat.set(1, 5);
  return _stripe;
}

function cloudTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // tileable-ish fbm by sampling on a torus
    const u = x / S * Math.PI * 2, v = y / S * Math.PI * 2;
    const n = fbm(Math.cos(u) * 2 + 10, Math.sin(u) * 2 + Math.cos(v) * 2, 5) * 0.6 + fbm(Math.sin(v) * 2 + 5, Math.cos(u) * 1.5, 4) * 0.4;
    const k = THREE.MathUtils.clamp(n * 1.4 + 0.15, 0, 1);
    const i = (y * S + x) * 4;
    img.data[i] = 205 + k * 50; img.data[i + 1] = 190 + k * 62; img.data[i + 2] = 230 + k * 25; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6);
  return t;
}

function mountains(ctx) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  const rock = new THREE.Color(0x5b6488), snow = new THREE.Color(0xf4f6ff), dusk = new THREE.Color(0xb59ad6);
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2 + Math.random() * 0.2;
    const d = 110 + Math.random() * 70;
    const h = 45 + Math.random() * 55, r = h * (0.55 + Math.random() * 0.25);
    const geo = new THREE.ConeGeometry(r, h, 9, 6);
    const p = geo.attributes.position, col = [];
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      const ang = Math.atan2(z, x), t = (y + h / 2) / h;
      const j = t > 0.98 ? 1 : 1 + noise2(ang * 3 + i, y * 0.08) * 0.25;
      p.setXYZ(k, x * j, y, z * j);
      const c = t > 0.62 + noise2(ang * 5, i) * 0.08 ? snow : rock.clone().lerp(dusk, 0.35 * (1 - t));
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo.toNonIndexed(), mat);
    m.position.set(Math.cos(a) * d, h / 2 - 22, Math.sin(a) * d - 35);
    m.rotation.y = Math.random() * 3;
    ctx.group.add(m);
  }
}

function clouds(ctx) {
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ map: cloudTexture(), roughness: 1, emissive: 0x3a2850, emissiveIntensity: 0.6 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, -16, -35);
  ctx.group.add(sea);
  // puffy cloud clusters drifting below and around the course
  const puffGeo = new THREE.SphereGeometry(1, 18, 12);
  const puffMat = new THREE.MeshStandardMaterial({ color: 0xf4ecff, roughness: 1, emissive: 0x2a2040, emissiveIntensity: 0.5 });
  const list = [];
  for (let c = 0; c < 46; c++) {
    const far = c > 30;
    const cx = (Math.random() - 0.5) * (far ? 160 : 60), cz = 8 - Math.random() * (far ? 140 : 90);
    if (Math.abs(cx) < (far ? 28 : 7)) continue;
    const cy = far ? -6 + Math.random() * 18 : -14 + Math.random() * 6;
    const s = far ? 3 + Math.random() * 4 : 1.6 + Math.random() * 2.2;
    for (let k = 0; k < 5; k++) list.push([cx + (k - 2) * s * 0.9, cy + (k % 2) * s * 0.3 - Math.abs(k - 2) * s * 0.15, cz + (Math.random() - 0.5) * s, s * (k === 2 ? 1.3 : 0.8 + Math.random() * 0.3)]);
  }
  const im = new THREE.InstancedMesh(puffGeo, puffMat, list.length);
  const d = new THREE.Object3D();
  const base = list.map(([x, y, z, s], i) => { d.position.set(x, y, z); d.scale.set(s, s * 0.7, s); d.updateMatrix(); im.setMatrixAt(i, d.matrix); return { x, y, z, s }; });
  ctx.group.add(im);
  let acc = 0;
  ctx.updaters.push((dt, t) => {
    acc += dt; if (acc < 0.05) return; acc = 0; // slow drift, no need to update every frame
    base.forEach((b, i) => { d.position.set(b.x + Math.sin(t * 0.05 + b.z) * 3, b.y + Math.sin(t * 0.3 + b.x) * 0.3, b.z); d.scale.set(b.s, b.s * 0.7, b.s); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    im.instanceMatrix.needsUpdate = true;
  });
}

// floating paper lanterns that glow in the dusk
function lanterns(ctx, spots) {
  const mats = [0xffb25e, 0xff7a7a, 0xffe08a].map(c => new THREE.MeshStandardMaterial({ color: 0x3a1a00, emissive: c, emissiveIntensity: 2.2 }));
  const list = spots.map(([x, y, z], i) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.6, 12), mats[i % 3]); g.add(body);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.28, 0.08, 12), MAT.iron); top.position.y = 0.33; g.add(top);
    g.position.set(x, y, z); ctx.group.add(g);
    return { g, y, ph: Math.random() * 6 };
  });
  ctx.updaters.push((dt, t) => list.forEach(l => { l.g.position.y = l.y + Math.sin(t * 0.9 + l.ph) * 0.3; l.g.rotation.y = t * 0.3 + l.ph; }));
}

export function buildPeaks(ctx) {
  ctx.platforms = [];
  clouds(ctx);
  mountains(ctx);

  // ---- start island ----
  island(ctx, 0, 3, 0, 7.2, 1);
  pineTree(ctx, -5.2, 6.2, 0.55, 0); pineTree(ctx, 5.4, 0.8, 0.5, 0); pineTree(ctx, -5.6, 1.2, 0.45, 0);
  snowman(ctx, 5.2, 6.5, -0.6).scale.setScalar(0.8);
  candyCane(ctx, -2.3, -2.6, 1.4, 0); candyCane(ctx, 2.3, -2.6, 1.4, Math.PI);
  lampPost(ctx, -3.4, 8.4, { light: true });
  arch(ctx, 0, -2.2, 0, 4.6, 'START ▸', '#1d6b3f');
  // glowing start line
  const line = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.22), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.0, 0.8) }));
  line.rotation.x = -Math.PI / 2; line.position.set(0, 0.03, -2.2); ctx.group.add(line);
  // controls sign
  const sg = new THREE.Group();
  const post = new THREE.Mesh(new RoundedBoxGeometry(0.14, 1.6, 0.14, 2, 0.04), MAT.wood); post.position.y = 0.8; sg.add(post);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.6), new THREE.MeshStandardMaterial({ map: signTexture('Space = Jump · R = Restart', { bg: '#1c4f8f', w: 700, h: 150 }), roughness: 0.6, side: THREE.DoubleSide }));
  board.position.y = 1.55; sg.add(board);
  sg.position.set(3.6, 0, 3.4); sg.rotation.y = -0.5; shade(sg); ctx.group.add(sg);
  ctx.colliders.push({ x: 3.6, z: 3.4, r: 0.2 });
  const giftPile = giftBox(0.6, '#2a5bd7', '#ffffff'); giftPile.position.set(-4.6, 0, 3.6); ctx.group.add(giftPile);
  const gp2 = giftBox(0.4, '#c8102e', '#ffd24a'); gp2.position.set(-4.0, 0, 4.2); gp2.rotation.y = 0.6; ctx.group.add(gp2);

  portal(ctx, -4, 7.2, 'Town Square', 0xffb35c);

  // ---- the course (z goes negative, climbing up) ----
  island(ctx, 0, -6.6, 0.3, 1.6, 2);
  island(ctx, 2.4, -10.2, 0.8, 1.4, 3);
  iceBlock(ctx, 0, -14.2, 1.3, 3.2, 2.2);
  island(ctx, -2.6, -17.8, 1.9, 1.3, 4);
  island(ctx, -2.4, -22.6, 2.2, 2.6, 5);
  const cp1 = checkpoint(ctx, -2.4, -22.6, 2.2, 2.6, -4.0, -23.4);
  iceBlock(ctx, 0, -27.4, 2.2, 2.4, 2.4, { amp: 3, speed: 0.9 });
  island(ctx, 2.2, -31.6, 2.6, 1.5, 6);
  bouncePad(ctx, 2.2, -35.6, 2.4, 1.2, 14.5);
  iceBlock(ctx, 0, -40.6, 5.8, 4.4, 3.2);
  island(ctx, 0, -45.8, 6.0, 2.4, 7);
  const cp2 = checkpoint(ctx, 0, -45.8, 6.0, 2.4, -1.5, -46.8);
  island(ctx, 2.6, -50.2, 6.5, 0.95, 8);
  island(ctx, -0.2, -53.4, 7.0, 0.95, 9);
  island(ctx, 2.4, -56.6, 7.5, 0.95, 10);
  island(ctx, 5.6, -54.6, 7.0, 0.9, 11); // side pillar with a gift
  iceBlock(ctx, 0, -60.6, 7.5, 2.4, 2.4, { amp: 2.6, speed: 1.1, phase: 1.5 });
  bouncePad(ctx, 0, -64.8, 7.3, 1.25, 14);

  // ---- summit ----
  island(ctx, 0, -71.5, 10, 4.6, 12);
  arch(ctx, 0, -67.6, 10, 4.4, 'SUMMIT! ★', '#8a1f2b');
  pineTree(ctx, -3.0, -73.2, 0.6, 10); pineTree(ctx, 3.1, -73.6, 0.55, 10);
  // big golden bell that rings when you finish
  const bellG = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.09, 8, 32, Math.PI), MAT.wood); frame.position.y = 2.4; bellG.add(frame);
  [-1, 1].forEach(s => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.4, 8), MAT.wood); leg.position.set(s, 1.2, 0); bellG.add(leg); });
  const bellPivot = new THREE.Group(); bellPivot.position.y = 3.3; bellG.add(bellPivot);
  const bellGeo = new THREE.LatheGeometry([[0, 0], [0.25, -0.05], [0.3, -0.35], [0.42, -0.7], [0.6, -0.9], [0.62, -0.98], [0, -0.98]].map(([x, y]) => new THREE.Vector2(x, y)), 32);
  const bell = new THREE.Mesh(bellGeo, MAT.gold); bellPivot.add(bell);
  const bow = makeBow(0.6); bow.position.set(0, 0.05, 0.25); bellPivot.add(bow);
  bellG.position.set(0, 10, -73.4); shade(bellG); ctx.group.add(bellG);
  ctx.colliders.push({ x: -1, z: -73.4, r: 0.2 }, { x: 1, z: -73.4, r: 0.2 });
  let swing = 0;
  ctx.updaters.push((dt, t) => { swing *= Math.pow(0.25, dt); bellPivot.rotation.z = Math.sin(t * 7) * swing * 0.6; });
  portal(ctx, -3.2, -70.2, 'Town Square', 0xffb35c).position.y = 10;
  portal(ctx, 3.4, -70.2, '↺ Run again', 0x7fe3ff).position.y = 10;

  // fairy lights strung along the course for a festive glow
  // (strung between the arch posts and the checkpoint flag poles)
  lightString(ctx, new THREE.Vector3(-2.3, 3.4, -2.2), new THREE.Vector3(-4.0, 5.4, -23.4), { sag: 2.0, count: 24 });
  lightString(ctx, new THREE.Vector3(-4.0, 5.4, -23.4), new THREE.Vector3(-1.5, 9.2, -46.8), { sag: 2.4, count: 26 });
  lightString(ctx, new THREE.Vector3(-1.5, 9.2, -46.8), new THREE.Vector3(-2.2, 13.4, -67.6), { sag: 2.4, count: 24 });
  lanterns(ctx, [[-6, 4, -12], [6, 5, -20], [-6.5, 7, -34], [6.5, 9, -43], [-5.5, 11, -57], [6.5, 12, -64], [-7, 3, 0], [7.5, 2.5, -6]]);

  ctx.parkour = {
    startZ: -2.2,
    checkpoints: [cp1, cp2],
    finish: { x: 0, z: -71.5, y: 10, r: 4.4, ring() { swing = 1; } }
  };
  ctx.exits = [
    { x: -4, z: 7.2, target: 'town', spawn: [-5, 10.2] },
    { x: -3.2, z: -70.2, y: 10, target: 'town', spawn: [-5, 10.2] },
    { x: 3.4, z: -70.2, y: 10, target: 'peaks', spawn: null }
  ];
}
