// Extra set dressing: small props that make each place feel lived-in.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAT, giftBox, makeBow, lightString } from './props.js';
import { signTexture, woodTexture, softDot } from './textures.js';

const shade = (g, cast = true, receive = true) => { g.traverse(c => { if (c.isMesh) { c.castShadow = cast; c.receiveShadow = receive; } }); return g; };
const place = (ctx, g, x, z, ry = 0, parent = null) => { g.position.set(x, g.position.y, z); g.rotation.y = ry; (parent || ctx.group).add(shade(g)); return g; };

const M = {
  sleighRed: new THREE.MeshPhysicalMaterial({ color: 0xb3122c, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 }),
  velvet: new THREE.MeshPhysicalMaterial({ color: 0x5a0f1c, roughness: 0.9, sheen: 1, sheenColor: 0xff8aa0 }),
  barrel: new THREE.MeshStandardMaterial({ map: woodTexture('#8a5a2e', '#5a3818'), roughness: 0.75 }),
  crate: new THREE.MeshStandardMaterial({ map: woodTexture('#b78a55', '#7a5530'), roughness: 0.8 }),
  bush: new THREE.MeshPhysicalMaterial({ color: 0x1d5a36, roughness: 0.75, sheen: 0.6, sheenColor: 0x8fe0a8 }),
  berry: new THREE.MeshPhysicalMaterial({ color: 0xd8102a, roughness: 0.15, clearcoat: 1 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x7d8598, roughness: 0.9, flatShading: true }),
  bollard: new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.5, metalness: 0.6 }),
  warm: new THREE.MeshStandardMaterial({ color: 0x3a1a00, emissive: 0xffc070, emissiveIntensity: 3 }),
  print: new THREE.MeshBasicMaterial({ color: 0x5a6aa8, transparent: true, opacity: 0.22, depthWrite: false }),
  frameGold: new THREE.MeshPhysicalMaterial({ color: 0xc99a3a, metalness: 0.9, roughness: 0.3 }),
  pot: new THREE.MeshPhysicalMaterial({ color: 0xb8582e, roughness: 0.6, clearcoat: 0.3 }),
  wax: new THREE.MeshPhysicalMaterial({ color: 0xfff4e0, roughness: 0.4, sheen: 0.5, transmission: 0 }),
  flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2, 0.8) })
};

// ---------------- town ----------------
export function sleigh(ctx, x, z, ry) {
  const g = new THREE.Group();
  // curved body made from a lathe-ish extruded side profile
  const shape = new THREE.Shape();
  shape.moveTo(-1.3, 0.35); shape.lineTo(1.0, 0.35); shape.quadraticCurveTo(1.6, 0.4, 1.55, 1.25);
  shape.quadraticCurveTo(1.25, 1.0, 1.0, 1.0); shape.lineTo(-0.6, 1.0); shape.quadraticCurveTo(-1.0, 1.6, -1.45, 1.55);
  shape.quadraticCurveTo(-1.5, 0.9, -1.3, 0.35);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 1.3, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3, curveSegments: 16 }), M.sleighRed);
  body.position.z = -0.65; g.add(body);
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.8, 0.3, 1.2, 3, 0.1), M.velvet); seat.position.set(-0.7, 1.05, 0); g.add(seat);
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 24, Math.PI), MAT.gold);
  trim.position.set(1.15, 0.95, 0.72); g.add(trim);
  const trim2 = trim.clone(); trim2.position.z = -0.72; g.add(trim2);
  // runners
  [-0.55, 0.55].forEach(s => {
    const pts = [[-1.4, 0.35], [-1.6, 0.05], [1.4, 0.05], [1.9, 0.3], [2.0, 0.6], [1.75, 0.7]].map(([a, b]) => new THREE.Vector3(a, b, s));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.05, 8), MAT.gold));
    [-0.8, 0.8].forEach(px => { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.32, 6), MAT.gold); st.position.set(px, 0.2, s); g.add(st); });
  });
  // sack full of presents
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0x9a6a3a, roughness: 0.95, sheen: 0.4 }));
  sack.scale.set(1, 0.9, 0.9); sack.position.set(0.35, 1.25, 0); g.add(sack);
  [['#2a5bd7', '#ffffff', 0.35, 0.1, 1.75, 0.2], ['#1d6b3f', '#ffd24a', 0.3, 0.55, 1.7, -0.25], ['#c8102e', '#ffffff', 0.28, -0.1, 1.65, -0.3]].forEach(([a, b, s, px, py, pz]) => {
    const p = giftBox(s, a, b); p.position.set(px, py - 0.2, pz); p.rotation.y = px * 3; g.add(p);
  });
  const bow = makeBow(0.5); bow.position.set(1.55, 1.25, 0); bow.rotation.y = Math.PI / 2; g.add(bow);
  place(ctx, g, x, z, ry);
  ctx.colliders.push({ type: 'box', x, z, hw: 1.7, hd: 0.8, rot: ry });
}

