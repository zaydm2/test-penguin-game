// Penguin + Snowpuff (pet) builders, outfits and animation.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { featherNormal, knitNormal, giftTexture, noise3, irisTexture, furAlpha } from './textures.js';

export const COLORS = [
  { name: 'Classic Blue', hex: 0x2470d6 },
  { name: 'Berry Pink', hex: 0xe9559a },
  { name: 'Mint', hex: 0x2bb58c },
  { name: 'Lavender', hex: 0x8a63f0 },
  { name: 'Sunset', hex: 0xf07a2e },
  { name: 'Gold', hex: 0xe8b60c },
  { name: 'Cranberry', hex: 0xd83a3a },
  { name: 'Midnight', hex: 0x2b3650 },
  { name: 'Evergreen', hex: 0x1f7a4d },
  { name: 'Frost', hex: 0x8fd3f4 }
];

export const HATS = [
  { id: 'santa', label: '🎅 Santa Hat' },
  { id: 'elf', label: '🧝 Elf Hat' },
  { id: 'antlers', label: '🦌 Antlers' },
  { id: 'beanie', label: '🧶 Beanie' },
  { id: 'propeller', label: '🌀 Propeller' },
  { id: 'crown', label: '👑 Crown' },
  { id: 'summit', label: '🏔️ Summit Crown' },
  { id: 'earmuffs', label: '🎧 Earmuffs' },
  { id: 'beret', label: '🎨 Beret' },
  { id: 'none', label: 'None' },
  // villager-only hats (not in the wardrobe)
  { id: 'tophat', label: '🎩 Top Hat', npc: true },
  { id: 'captain', label: '⚓ Captain Cap', npc: true }
];

export const SCARVES = [
  { id: 'red', label: 'Red', hex: 0xd62839 },
  { id: 'candy', label: 'Candy Cane', hex: 0xffffff },
  { id: 'green', label: 'Pine', hex: 0x1f8a5b },
  { id: 'blue', label: 'Ice', hex: 0x3a86ff },
  { id: 'longtail', label: 'Long-Tail', hex: 0xf2a93b },
  { id: 'aurora', label: 'Aurora', hex: 0x47e0b0 },
  { id: 'none', label: 'None' }
];

export const PUFFS = [
  { id: 'blue', label: 'Blue', hex: 0x3b9eff },
  { id: 'pink', label: 'Pink', hex: 0xff6eb4 },
  { id: 'gold', label: 'Gold', hex: 0xffcc33 },
  { id: 'purple', label: 'Purple', hex: 0x9c5cff },
  { id: 'white', label: 'Snow', hex: 0xf4f8ff },
  { id: 'none', label: 'None' }
];

// ---------------- shared materials ----------------
const M = {
  white: new THREE.MeshPhysicalMaterial({ color: 0xfbfdff, roughness: 0.6, sheen: 0.8, sheenColor: 0xffffff, sheenRoughness: 0.5 }),
  fluff: new THREE.MeshPhysicalMaterial({ color: 0xdfe6f2, roughness: 0.7, sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.4 }),
  orange: new THREE.MeshPhysicalMaterial({ color: 0xffa21a, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.25 }),
  sclera: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05 }),
  pupil: new THREE.MeshPhysicalMaterial({ color: 0x0d1424, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 }),
  glint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  blush: new THREE.MeshBasicMaterial({ color: 0xff7aa8, transparent: true, opacity: 0.35, depthWrite: false }),
  santaRed: new THREE.MeshPhysicalMaterial({ color: 0xc4122f, roughness: 0.75, sheen: 1, sheenColor: 0xff8080, sheenRoughness: 0.35 }),
  elfGreen: new THREE.MeshPhysicalMaterial({ color: 0x1d8a4a, roughness: 0.75, sheen: 1, sheenColor: 0x9dffb0, sheenRoughness: 0.35 }),
  fur: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.95, sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.9 }),
  gold: new THREE.MeshPhysicalMaterial({ color: 0xffc843, metalness: 1, roughness: 0.18, clearcoat: 0.6 }),
  antler: new THREE.MeshPhysicalMaterial({ color: 0x8a5a33, roughness: 0.7 }),
  band: new THREE.MeshPhysicalMaterial({ color: 0x5b2a16, roughness: 0.5, clearcoat: 0.5 }),
  gemR: new THREE.MeshPhysicalMaterial({ color: 0xff1744, roughness: 0.02, clearcoat: 1, metalness: 0.2 }),
  gemB: new THREE.MeshPhysicalMaterial({ color: 0x2979ff, roughness: 0.02, clearcoat: 1, metalness: 0.2 }),
  propRed: new THREE.MeshPhysicalMaterial({ color: 0xe63946, roughness: 0.4, clearcoat: 0.6 }),
  propYel: new THREE.MeshPhysicalMaterial({ color: 0xffd23f, roughness: 0.4, clearcoat: 0.6 }),
  propBlu: new THREE.MeshPhysicalMaterial({ color: 0x3a86ff, roughness: 0.4, clearcoat: 0.6 })
};