export function santaMailbox(ctx, x, z, ry) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.1, 10), MAT.iron); post.position.y = 0.55; g.add(post);
  const boxShape = new THREE.Shape();
  boxShape.moveTo(-0.3, 0); boxShape.lineTo(0.3, 0); boxShape.lineTo(0.3, 0.5); boxShape.absarc(0, 0.5, 0.3, 0, Math.PI, false); boxShape.lineTo(-0.3, 0);
  const box = new THREE.Mesh(new THREE.ExtrudeGeometry(boxShape, { depth: 0.9, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, curveSegments: 18 }), M.sleighRed);
  box.position.set(0, 1.1, -0.45); g.add(box);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.02), MAT.iron); slot.position.set(0, 1.75, 0.47); g.add(slot);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.4, 0.2), MAT.gold); flag.position.set(0.33, 1.75, 0.1); flag.rotation.x = -0.4; g.add(flag);
  const snow = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.snowSoft); snow.scale.set(1, 0.35, 1.5); snow.position.set(0, 1.88, 0); g.add(snow);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.3), new THREE.MeshStandardMaterial({ map: signTexture('Letters to Santa', { bg: '#fff4d6', fg: '#a3172b', border: '#c99a3a', w: 512, h: 150 }), roughness: 0.6 }));
  sign.position.set(0, 1.35, 0.5); g.add(sign);
  // a few letters waiting on top
  for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.18), new THREE.MeshStandardMaterial({ color: [0xfff8ee, 0xffe6e6, 0xe6f0ff][i] })); l.position.set(-0.05 + i * 0.05, 0.1 + i * 0.02, 0.6 + i * 0.03); l.rotation.y = i * 0.5; g.add(l); }
  place(ctx, g, x, z, ry);
  ctx.colliders.push({ x, z, r: 0.45 });
}

export function barrel(ctx, x, z, ry = 0, parent = null, y = 0) {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(0.45, 0.45, 1.1, 20, 6);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const yy = p.getY(i); const k = 1 + 0.12 * Math.cos(yy / 0.55 * Math.PI / 2); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  geo.computeVertexNormals();
  const b = new THREE.Mesh(geo, M.barrel); b.position.y = 0.55; g.add(b);
  [0.15, 0.95].forEach(hy => { const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.47 + (hy > 0.5 ? 0 : 0), 0.025, 6, 28), MAT.iron); hoop.rotation.x = Math.PI / 2; hoop.position.y = hy; g.add(hoop); });
  const snow = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.snowSoft); snow.scale.y = 0.25; snow.position.y = 1.1; g.add(snow);
  g.position.y = y;
  place(ctx, g, x, z, ry, parent);
  if (!parent) ctx.colliders.push({ x, z, r: 0.55 });
  return g;
}