const featherTex = featherNormal().clone();
featherTex.repeat.set(6, 4);
featherTex.needsUpdate = true;

const bodyMatCache = new Map();
function bodyMaterial(hex) {
  if (!bodyMatCache.has(hex)) {
    bodyMatCache.set(hex, new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 0.55,
      sheen: 0.7,
      sheenColor: new THREE.Color(hex).lerp(new THREE.Color(0xffffff), 0.6),
      sheenRoughness: 0.45,
      normalMap: featherTex,
      normalScale: new THREE.Vector2(0.25, 0.25)
    }));
  }
  return bodyMatCache.get(hex);
}

// ---------------- shared geometries ----------------
function latheFrom(points2, segments = 48) {
  const curve = new THREE.SplineCurve(points2.map(([x, y]) => new THREE.Vector2(x, y)));
  const pts = curve.getPoints(64).map(p => new THREE.Vector2(Math.max(0, p.x), p.y));
  return new THREE.LatheGeometry(pts, segments);
}

const G = {};
G.body = latheFrom([[0, 0.02], [0.36, 0.06], [0.6, 0.24], [0.68, 0.55], [0.65, 0.88], [0.55, 1.15], [0.47, 1.36], [0.3, 1.5], [0, 1.56]]);
G.body.scale(1, 1, 0.9);
G.head = new THREE.SphereGeometry(0.52, 48, 36);
G.head.scale(1, 0.96, 0.92);
G.belly = new THREE.SphereGeometry(0.6, 40, 30);
G.belly.scale(0.98, 1.12, 0.62);
G.face = new THREE.SphereGeometry(0.5, 40, 30);
G.face.scale(0.8, 0.6, 0.6);
G.eye = new THREE.SphereGeometry(0.12, 24, 18);
G.pupil = new THREE.SphereGeometry(0.062, 20, 14);
G.glint = new THREE.SphereGeometry(0.022, 10, 8);
G.blush = new THREE.CircleGeometry(0.075, 20);
G.flipper = new THREE.SphereGeometry(1, 28, 20);
G.flipper.scale(0.1, 0.42, 0.22);
G.footPad = new THREE.SphereGeometry(1, 24, 14);
G.footPad.scale(0.19, 0.065, 0.24);
G.toe = new THREE.SphereGeometry(0.075, 14, 10);
G.beakTop = new THREE.ConeGeometry(0.15, 0.3, 24);
G.beakTop.rotateX(Math.PI / 2);
G.beakTop.scale(1.25, 0.62, 1);
G.beakBot = new THREE.ConeGeometry(0.11, 0.2, 20);
G.beakBot.rotateX(Math.PI / 2);
G.beakBot.scale(1.2, 0.5, 1);

// A single leaf-shaped feather, slightly curled.
function featherGeometry(len = 0.32, wid = 0.09, curl = 0.25) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(wid, len * 0.25, wid * 0.9, len * 0.7, 0, len);
  s.bezierCurveTo(-wid * 0.9, len * 0.7, -wid, len * 0.25, 0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 3, curveSegments: 16 });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / len;
    p.setZ(i, p.getZ(i) + y * y * curl);
  }
  g.computeVertexNormals();
  return g;
}
G.featherLong = featherGeometry(0.34, 0.085, 0.22);
G.featherShort = featherGeometry(0.2, 0.07, 0.12);

// Fluffy displaced sphere (pompoms, fur brims, snowpuffs).
function fluffySphere(r, detail = 4, amount = 0.12, freq = 9) {
  let g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g); // share vertices so the fluff shades smoothly
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise3(v.x * freq, v.y * freq, v.z * freq);
    v.multiplyScalar(1 + (n - 0.5) * amount);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
G.pompom = fluffySphere(0.13, 4, 0.35, 14);

function furTorus(R, r) {
  const g = new THREE.TorusGeometry(R, r, 20, 64);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise3(v.x * 16, v.y * 16, v.z * 16);
    const ang = Math.atan2(v.y, v.x);
    const cx = Math.cos(ang) * R, cy = Math.sin(ang) * R;
    const dx = v.x - cx, dy = v.y - cy, dz = v.z;
    const k = 1 + (n - 0.5) * 0.45;
    p.setXYZ(i, cx + dx * k, cy + dy * k, dz * k);
  }
  g.computeVertexNormals();
  return g;
}
G.brim = furTorus(0.43, 0.1);
G.brim.rotateX(Math.PI / 2);