export function crate(ctx, x, z, ry = 0, s = 1, y = 0) {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.05), M.crate); c.position.y = 0.5; g.add(c);
  [-1, 1].forEach(sd => { const plank = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.1, 0.12), MAT.wood); plank.position.set(0, 0.5, sd * 0.47); plank.rotation.z = 0.75; g.add(plank); });
  const snow = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.12, 0.9, 2, 0.05), MAT.snowSoft); snow.position.y = 1.03; g.add(snow);
  g.scale.setScalar(s); g.position.y = y;
  place(ctx, g, x, z, ry);
  if (!y) ctx.colliders.push({ type: 'box', x, z, hw: 0.55 * s, hd: 0.55 * s, rot: ry });
}

export function berryBush(ctx, x, z, s = 1) {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), M.bush);
    b.position.set(Math.cos(a) * 0.35, 0.4 + (i % 2) * 0.12, Math.sin(a) * 0.35); b.scale.set(1, 0.8, 1); g.add(b);
  }
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), M.bush); top.position.y = 0.65; g.add(top);
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, h = 0.3 + Math.random() * 0.6;
    const r = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), M.berry);
    r.position.set(Math.cos(a) * 0.72, h, Math.sin(a) * 0.72); g.add(r);
  }
  const snow = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.snowSoft); snow.scale.y = 0.4; snow.position.y = 0.95; g.add(snow);
  g.scale.setScalar(s);
  place(ctx, g, x, z, Math.random() * 3);
  ctx.colliders.push({ x, z, r: 0.8 * s });
}

export function rock(ctx, x, z, s = 1, parent = null) {
  const g = new THREE.Group();
  const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 0), M.rock); r.scale.set(1.2, 0.7, 1); r.rotation.set(Math.random(), Math.random() * 3, 0); r.position.y = 0.25; g.add(r);
  const snow = new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.snowSoft); snow.scale.set(1.1, 0.35, 0.9); snow.position.y = 0.55; g.add(snow);
  g.scale.setScalar(s);
  place(ctx, g, x, z, Math.random() * 3, parent);
  if (!parent) ctx.colliders.push({ x, z, r: 0.75 * s });
}

// small glowing bollards to light a path
export function pathLights(ctx, pts) {
  pts.forEach(([x, z]) => {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.6, 10), M.bollard); post.position.y = 0.3; g.add(post);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), M.warm); lamp.position.y = 0.68; g.add(lamp);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.12, 10), M.bollard); cap.position.y = 0.82; g.add(cap);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1.6, 1.0, 0.45), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(1.3); glow.position.y = 0.68; g.add(glow);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), new THREE.MeshBasicMaterial({ map: softDot(), color: new THREE.Color(0.9, 0.55, 0.25), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = 0.04; g.add(pool);
    place(ctx, g, x, z);
    glow.castShadow = pool.castShadow = false;
    ctx.colliders.push({ x, z, r: 0.18 });
  });
}

export function woodpile(ctx, x, z, ry) {
  const g = new THREE.Group();
  const logGeo = new THREE.CylinderGeometry(0.16, 0.16, 1.4, 10);
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
    const l = new THREE.Mesh(logGeo, MAT.bark); l.rotation.x = Math.PI / 2;
    l.position.set((i - (3 - row) / 2) * 0.33, 0.17 + row * 0.29, 0); g.add(l);
    const end = new THREE.Mesh(new THREE.CircleGeometry(0.15, 10), new THREE.MeshStandardMaterial({ color: 0xd9a86a, roughness: 0.9 }));
    end.position.set(l.position.x, l.position.y, 0.71); g.add(end);
  }
  const snow = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.12, 1.3, 2, 0.06), MAT.snowSoft); snow.position.y = 0.98; g.add(snow);
  const axe = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.9, 8), MAT.wood); axe.add(handle);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.3), MAT.iron); head.position.set(0, 0.42, 0.1); axe.add(head);
  axe.position.set(0.9, 0.4, 0.3); axe.rotation.z = 0.4; g.add(axe);
  place(ctx, g, x, z, ry);
  ctx.colliders.push({ type: 'box', x, z, hw: 0.8, hd: 0.8, rot: ry });
}