// Floppy stocking-cap cone, bent so the tip droops to one side.
function floppyCone(baseR = 0.44, height = 0.78, droop = 0.42) {
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    pts.push(new THREE.Vector2(baseR * Math.pow(1 - t, 0.85) + 0.02 * (1 - t), t * height));
  }
  pts.push(new THREE.Vector2(0, height));
  const g = new THREE.LatheGeometry(pts, 40);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = y / height;
    const bend = Math.pow(t, 2.2);
    p.setX(i, p.getX(i) + bend * droop);
    p.setY(i, y - bend * droop * 0.55);
  }
  g.computeVertexNormals();
  return { geo: g, tip: new THREE.Vector3(droop, height - droop * 0.55, 0) };
}
G.santa = floppyCone(0.44, 0.8, 0.45);
G.elf = floppyCone(0.42, 1.0, 0.55);

function antlerGeo(side) {
  const group = new THREE.Group();
  const main = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(side * 0.12, 0.22, 0), new THREE.Vector3(side * 0.18, 0.45, -0.03), new THREE.Vector3(side * 0.32, 0.62, -0.05)
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(main, 20, 0.04, 10), M.antler));
  [[0.3, 0.12], [0.6, 0.14]].forEach(([t, l]) => {
    const p0 = main.getPoint(t);
    const branch = new THREE.CatmullRomCurve3([p0, p0.clone().add(new THREE.Vector3(-side * 0.05, l * 0.7, 0.04)), p0.clone().add(new THREE.Vector3(-side * 0.08, l, 0.02))]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(branch, 10, 0.03, 8), M.antler));
  });
  return group;
}