// footprint trails pressed into the snow
export function footprints(ctx, path, step = 0.55) {
  const curve = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0.03, z)));
  const n = Math.floor(curve.getLength() / step);
  const im = new THREE.InstancedMesh(new THREE.CircleGeometry(0.11, 12), M.print, n);
  const d = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const t = i / n, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const side = i % 2 ? 1 : -1;
    d.position.set(p.x - tan.z * 0.13 * side, 0.03, p.z + tan.x * 0.13 * side);
    d.rotation.set(-Math.PI / 2, 0, -Math.atan2(tan.x, tan.z));
    d.scale.set(0.9, 1.5, 1);
    d.updateMatrix(); im.setMatrixAt(i, d.matrix);
  }
  im.renderOrder = 1;
  ctx.group.add(im);
}

// wooden signpost with arrow boards
export function signpost(ctx, x, z, boards) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new RoundedBoxGeometry(0.18, 2.8, 0.18, 2, 0.04), MAT.wood); post.position.y = 1.4; g.add(post);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), MAT.snowSoft); cap.scale.y = 0.6; cap.position.y = 2.85; g.add(cap);
  boards.forEach(({ text, ang, color }, i) => {
    const b = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.22); shape.lineTo(1.6, -0.22); shape.lineTo(1.85, 0); shape.lineTo(1.6, 0.22); shape.lineTo(0, 0.22); shape.lineTo(0, -0.22);
    const wood = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false }), MAT.wood); wood.position.z = -0.03; b.add(wood);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.36), new THREE.MeshStandardMaterial({ map: signTexture(text, { bg: color, w: 512, h: 120 }), roughness: 0.6 }));
    label.position.set(0.85, 0, 0.04); b.add(label);
    const back = label.clone(); back.rotation.y = Math.PI; back.position.z = -0.04; b.add(back);
    b.position.y = 2.3 - i * 0.55; b.rotation.y = ang;
    g.add(b);
  });
  place(ctx, g, x, z);
  ctx.colliders.push({ x, z, r: 0.25 });
}

// ---------------- forts ----------------
export function sled(ctx, x, z, ry) {
  const g = new THREE.Group();
  const deck = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.08, 1.6, 2, 0.03), M.sleighRed); deck.position.y = 0.3; g.add(deck);
  [-0.3, 0.3].forEach(s => {
    const pts = [[0.8, 0.25], [0.75, 0.05], [-0.7, 0.05], [-0.95, 0.2], [-0.9, 0.42]].map(([a, b]) => new THREE.Vector3(s, b, a));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.03, 6), MAT.iron));
  });
  const rope = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.02, 6, 20, Math.PI), new THREE.MeshStandardMaterial({ color: 0xd9c28a })); rope.position.set(0, 0.32, -0.95); rope.rotation.x = -Math.PI / 2; g.add(rope);
  place(ctx, g, x, z, ry);
  ctx.colliders.push({ type: 'box', x, z, hw: 0.4, hd: 0.9, rot: ry });
}

export function snowballPyramid(ctx, x, z) {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(0.2, 12, 10);
  [[3, 0], [2, 1], [1, 2]].forEach(([n, l]) => {
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const s = new THREE.Mesh(geo, MAT.snowSoft);
      s.position.set((i - (n - 1) / 2) * 0.38, 0.2 + l * 0.31, (j - (n - 1) / 2) * 0.38); g.add(s);
    }
  });
  place(ctx, g, x, z);
  ctx.colliders.push({ x, z, r: 0.6 });
}