// ---------------- accessories ----------------
function buildHat(id) {
  const g = new THREE.Group();
  const shadow = o => { o.traverse(c => { if (c.isMesh) c.castShadow = true; }); return o; };
  if (id === 'santa' || id === 'elf') {
    const spec = id === 'santa' ? G.santa : G.elf;
    const cone = new THREE.Mesh(spec.geo, id === 'santa' ? M.santaRed : M.elfGreen);
    g.add(cone);
    const brim = new THREE.Mesh(G.brim, id === 'santa' ? M.fur : M.santaRed);
    brim.position.y = 0.02;
    g.add(brim);
    let tip;
    if (id === 'santa') tip = new THREE.Mesh(G.pompom, M.fur);
    else { tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 20, 16), M.gold); }
    tip.position.copy(spec.tip);
    g.add(tip);
    g.position.set(0, 0.3, -0.03);
    g.rotation.set(-0.22, 0, -0.08);
  } else if (id === 'antlers') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.035, 10, 48, Math.PI), M.band);
    band.rotation.y = Math.PI / 2;
    band.position.y = 0.05;
    g.add(band);
    const l = antlerGeo(-1); l.position.set(-0.3, 0.38, 0); g.add(l);
    const r = antlerGeo(1); r.position.set(0.3, 0.38, 0); g.add(r);
    g.position.set(0, 0.0, -0.05);
  } else if (id === 'beanie') {
    const knitMat = new THREE.MeshPhysicalMaterial({ color: 0x2a9d8f, roughness: 0.9, sheen: 1, sheenColor: 0xbff5ec, normalMap: knitNormal(), normalScale: new THREE.Vector2(0.8, 0.8) });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.5, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), knitMat);
    dome.scale.set(1.05, 0.95, 1.0);
    g.add(dome);
    const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.535, 0.535, 0.16, 40, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xf4f1de, roughness: 0.9, sheen: 1, normalMap: knitNormal(), side: THREE.DoubleSide }));
    fold.position.y = 0.05;
    g.add(fold);
    const pom = new THREE.Mesh(G.pompom, M.fur); pom.position.y = 0.52; g.add(pom);
    g.position.set(0, 0.1, -0.02);
    g.rotation.x = -0.12;
  } else if (id === 'propeller') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.47, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.propRed);
    g.add(cap);
    [0, 1, 2, 3].forEach(i => {
      const seg = new THREE.Mesh(new THREE.SphereGeometry(0.475, 8, 16, i * Math.PI / 2, Math.PI / 4, 0, Math.PI / 2), i % 2 ? M.propYel : M.propBlu);
      g.add(seg);
    });
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 32, 1, false, -Math.PI / 2, Math.PI), M.propBlu);
    visor.position.set(0, 0.02, 0.36); visor.scale.z = 0.9;
    g.add(visor);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.14), M.gold); stem.position.y = 0.52; g.add(stem);
    const prop = new THREE.Group(); prop.position.y = 0.6;
    [0, Math.PI].forEach(a => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.015, 0.09), a ? M.propYel : M.propRed);
      blade.position.x = Math.cos(a) * 0.21; blade.rotation.x = 0.3 * (a ? 1 : -1);
      prop.add(blade);
    });
    g.add(prop);
    g.userData.spinner = prop;
    g.position.set(0, 0.12, 0);
    g.rotation.x = -0.1;
  } else if (id === 'crown') {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.28, 0.18, 40, 1, true), M.gold);
    ring.material.side = THREE.DoubleSide;
    g.add(ring);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 12), M.gold);
      spike.position.set(Math.sin(a) * 0.29, 0.16, Math.cos(a) * 0.29);
      g.add(spike);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), M.gold);
      ball.position.set(Math.sin(a) * 0.29, 0.25, Math.cos(a) * 0.29);
      g.add(ball);
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), i % 2 ? M.gemB : M.gemR);
      gem.position.set(Math.sin(a) * 0.305, 0.0, Math.cos(a) * 0.305);
      g.add(gem);
    }
    g.position.set(0, 0.45, 0);
    g.rotation.z = 0.12;
  } else if (id === 'summit') {
    // gold-time reward: a band of little snow-capped peaks with a glowing star
    const band = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.3, 0), new THREE.Vector2(0.31, 0.05), new THREE.Vector2(0.3, 0.12), new THREE.Vector2(0.28, 0.14)], 40), M.gold);
    band.material.side = THREE.DoubleSide; g.add(band);
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2, h = i % 2 ? 0.17 : 0.24;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(0.075, h, 5), M.gold);
      peak.position.set(Math.sin(a) * 0.29, 0.12 + h / 2, Math.cos(a) * 0.29); g.add(peak);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.04, h * 0.35, 5), M.white);
      cap.position.set(Math.sin(a) * 0.29, 0.12 + h * 0.85, Math.cos(a) * 0.29); g.add(cap);
    }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.4, 0.9) }));
    star.position.set(0, 0.2, 0.31); star.scale.set(1, 1.3, 0.5); g.add(star);
    g.position.set(0, 0.42, 0); g.rotation.z = -0.1;
  } else if (id === 'earmuffs') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 10, 40, Math.PI), M.gold);
    band.rotation.y = Math.PI / 2; g.add(band);
    [-1, 1].forEach(sx => {
      const muff = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), M.fur);
      muff.position.set(sx * 0.43, 0, 0); muff.scale.set(0.7, 1, 1); g.add(muff);
    });
    g.position.set(0, 0.0, 0);
  } else if (id === 'beret') {
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xc0283c, roughness: 0.85, sheen: 1, sheenColor: 0xffb0b0, normalMap: knitNormal() });
    const cap = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0, 0.14), new THREE.Vector2(0.3, 0.12), new THREE.Vector2(0.44, 0.05), new THREE.Vector2(0.42, -0.01), new THREE.Vector2(0.3, -0.02)], 36), mat);
    cap.material.side = THREE.DoubleSide; g.add(cap);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.08, 8), mat); stalk.position.y = 0.17; g.add(stalk);
    g.position.set(0.04, 0.38, -0.02); g.rotation.set(-0.15, 0, 0.32);
  } else if (id === 'tophat') {
    // the Mayor's tall silk hat with a holly band
    const silk = new THREE.MeshPhysicalMaterial({ color: 0x1b1b24, roughness: 0.35, sheen: 0.6, sheenColor: 0x6a6a90, clearcoat: 0.5 });
    const crown = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0, 0.55), new THREE.Vector2(0.24, 0.55), new THREE.Vector2(0.255, 0.5), new THREE.Vector2(0.235, 0.1), new THREE.Vector2(0.25, 0.0)], 32), silk);
    g.add(crown);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 36), silk); g.add(brim);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.09, 32, 1, true), M.santaRed); band.position.y = 0.09; g.add(band);
    [-0.06, 0.06].forEach((x, i) => { const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6), M.elfGreen); leaf.scale.set(1.4, 0.4, 0.8); leaf.position.set(x, 0.1, 0.24); leaf.rotation.z = i ? -0.5 : 0.5; g.add(leaf); });
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), M.gemR); berry.position.set(0, 0.11, 0.26); g.add(berry);
    g.position.set(0, 0.36, -0.02); g.rotation.set(-0.08, 0, 0.1);
  } else if (id === 'captain') {
    // harbor captain's cap: white crown, navy band, glossy visor, brass anchor badge
    const top = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0, 0.24), new THREE.Vector2(0.36, 0.22), new THREE.Vector2(0.46, 0.17), new THREE.Vector2(0.4, 0.12)], 32), new THREE.MeshPhysicalMaterial({ color: 0xf6f6f0, roughness: 0.6 }));
    top.material.side = THREE.DoubleSide; g.add(top);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.38, 0.14, 32, 1, true), new THREE.MeshPhysicalMaterial({ color: 0x1d2b4f, roughness: 0.7, side: THREE.DoubleSide })); band.position.y = 0.06; g.add(band);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.025, 28, 1, false, -Math.PI / 2, Math.PI), new THREE.MeshPhysicalMaterial({ color: 0x111318, roughness: 0.15, clearcoat: 1 }));
    visor.position.set(0, 0.0, 0.3); visor.rotation.x = 0.25; visor.scale.z = 0.7; g.add(visor);
    const badge = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 16), M.gold); badge.position.set(0, 0.08, 0.4); g.add(badge);
    g.position.set(0, 0.3, -0.02); g.rotation.x = -0.1;
  }
  return shadow(g);
}