export function scoreboard(ctx, x, z, ry, title) {
  const g = new THREE.Group();
  [-1, 1].forEach(s => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.4, 8), MAT.wood); leg.position.set(s * 1.1, 1.2, 0); g.add(leg); });
  const board = new THREE.Mesh(new RoundedBoxGeometry(2.6, 1.3, 0.12, 2, 0.05), MAT.wood); board.position.y = 2.1; g.add(board);
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const k = c.getContext('2d');
  k.fillStyle = '#123'; k.fillRect(0, 0, 512, 256);
  k.fillStyle = '#ffd24a'; k.font = '700 52px Fredoka, sans-serif'; k.textAlign = 'center'; k.fillText(title, 256, 70);
  k.font = '700 40px Fredoka, sans-serif';
  k.fillStyle = '#ff6b7a'; k.fillText('RED', 140, 140); k.fillStyle = '#6fb8ff'; k.fillText('BLUE', 372, 140);
  k.fillStyle = '#fff'; k.font = '700 72px Fredoka, sans-serif'; k.fillText('12', 140, 225); k.fillText('9', 372, 225);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.15), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.5 }));
  screen.position.set(0, 2.1, 0.07); g.add(screen);
  const snow = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.14, 0.3, 2, 0.06), MAT.snowSoft); snow.position.y = 2.8; g.add(snow);
  place(ctx, g, x, z, ry);
  ctx.colliders.push({ x: x - Math.cos(ry) * 1.1, z: z + Math.sin(ry) * 1.1, r: 0.2 }, { x: x + Math.cos(ry) * 1.1, z: z - Math.sin(ry) * 1.1, r: 0.2 });
}

// ---------------- iceberg ----------------
export function fishingSpot(ctx, parent, x, z) {
  const g = new THREE.Group();
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.45, 18, 1, true), new THREE.MeshPhysicalMaterial({ color: 0x8a96a8, metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide }));
  bucket.position.set(1.2, 0.22, 0.9); g.add(bucket);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.26, 16), new THREE.MeshPhysicalMaterial({ color: 0x1a4a80, roughness: 0.05, clearcoat: 1 }));
  water.rotation.x = -Math.PI / 2; water.position.set(1.2, 0.38, 0.9); g.add(water);
  const fishMat = new THREE.MeshPhysicalMaterial({ color: 0xffa040, roughness: 0.2, clearcoat: 1, metalness: 0.2 });
  [0, 1].forEach(i => {
    const f = new THREE.Group();
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), fishMat); b.scale.set(1.8, 0.8, 0.6); f.add(b);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 4), fishMat); tail.rotation.z = Math.PI / 2; tail.position.x = -0.22; f.add(tail);
    f.position.set(1.15 + i * 0.08, 0.46 + i * 0.04, 0.88); f.rotation.set(0.3, i * 1.5, 0.8 - i * 1.4); g.add(f);
  });
  // rod propped on a little snow mound, line dipping into the hole
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 2.2, 8), MAT.wood);
  rod.position.set(1.1, 0.75, -0.35); rod.rotation.z = 0.95; g.add(rod);
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12), MAT.iron); reel.rotation.x = Math.PI / 2; reel.position.set(1.7, 0.4, -0.35); g.add(reel);
  const tipX = 1.1 - Math.sin(0.95) * 1.1, tipY = 0.75 + Math.cos(0.95) * 1.1;
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, tipY, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  line.position.set(tipX, tipY / 2, -0.35); g.add(line);
  const bob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), MAT.red); bob.position.set(tipX, 0.06, -0.35); g.add(bob);
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.snowSoft); mound.scale.y = 0.5; mound.position.set(1.6, 0, -0.35); g.add(mound);
  const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.4, 14), M.barrel); stool.position.set(-1.3, 0.2, 0.6); g.add(stool);
  g.position.set(x, 0, z);
  parent.add(shade(g));
  ctx.updaters.push((dt, t) => { bob.position.y = 0.06 + Math.sin(t * 2.2) * 0.03; });
  ctx.colliders.push({ x: x + 1.2, z: z + 0.9, r: 0.3 }, { x: x - 1.3, z: z + 0.6, r: 0.3 });
}