const scarfMats = {};
function scarfMaterial(id) {
  if (scarfMats[id]) return scarfMats[id];
  const s = SCARVES.find(s => s.id === id);
  const opts = { color: s.hex, roughness: 0.9, sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.6, normalMap: knitNormal(), normalScale: new THREE.Vector2(0.9, 0.9) };
  if (id === 'candy') { opts.map = giftTexture('#ffffff', '#d62839'); }
  if (id === 'longtail') { opts.map = giftTexture('#f2a93b', '#c8102e'); }
  if (id === 'aurora') { opts.emissive = new THREE.Color(0x1a8f78); opts.emissiveIntensity = 0.6; opts.sheenColor = new THREE.Color(0xb48cff); }
  return (scarfMats[id] = new THREE.MeshPhysicalMaterial(opts));
}

function buildScarf(id) {
  const g = new THREE.Group();
  if (id === 'none') return g;
  const mat = scarfMaterial(id);
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.11, 18, 48), mat);
  wrap.rotation.x = Math.PI / 2;
  wrap.scale.set(1, 0.9, 1.25);
  g.add(wrap);
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.42, 6, 14), mat);
  tail.scale.set(1.25, 1, 0.45);
  tail.position.set(0.22, -0.26, 0.4);
  tail.rotation.set(0.35, 0, 0.18);
  g.add(tail);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14), mat);
  knot.position.set(0.2, -0.02, 0.43);
  g.add(knot);
  // fringe
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09), mat);
    f.position.set(0.3 + (i - 1.5) * 0.04, -0.54, 0.5);
    f.rotation.x = 0.35;
    g.add(f);
  }
  // Long-Tail Scarf: a long knitted streamer that flutters behind you (and lets you glide longer)
  if (id === 'longtail' || id === 'aurora') {
    const pts = []; for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector3(-0.1, -0.05 - i * 0.02, -0.45 - i * 0.16));
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 24, 0.07, 8, false);
    geo.scale(1.3, 0.5, 1);
    const streamer = new THREE.Mesh(geo, mat);
    g.add(streamer);
    g.userData.streamer = streamer;
    g.userData.streamerBase = geo.attributes.position.array.slice();
  }
  g.traverse(c => { if (c.isMesh) c.castShadow = true; });
  g.position.y = 1.22;
  g.userData.tail = tail;
  return g;
}

// ---------------- big marbly eyes ----------------
// Dome = a disc pushed out into a shallow cap, keeping flat UVs so the iris texture maps cleanly.
function domeGeometry() {
  const g = new THREE.BufferGeometry();
  const rings = 10, segs = 40, pos = [], uv = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    const rr = r / rings;
    for (let k = 0; k <= segs; k++) {
      const a = k / segs * Math.PI * 2;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      pos.push(x, y, Math.sqrt(Math.max(0, 1 - rr * rr)));
      uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5);
    }
  }
  for (let r = 0; r < rings; r++) for (let k = 0; k < segs; k++) {
    const a = r * (segs + 1) + k, b = a + segs + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  g.setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
const DOME = domeGeometry();
const SPH = new THREE.SphereGeometry(1, 32, 24);
const EYE_STYLES = {
  ocean: ['#140f45', '#2f46c6', '#7fe6ff'],
  berry: ['#3a0b33', '#b23a8f', '#ffb0e6'],
  forest: ['#082a1c', '#1f8a55', '#9dffc8'],
  amber: ['#3a1a05', '#b8641a', '#ffe08a']
};
const irisMats = {};
function irisMaterial(style) {
  if (!irisMats[style]) {
    const tex = irisTexture(...EYE_STYLES[style]);
    irisMats[style] = new THREE.MeshPhysicalMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 });
  }
  return irisMats[style];
}
const corneaMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.0, metalness: 0, clearcoat: 1, clearcoatRoughness: 0, transparent: true, opacity: 0.06, depthWrite: false, envMapIntensity: 1.2 });
const catchMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.6) });