export function buoys(ctx, list) {
  const red = new THREE.MeshPhysicalMaterial({ color: 0xd6203a, roughness: 0.3, clearcoat: 1 });
  const white = new THREE.MeshPhysicalMaterial({ color: 0xf4f4f4, roughness: 0.3, clearcoat: 1 });
  const all = list.map(([x, z], i) => {
    const g = new THREE.Group();
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), red); b1.scale.y = 0.8; g.add(b1);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.22, 18), white); band.position.y = 0.15; g.add(band);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), MAT.iron); mast.position.y = 0.8; g.add(mast);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.6, 0.5) })); light.position.y = 1.4; g.add(light);
    g.position.set(x, -1.0, z);
    ctx.group.add(g);
    return { g, light, ph: i * 1.7 };
  });
  ctx.updaters.push((dt, t) => all.forEach(b => {
    b.g.position.y = -1.0 + Math.sin(t * 1.3 + b.ph) * 0.18;
    b.g.rotation.z = Math.sin(t * 1.1 + b.ph) * 0.12; b.g.rotation.x = Math.cos(t * 0.9 + b.ph) * 0.1;
    b.light.visible = Math.sin(t * 2.5 + b.ph) > 0.2;
  }));
}

export function pennants(ctx, parent, a, b, sag = 0.6) {
  [a, b].forEach(p => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, p.y, 8), MAT.wood); pole.position.set(p.x, p.y / 2, p.z); parent.add(shade(pole));
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), MAT.gold); top.position.set(p.x, p.y + 0.05, p.z); parent.add(top);
    ctx.colliders.push({ x: p.x, z: p.z, r: 0.2 });
  });
  const pts = []; for (let i = 0; i <= 20; i++) { const t = i / 20; const v = new THREE.Vector3().lerpVectors(a, b, t); v.y -= Math.sin(t * Math.PI) * sag; pts.push(v); }
  const curve = new THREE.CatmullRomCurve3(pts);
  parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.012, 4), MAT.iron));
  const colors = [0xd62839, 0xffd24a, 0x2a6fe8, 0x2fbf71, 0xffffff];
  const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.18, 0, 0, 0.18, 0, 0, 0, -0.42, 0], 3));
  tri.computeVertexNormals();
  const flags = [];
  const n = Math.round(a.distanceTo(b) / 0.5);
  for (let i = 1; i < n; i++) {
    const t = i / n, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const f = new THREE.Mesh(tri, new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.7, side: THREE.DoubleSide }));
    f.position.copy(p); f.rotation.y = -Math.atan2(tan.z, tan.x);
    parent.add(f); flags.push(f);
  }
  ctx.updaters.push((dt, t) => flags.forEach((f, i) => { f.rotation.x = Math.sin(t * 3 + i * 0.7) * 0.35; }));
}

// ---------------- café ----------------
export function bookshelf(ctx, x, z, ry) {
  const g = new THREE.Group();
  const W = 2.4, H = 3.2, D = 0.55;
  const side = (px) => { const s = new THREE.Mesh(new RoundedBoxGeometry(0.1, H, D, 2, 0.03), MAT.wood); s.position.set(px, H / 2, 0); g.add(s); };
  side(-W / 2); side(W / 2);
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.05), new THREE.MeshStandardMaterial({ color: 0x4a2c16, roughness: 0.9 })); back.position.set(0, H / 2, -D / 2 + 0.03); g.add(back);
  const bookColors = [0xa3172b, 0x1d6b3f, 0x2a5bd7, 0xd9a03a, 0x6b2a86, 0xe8e0d0, 0x8a3a1a];
  for (let s = 0; s < 5; s++) {
    const y = 0.08 + s * 0.75;
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(W, 0.07, D), MAT.wood); shelf.position.set(0, y, 0); g.add(shelf);
    if (s === 4) continue;
    let bx = -W / 2 + 0.12;
    while (bx < W / 2 - 0.2) {
      const bw = 0.08 + Math.random() * 0.07, bh = 0.42 + Math.random() * 0.2;
      if (Math.random() < 0.08) { bx += 0.25; continue; }
      const book = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.34), new THREE.MeshStandardMaterial({ color: bookColors[Math.floor(Math.random() * bookColors.length)], roughness: 0.7 }));
      book.position.set(bx + bw / 2, y + 0.035 + bh / 2, 0.02); book.rotation.z = Math.random() < 0.1 ? 0.2 : 0; g.add(book);
      bx += bw + 0.01;
    }
  }
  // a snow globe and a little gift on top
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), MAT.ice); globe.position.set(-0.6, H + 0.27, 0); g.add(globe);
  const gb = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.1, 16), MAT.gold); gb.position.set(-0.6, H + 0.05, 0); g.add(gb);
  const gift = giftBox(0.3, '#c8102e', '#ffd24a'); gift.position.set(0.6, H, 0); g.add(gift);
  place(ctx, g, x, z, ry);
  ctx.colliders.push({ type: 'box', x, z, hw: W / 2 + 0.05, hd: D / 2 + 0.05, rot: ry });
}