// One cute eye. w/h = half width/height of the eye white. The group's +z points out of the face.
export function makeEye(w, h, style = 'ocean', side = 1) {
  const eye = new THREE.Group();
  const scl = new THREE.Mesh(SPH, M.sclera); scl.scale.set(w, h, w * 0.5); eye.add(scl);
  const iw = w * 0.84, ih = h * 0.84, base = w * 0.38;
  const iris = new THREE.Mesh(DOME, irisMaterial(style)); iris.scale.set(iw, ih, w * 0.3); iris.position.z = base; eye.add(iris);
  const cornea = new THREE.Mesh(DOME, corneaMat); cornea.scale.set(w * 0.98, h * 0.98, w * 0.4); cornea.position.z = base; eye.add(cornea);
  const big = new THREE.Mesh(SPH, catchMat); big.scale.set(iw * 0.2, ih * 0.17, 0.004); big.position.set(iw * 0.28 * side, ih * 0.4, base + w * 0.31); big.rotation.z = -0.4 * side; eye.add(big);
  const small = new THREE.Mesh(SPH, catchMat); small.scale.set(iw * 0.08, ih * 0.07, 0.004); small.position.set(-iw * 0.32 * side, -ih * 0.35, base + w * 0.28); eye.add(small);
  return eye;
}

// ---------------- penguin ----------------
export function createPenguin(cfg) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const bodyMat = bodyMaterial((COLORS[cfg.colorIdx] || COLORS[0]).hex);

  const body = new THREE.Mesh(G.body, bodyMat);
  body.scale.y = 0.88; // chibi: shorter body, bigger head
  body.castShadow = true; body.receiveShadow = true;
  bodyPivot.add(body);

  const belly = new THREE.Mesh(G.belly, M.white);
  belly.position.set(0, 0.58, 0.29);
  belly.scale.y = 0.88;
  belly.receiveShadow = true;
  bodyPivot.add(belly);

  // little fluffy chest feathers poking out of the belly
  [[-0.12, 0.95, 0.4], [0.1, 0.9, -0.3], [0.0, 1.0, 0.05]].forEach(([x, y, rz]) => {
    const f = new THREE.Mesh(G.featherShort, M.fluff);
    f.position.set(x, y * 0.88, 0.64);
    f.rotation.set(-0.9, 0, rz);
    f.scale.setScalar(0.85);
    bodyPivot.add(f);
  });
  // side wisps of the body colour (look like feather tufts on the hips)
  [-1, 1].forEach(side => {
    for (let k = 0; k < 2; k++) {
      const f = new THREE.Mesh(G.featherShort, bodyMat);
      f.castShadow = true;
      f.position.set(side * (0.62 - k * 0.04), 0.5 + k * 0.12, 0.12 - k * 0.1);
      f.rotation.set(0.3, side * 1.2, side * (2.2 + k * 0.3));
      f.scale.setScalar(0.8);
      bodyPivot.add(f);
    }
  });

  // tail feathers
  [-0.13, 0, 0.13].forEach((x, i) => {
    const f = new THREE.Mesh(G.featherLong, bodyMat);
    f.position.set(x * 0.8, 0.32, -0.5);
    f.rotation.set(-1.95, 0, -x * 2.4);
    f.castShadow = true;
    bodyPivot.add(f);
  });

  // ---- head ----
  const head = new THREE.Group();
  head.position.y = 1.56;
  head.scale.setScalar(1.16);
  bodyPivot.add(head);
  const skull = new THREE.Mesh(G.head, bodyMat);
  skull.castShadow = true;
  head.add(skull);
  const face = new THREE.Mesh(G.face, M.white);
  face.position.set(0, -0.06, 0.2);
  head.add(face);

  const eyes = new THREE.Group();
  head.add(eyes);
  const eyeStyle = cfg.eyes || Object.keys(EYE_STYLES)[(cfg.colorIdx || 0) % 4];
  [-0.175, 0.175].forEach(ex => {
    const eye = makeEye(0.145, 0.175, eyeStyle, Math.sign(ex));
    eye.position.set(ex, 0.04, 0.39);
    eye.rotation.set(-0.08, ex * 1.25, 0);
    eyes.add(eye);
  });

  [-0.27, 0.27].forEach(x => {
    const b = new THREE.Mesh(G.blush, M.blush);
    b.position.set(x * 1.12, -0.13, 0.4);
    b.lookAt(new THREE.Vector3(x * 3, -0.15, 1.6));
    head.add(b);
  });

  const beakTop = new THREE.Mesh(G.beakTop, M.orange);
  beakTop.position.set(0, -0.07, 0.55);
  beakTop.castShadow = true;
  head.add(beakTop);
  const beakBot = new THREE.Mesh(G.beakBot, M.orange);
  beakBot.position.set(0, -0.13, 0.5);
  head.add(beakBot);

  // head tuft feathers (hidden when wearing most hats)
  const tuft = new THREE.Group();
  [[-0.06, -0.4], [0.02, 0], [0.09, 0.45]].forEach(([x, rz], i) => {
    const f = new THREE.Mesh(i === 1 ? G.featherLong : G.featherShort, bodyMat);
    f.position.set(x, 0.44, 0.05);
    f.rotation.set(-0.5, 0, rz);
    f.castShadow = true;
    tuft.add(f);
  });
  head.add(tuft);

  // ---- flippers ----
  const flippers = [-1, 1].map(side => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.55, 1.0, 0);
    const m = new THREE.Mesh(G.flipper, bodyMat);
    m.position.set(side * 0.06, -0.36, 0);
    m.rotation.z = side * 0.18;
    m.castShadow = true;
    pivot.add(m);
    bodyPivot.add(pivot);
    return pivot;
  });

  // ---- feet ----
  const feet = [-1, 1].map(side => {
    const foot = new THREE.Group();
    foot.position.set(side * 0.25, 0.04, 0.22);
    const pad = new THREE.Mesh(G.footPad, M.orange); pad.castShadow = true; foot.add(pad);
    [-1, 0, 1].forEach(t => {
      const toe = new THREE.Mesh(G.toe, M.orange);
      toe.scale.set(0.8, 0.55, 1);
      toe.position.set(t * 0.1, 0, 0.2 - Math.abs(t) * 0.04);
      foot.add(toe);
    });
    root.add(foot);
    return foot;
  });

  const hatSlot = new THREE.Group(); head.add(hatSlot);
  const scarfSlot = new THREE.Group(); bodyPivot.add(scarfSlot);

  const P = {
    root, bodyPivot, head, eyes, flippers, feet, tuft, hatSlot, scarfSlot, spinner: null, scarf: null,
    blinkT: 2 + Math.random() * 3,
    setOutfit(c) {
      const mat = bodyMaterial((COLORS[c.colorIdx] || COLORS[0]).hex);
      root.traverse(o => { if (o.isMesh && o.material && o.material.normalMap === featherTex) o.material = mat; });
      hatSlot.clear(); scarfSlot.clear();
      const hat = buildHat(c.hat);
      hatSlot.add(hat);
      P.spinner = hat.userData.spinner || null;
      tuft.visible = ['none', 'antlers', 'crown', 'summit', 'earmuffs'].includes(c.hat);
      P.scarf = buildScarf(c.scarf);
      scarfSlot.add(P.scarf);
    }
  };
  P.setOutfit(cfg);
  return P;
}