export function rockingChair(ctx, x, z, ry) {
  const g = new THREE.Group();
  const rock = new THREE.Group(); g.add(rock);
  [-0.4, 0.4].forEach(s => {
    const arc = [];
    for (let i = 0; i <= 12; i++) { const zz = -0.65 + i / 12 * 1.4; arc.push(new THREE.Vector3(s, 0.05 + zz * zz * 0.22, zz)); }
    rock.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc), 24, 0.04, 6), MAT.wood));
    [-0.3, 0.3].forEach(zz => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6), MAT.wood); leg.position.set(s, 0.3, zz); rock.add(leg); });
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.2, 6), MAT.wood); back.position.set(s, 1.1, 0.38); back.rotation.x = -0.15; rock.add(back);
  });
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.08, 0.8, 2, 0.03), MAT.wood); seat.position.y = 0.55; rock.add(seat);
  for (let i = 0; i < 4; i++) { const sl = new THREE.Mesh(new RoundedBoxGeometry(0.85, 0.12, 0.04, 2, 0.02), MAT.wood); sl.position.set(0, 0.85 + i * 0.22, 0.4 + i * 0.03); sl.rotation.x = -0.15; rock.add(sl); }
  const blanket = new THREE.Mesh(new RoundedBoxGeometry(0.85, 0.06, 0.9, 2, 0.03), new THREE.MeshPhysicalMaterial({ color: 0x2a6b46, roughness: 0.9, sheen: 1, sheenColor: 0xbfffd0 }));
  blanket.position.set(0.05, 0.62, 0.05); blanket.rotation.z = 0.08; rock.add(blanket);
  place(ctx, g, x, z, ry);
  ctx.updaters.push((dt, t) => { rock.rotation.x = Math.sin(t * 1.4) * 0.06; });
  ctx.colliders.push({ x, z, r: 0.7 });
}

function portraitTexture(kind) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320;
  const k = c.getContext('2d');
  const g = k.createLinearGradient(0, 0, 0, 320);
  if (kind === 0) {
    // night landscape with aurora
    g.addColorStop(0, '#1b2a6b'); g.addColorStop(1, '#6a7fc8'); k.fillStyle = g; k.fillRect(0, 0, 256, 320);
    k.strokeStyle = 'rgba(120,255,190,.6)'; k.lineWidth = 18; k.beginPath(); k.moveTo(0, 90); k.bezierCurveTo(80, 40, 160, 130, 256, 70); k.stroke();
    k.fillStyle = '#eef4ff'; k.beginPath(); k.moveTo(0, 320); k.lineTo(0, 230); k.lineTo(90, 170); k.lineTo(160, 220); k.lineTo(256, 160); k.lineTo(256, 320); k.fill();
  } else {
    // penguin portrait
    g.addColorStop(0, '#f2d7a8'); g.addColorStop(1, '#c99a5a'); k.fillStyle = g; k.fillRect(0, 0, 256, 320);
    k.fillStyle = '#20305a'; k.beginPath(); k.ellipse(128, 200, 80, 110, 0, 0, 7); k.fill();
    k.fillStyle = '#fff'; k.beginPath(); k.ellipse(128, 225, 50, 80, 0, 0, 7); k.fill();
    k.beginPath(); k.ellipse(108, 150, 16, 20, 0, 0, 7); k.ellipse(148, 150, 16, 20, 0, 0, 7); k.fill();
    k.fillStyle = '#1a1030'; k.beginPath(); k.arc(110, 153, 9, 0, 7); k.arc(150, 153, 9, 0, 7); k.fill();
    k.fillStyle = '#ffa43a'; k.beginPath(); k.moveTo(118, 175); k.lineTo(138, 175); k.lineTo(128, 190); k.fill();
    k.fillStyle = '#c8102e'; k.beginPath(); k.moveTo(60, 110); k.quadraticCurveTo(128, 20, 200, 110); k.fill();
    k.fillStyle = '#fff'; k.fillRect(58, 102, 144, 18); k.beginPath(); k.arc(200, 60, 14, 0, 7); k.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function pictureFrame(ctx, x, y, z, ry, kind) {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new RoundedBoxGeometry(1.15, 1.4, 0.08, 2, 0.03), M.frameGold); g.add(frame);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.2), new THREE.MeshStandardMaterial({ map: portraitTexture(kind), roughness: 0.6 })); pic.position.z = 0.045; g.add(pic);
  g.position.set(x, y, z); g.rotation.y = ry;
  ctx.group.add(shade(g, false, true));
}