// Drives all procedural animation for one penguin each frame.
export function animatePenguin(P, s, dt, t) {
  let bob = 0, tilt = 0, lean = 0, lF = 0.12, rF = 0.12, sitY = 0, headTilt = 0, headYaw = 0, spin = 0;
  if (s.isMoving) {
    const w = s.walkPhase;
    bob = Math.abs(Math.sin(w)) * 0.12;
    tilt = Math.sin(w) * 0.12;
    lean = 0.08;
    lF = 0.35 + Math.sin(w) * 0.25;
    rF = 0.35 - Math.sin(w) * 0.25;
    P.feet[0].position.z = 0.22 + Math.sin(w) * 0.18;
    P.feet[1].position.z = 0.22 - Math.sin(w) * 0.18;
    P.feet[0].position.y = 0.04 + Math.max(0, Math.sin(w)) * 0.08;
    P.feet[1].position.y = 0.04 + Math.max(0, -Math.sin(w)) * 0.08;
  } else {
    P.feet.forEach(f => { f.position.z += (0.22 - f.position.z) * Math.min(1, dt * 12); f.position.y = 0.04; });
    const breathe = Math.sin(t * 2.2 + s.seed) * 0.012;
    bob = breathe;
    headTilt = Math.sin(t * 0.7 + s.seed) * 0.06;
    headYaw = Math.sin(t * 0.43 + s.seed * 2) * 0.25;
    if (s.action === 'dance') {
      const d = t * 8;
      bob = Math.abs(Math.sin(d)) * 0.22;
      tilt = Math.sin(d) * 0.18;
      lF = 1.2 + Math.sin(d) * 0.9;
      rF = 1.2 - Math.sin(d) * 0.9;
      headTilt = Math.sin(d) * 0.15;
      spin = Math.sin(t * 2) * 0.5;
    } else if (s.action === 'wave') {
      rF = 2.4 + Math.sin(t * 13) * 0.35;
      headTilt = 0.12;
    } else if (s.action === 'sit') {
      sitY = -0.3;
      lF = 0.5; rF = 0.5;
      P.feet.forEach(f => { f.position.z = 0.45; f.position.y = 0.06; });
    } else if (s.action === 'throw') {
      const k = Math.max(0, s.actionTimer) / 0.45;
      rF = -0.6 + (1 - k) * 3.2;
    } else if (s.action === 'cheer') {
      bob = Math.abs(Math.sin(t * 10)) * 0.35;
      lF = 2.6; rF = 2.6;
    }
  }
  P.bodyPivot.position.y = bob + sitY;
  P.bodyPivot.rotation.z = tilt;
  P.bodyPivot.rotation.x = lean;
  P.bodyPivot.rotation.y = spin;
  P.flippers[0].rotation.z = -lF;
  P.flippers[1].rotation.z = rF;
  P.head.rotation.z = headTilt;
  P.head.rotation.y += (headYaw - P.head.rotation.y) * Math.min(1, dt * 3);

  // blink
  P.blinkT -= dt;
  const blinkScale = P.blinkT < 0.12 ? 0.1 : 1;
  P.eyes.scale.y = blinkScale;
  if (P.blinkT < 0) P.blinkT = 2 + Math.random() * 4;

  if (P.spinner) P.spinner.rotation.y += dt * (s.isMoving ? 22 : 8);
  if (P.scarf && P.scarf.userData.tail) P.scarf.userData.tail.rotation.x = 0.35 + (s.isMoving ? 0.35 + Math.sin(s.walkPhase * 2) * 0.1 : Math.sin(t * 1.5) * 0.04);
}