export function pottedPlant(ctx, x, z) {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.26, 0.55, 18), M.pot); pot.position.y = 0.27; g.add(pot);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.04, 8, 24), M.pot); rim.rotation.x = Math.PI / 2; rim.position.y = 0.55; g.add(rim);
  const leafMat = new THREE.MeshPhysicalMaterial({ color: 0x2c8a4a, roughness: 0.5, sheen: 0.6, side: THREE.DoubleSide });
  // poinsettia: red star bracts over green leaves
  const redMat = new THREE.MeshPhysicalMaterial({ color: 0xd0102a, roughness: 0.45, sheen: 0.8, sheenColor: 0xff8090, side: THREE.DoubleSide });
  const leaf = new THREE.SphereGeometry(0.22, 10, 6); leaf.scale(1, 0.12, 0.45); leaf.translate(0.22, 0, 0);
  for (let i = 0; i < 16; i++) {
    const l = new THREE.Mesh(leaf, i < 8 ? leafMat : redMat);
    const a = i / 8 * Math.PI * 2 + (i < 8 ? 0 : 0.4);
    l.position.y = i < 8 ? 0.62 : 0.72; l.rotation.set(0, a, i < 8 ? -0.35 : -0.2);
    g.add(l);
  }
  const center = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), MAT.gold); center.position.y = 0.76; g.add(center);
  place(ctx, g, x, z);
  ctx.colliders.push({ x, z, r: 0.45 });
}

export function candles(ctx, list) {
  const flames = [];
  list.forEach(([x, y, z, h]) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, h, 12), M.wax); c.position.set(x, y + h / 2, z); ctx.group.add(c);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), M.flame); f.scale.y = 2; f.position.set(x, y + h + 0.06, z); ctx.group.add(f);
    flames.push(f);
  });
  ctx.updaters.push((dt, t) => flames.forEach((f, i) => { f.scale.y = 2 + Math.sin(t * 13 + i * 2) * 0.35; f.scale.x = 1 + Math.sin(t * 9 + i) * 0.15; }));
}

export function ceilingGarland(ctx, a, b, sag) {
  const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24; const v = new THREE.Vector3().lerpVectors(a, b, t); v.y -= Math.sin(t * Math.PI) * sag; pts.push(v); }
  ctx.group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.09, 8), MAT.leaf));
  lightString(ctx, a.clone().add(new THREE.Vector3(0, -0.05, 0.08)), b.clone().add(new THREE.Vector3(0, -0.05, 0.08)), { sag, count: Math.round(a.distanceTo(b) * 1.6), wire: false });
  const bow = makeBow(0.5); bow.position.copy(a).add(new THREE.Vector3(0, -0.1, 0.1)); ctx.group.add(bow);
  const bow2 = makeBow(0.5); bow2.position.copy(b).add(new THREE.Vector3(0, -0.1, 0.1)); ctx.group.add(bow2);
}