// ---------------- Snowpuff (pet) ----------------
// Chibi fuzzball. The fur uses "shells": a stack of slightly bigger spheres whose speckled
// alpha gets sparser toward the outside, which reads as soft, real-looking fuzz.
const PUFF_R = 0.3, SHELLS = 14, FUR_LEN = 0.075;
const puffCore = new THREE.SphereGeometry(PUFF_R, 40, 28);
const shellMatCache = {};
function furShells(hex) {
  if (!shellMatCache[hex]) {
    const base = new THREE.Color(hex);
    shellMatCache[hex] = Array.from({ length: SHELLS }, (_, i) => {
      const k = (i + 1) / SHELLS;
      return new THREE.MeshStandardMaterial({
        color: base.clone().multiplyScalar(0.62 + 0.45 * k).lerp(new THREE.Color(0xffffff), 0.12 * k),
        roughness: 1, alphaMap: furAlpha(), alphaTest: 0.08 + 0.8 * k
      });
    });
  }
  return shellMatCache[hex];
}
const PUFF_EYES = { blue: 'ocean', pink: 'berry', gold: 'amber', purple: 'berry', white: 'ocean' };
const tuftGeo = fluffySphere(0.07, 3, 0.5, 18);
tuftGeo.scale(0.8, 1.6, 0.8);

export function createPuff(id) {
  const g = new THREE.Group();
  if (!id || id === 'none') return g;
  const def = PUFFS.find(p => p.id === id);
  const body = new THREE.Group();
  body.position.y = PUFF_R * 0.92;
  body.scale.set(1.06, 0.92, 1);
  g.add(body);
  const core = new THREE.Mesh(puffCore, furShells(def.hex)[0]);
  core.castShadow = true;
  body.add(core);
  furShells(def.hex).forEach((m, i) => {
    const sh = new THREE.Mesh(puffCore, m);
    sh.scale.setScalar(1 + (i + 1) / SHELLS * FUR_LEN / PUFF_R);
    sh.position.y = -(i / SHELLS) * 0.012; // a little gravity on the fur tips
    body.add(sh);
  });
  // fluffy tuft on top
  const tuftMat = furShells(def.hex)[SHELLS - 4];
  [[-0.05, -0.5], [0.02, 0.05], [0.07, 0.6]].forEach(([x, rz]) => {
    const t = new THREE.Mesh(tuftGeo, new THREE.MeshStandardMaterial({ color: tuftMat.color, roughness: 1 }));
    t.position.set(x, PUFF_R + 0.06, 0.02); t.rotation.z = rz; body.add(t);
  });
  // big chibi eyes
  const style = PUFF_EYES[id] || 'ocean';
  [-1, 1].forEach(side => {
    const eye = makeEye(0.085, 0.1, style, side);
    eye.position.set(side * 0.112, 0.03, 0.3);
    eye.rotation.set(-0.05, side * 0.38, 0);
    body.add(eye);
    const b = new THREE.Mesh(G.blush, M.blush);
    b.scale.setScalar(0.8);
    b.position.set(side * 0.2, -0.07, 0.3);
    b.lookAt(new THREE.Vector3(side * 0.9, -0.2, 1.6));
    body.add(b);
  });
  // tiny "w" mouth
  [-1, 1].forEach(side => {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 6, 12, Math.PI), M.pupil);
    arc.position.set(side * 0.021, -0.065, 0.37); arc.rotation.z = Math.PI;
    body.add(arc);
  });
  // stubby feet + arms
  const nubMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(def.hex).multiplyScalar(0.8), roughness: 0.9 });
  [-1, 1].forEach(side => {
    const foot = new THREE.Mesh(SPH, nubMat); foot.scale.set(0.07, 0.045, 0.09); foot.position.set(side * 0.12, 0.035, 0.12); foot.castShadow = true; g.add(foot);
    const arm = new THREE.Mesh(SPH, nubMat); arm.scale.set(0.05, 0.075, 0.05); arm.position.set(side * 0.33, -0.05, 0.08); arm.rotation.z = side * 0.5; body.add(arm);
  });
  return g;
}
