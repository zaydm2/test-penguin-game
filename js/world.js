// Snowdrift Valley: one seamless, sculpted terrain that holds every zone.
//   Town basin at the origin · Snow Forts up the west trail across a rope bridge
//   Iceberg Harbor on the southern shore · Frosty Peaks over the cloud chasm to the north
//   Summit Chute: a belly-slide from the summit all the way down to the harbor ice
import * as THREE from 'three';
import { terrainMaterial, MB, AO_COLOR } from './materials.js';
import { fbm, noise2, softDot, signTexture } from './textures.js';
import { pineForest, ropeBridge, lighthouse, pier, lookout, firePit, trailPost, boulder, bevelPass } from './assets-blender.js';
import { Riser, createGlitter } from './particles.js';
import { buildTown, buildForts, buildIceberg, ZONES } from './rooms.js';
import { buildPeaks } from './peaks.js';
import { giftBox } from './props.js';

const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
// smoothstep that also works with reversed edges (a > b)
const S = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ layout
export const OFF = {
  town: new THREE.Vector3(0, 0, 0),
  forts: new THREE.Vector3(-84, 4, 0),
  iceberg: new THREE.Vector3(0, -3, 76),
  peaks: new THREE.Vector3(0, 6, -50)
};
const TOWN_C = { x: 0, z: -3 };
const RAVINE_X = -45.5;
// trail from the town's west edge to the forts (bridge spans the ravine at z = 0)
const TRAIL = [[-20, 1.5, 0], [-27, -1.5, 0.7], [-33, -0.6, 1.5], [-37.6, 0, 2.0], [-53.4, 0, 2.6], [-58, 2.2, 3.2], [-63, 1.2, 3.8], [-68, 0.6, 4]];
// Summit Chute centre line: x, y (surface), z
const CHUTE = [[2.5, 16.0, -121.5], [20, 15.0, -121], [36, 13.2, -108], [46, 11, -84], [47.5, 8.6, -58], [44, 6.2, -34], [40, 3.8, -12], [36, 1.4, 8], [28, -1.2, 28], [17, -3.0, 46], [11, -3.0, 50]];
const CHUTE_HALF = 2.5;
// harbor ice: shelf below the town slope + causeway to the berg
function inShelf(x, z) { return Math.abs(x) < 17 + Math.sin(z * 0.4) * 1.2 && z > 43 && z < 56; }
function inCauseway(x, z) { return Math.abs(x) < 4.2 && z >= 54 && z < 66; }

// nearest point on a polyline -> { d, t (0..1 along that segment), i, y }
function polyNearest(pts, x, z) {
  let best = { d: 1e9, y: 0, i: 0, t: 0, out: false };
  const last = pts.length - 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1];
    const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz;
    const raw = ((x - ax) * vx + (z - az) * vz) / L2, t = clamp(raw, 0, 1);
    const px = ax + vx * t, pz = az + vz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { d, y: lerp(ay, by, t), i, t, out: (i === 0 && raw < 0) || (i === last && raw > 1) };
  }
  return best;
}
// trail polyline uses [x, z, y]
const TRAIL3 = TRAIL.map(([x, z, y]) => [x, y, z]);

// ------------------------------------------------------------------ height field
function baseHeight(x, z) {
  let h = 1.5 + fbm(x * 0.028 + 3, z * 0.028 - 7, 4) * 7 + fbm(x * 0.11, z * 0.11, 2) * 0.9;
  // the Frosty Peaks massif rises behind (north of) town
  const mass = S(z, -28, -50);
  if (mass > 0) {
    const ridged = 1 - Math.abs(fbm(x * 0.035, z * 0.035, 4) * 2 - 1);
    const M = 16 + ridged * 22 + S(-z, 60, 140) * 18;
    h = lerp(h, M, mass);
  }
  // rim mountains enclose the valley (west, east and far north)
  const rim = Math.max(S(-x, 108, 135), S(x, 66, 92), S(-z, 138, 160));
  if (rim > 0) h = lerp(h, 26 + (1 - Math.abs(fbm(x * 0.05, z * 0.05, 4) * 2 - 1)) * 30, rim);
  return h;
}
// Once the mesh is built, every height query reads the exact triangle surface that is rendered.
let GRID = null;
export function terrainHeight(x, z) {
  if (GRID) {
    const fx = (x - X0) / STEP, fz = (z - Z0) / STEP;
    const ix = Math.floor(fx), iz = Math.floor(fz);
    if (ix >= 0 && iz >= 0 && ix < GRID.nx && iz < GRID.nz) {
      const u = fx - ix, v = fz - iz, W = GRID.W, H = GRID.H;
      const a = H[iz * W + ix], b = H[(iz + 1) * W + ix], c = H[(iz + 1) * W + ix + 1], d = H[iz * W + ix + 1];
      return u + v <= 1 ? a + (d - a) * u + (b - a) * v : c + (b - c) * (1 - u) + (d - c) * (1 - v);
    }
  }
  return analyticHeight(x, z);
}
function analyticHeight(x, z) {
  let h = baseHeight(x, z);
  // cloud chasm under the parkour course
  const ch = (1 - S(Math.abs(x), 15, 20)) * S(-z, 41.5, 44) * (1 - S(-z, 129, 134));
  if (ch > 0) h = lerp(h, -30, ch);
  // ridge path from town up to the start island
  const rw = (1 - S(Math.abs(x), 8, 12)) * S(z, -44, -41.6) * (1 - S(z, -18, -10));
  if (rw > 0) h = lerp(h, 6 * S(z, -24, -38), rw);
  // southern coast: low dunes then the sea
  const south = S(z, 16, 30);
  if (south > 0) h = lerp(h, -2.4 + fbm(x * 0.05, z * 0.05, 3) * 2.6, south);
  const shore = 40 + noise2(x * 0.04, 3) * 6;
  const sea = S(z, shore - 4, shore + 6);
  if (sea > 0) h = lerp(h, -9, sea);
  // harbor ramp from town down to the ice shelf
  const hw = (1 - S(Math.abs(x), 9, 14)) * S(z, 14, 22);
  if (hw > 0 && z < 58) h = lerp(h, -3 * S(z, 22, 43), hw);
  if (inShelf(x, z) || inCauseway(x, z)) h = -3;
  else {
    const dS = Math.max(0, Math.abs(x) - 17), dZ = z < 43 ? 43 - z : z > 56 ? z - 56 : 0;
    const near = Math.hypot(dS, dZ);
    if (near < 3 && z > 38) h = lerp(-3, h, S(near, 0, 3));
  }
  // town basin
  const tr = Math.hypot(x - TOWN_C.x, z - TOWN_C.z);
  const tw = 1 - S(tr, 24, 31);
  if (tw > 0) h = lerp(h, 0, tw);
  // snow forts plateau
  const fx = Math.max(Math.abs(x - OFF.forts.x) - 12, 0), fz = Math.max(Math.abs(z) - 11, 0);
  const fw = 1 - S(Math.hypot(fx, fz), 9, 15);
  if (fw > 0) h = lerp(h, 4, fw);
  // west trail (cut into the hillside)
  const tn = polyNearest(TRAIL3, x, z);
  const trw = 1 - S(tn.d, 3, 6.5);
  if (trw > 0) h = lerp(h, tn.y, trw);
  // the ravine the rope bridge crosses: a frozen creek far below
  const rx = Math.abs(x - (RAVINE_X + Math.sin(z * 0.045) * 3));
  const rv = 1 - S(rx, 5.2, 7.6);
  if (rv > 0) h = lerp(h, -7 + noise2(z * 0.2, 1) * 0.6, rv);
  // Summit Chute: U-shaped channel with raised lips, carved through everything
  const cn = polyNearest(CHUTE, x, z);
  if (cn.d < 7 && !cn.out) {
    const yc = cn.y, d = cn.d;
    if (d < CHUTE_HALF) h = yc - 0.35 * (1 - (d / CHUTE_HALF) ** 2);
    else if (d < CHUTE_HALF + 1.0) h = yc + S(d, CHUTE_HALF, CHUTE_HALF + 1.0) * 1.7;
    else h = lerp(yc + 1.7, h, S(d, CHUTE_HALF + 1.0, 7));
  }
  return h;
}
// chute surface is slick packed snow; its lips count as walls
export function chuteInfo(x, z) { const c = polyNearest(CHUTE, x, z); return { inside: c.d < CHUTE_HALF + 0.2 && !c.out, d: c.out ? 99 : c.d, y: c.y, seg: c.i, t: c.t }; }

export function zoneAt(x, z) {
  if (Math.hypot(x - TOWN_C.x, z - TOWN_C.z) < 30) return 'town';
  if (chuteInfo(x, z).d < 5) return 'chute';
  if (x < -64) return 'forts';
  if (x < -20 && z > -40 && z < 40) return 'trail';
  if (z > 36) return 'harbor';
  if (z < -34) return 'peaks';
  return 'wild';
}
export function surfaceAt(x, z, plat) {
  if (plat) return plat.surface || (plat.ice ? 'ice' : 'snow');
  if (inShelf(x, z) || inCauseway(x, z)) return 'ice';
  if (Math.hypot(x - 11, z - 7) < 3.8) return 'ice';
  if (chuteInfo(x, z).inside) return 'chute';
  return 'snow';
}
// below this height you've fallen somewhere you can't climb out of -> respawn
export function killY(x, z) {
  const h = terrainHeight(x, z);
  if (h < -20) return -9;      // the chasm
  if (h < -3.4) return -3.75;  // sea / frozen creek
  return -Infinity;
}

// ------------------------------------------------------------------ terrain mesh with painted AO
const X0 = -150, X1 = 112, Z0 = -170, Z1 = 112, STEP = 1.0;
function buildTerrain(blockers) {
  const nx = Math.round((X1 - X0) / STEP), nz = Math.round((Z1 - Z0) / STEP);
  const geo = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, nx, nz);
  geo.rotateX(-Math.PI / 2);
  geo.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
  const p = geo.attributes.position;
  const H = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) { H[i] = analyticHeight(p.getX(i), p.getZ(i)); p.setY(i, H[i]); }
  geo.computeVertexNormals();
  GRID = { H, W: nx + 1, nx, nz };
  const n = geo.attributes.normal;
  const col = new Float32Array(p.count * 3);
  const snow = new THREE.Color(0xf6f8ff), rock = new THREE.Color(0x737d9c), rockDark = new THREE.Color(0x4c5370);
  const path = new THREE.Color(0xd9d6ea), ice = new THREE.Color(0xa9d8f6), creek = new THREE.Color(0x8cc6ee), chute = new THREE.Color(0xdfeaff);
  const c = new THREE.Color();
  const W = nx + 1;
  // spatial hash of AO blockers (object bases) so painting stays fast
  const cell = 8, grid = new Map();
  blockers.forEach(b => { const k = `${Math.floor(b.x / cell)},${Math.floor(b.z / cell)}`; (grid.get(k) || grid.set(k, []).get(k)).push(b); });
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = H[i];
    const ix = i % W, iz = Math.floor(i / W);
    // curvature: how much lower this vertex sits than its neighbours (crevices)
    let avg = 0, k = 0;
    for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) { const jx = ix + dx, jz = iz + dz; if (jx >= 0 && jx < W && jz >= 0 && jz <= nz) { avg += H[jz * W + jx]; k++; } }
    avg /= k;
    let ao = clamp((avg - h) * 0.35, 0, 0.85);
    const ny = n.getY(i);
    // contact AO around object bases
    const gx = Math.floor(x / cell), gz = Math.floor(z / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = grid.get(`${gx + a},${gz + b}`); if (!list) continue;
      for (const o of list) {
        const dd = o.box ? Math.max(Math.abs(x - o.x) - o.hw, Math.abs(z - o.z) - o.hd, 0) : Math.max(0, Math.hypot(x - o.x, z - o.z) - o.r);
        if (dd < 1.8 && Math.abs(h - o.y) < 1.5) ao = Math.max(ao, (1 - dd / 1.8) * 0.62);
      }
    }
    // base colour by surface
    c.copy(snow);
    const steep = 1 - ny;
    if (steep > 0.32) c.lerp(h > 8 ? rock : rockDark, clamp((steep - 0.32) * 3.2 - (noise2(x * 0.3, z * 0.3) > 0.62 ? 0.6 : 0), 0, 0.92));
    if (polyNearest(TRAIL3, x, z).d < 2.2) c.lerp(path, 0.75);
    if (inShelf(x, z) || inCauseway(x, z)) c.copy(ice);
    if (h < -6) c.lerp(creek, 0.8);
    if (chuteInfo(x, z).d < CHUTE_HALF) c.copy(chute);
    // sparkle-free blue tint under the snow in big valleys, plus AO
    c.lerp(AO_COLOR, ao);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, terrainMaterial());
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

// ------------------------------------------------------------------ chute ribbon (polished groove that sits on the terrain)
function buildChute() {
  const curve = new THREE.CatmullRomCurve3(CHUTE.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'catmullrom', 0.2);
  const L = curve.getLength(), n = Math.ceil(L / 0.6), m = 14;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const side = new THREE.Vector3(tan.z, 0, -tan.x).normalize();
    for (let j = 0; j <= m; j++) {
      const s = (j / m * 2 - 1) * (CHUTE_HALF + 0.85);
      const x = c.x + side.x * s, z = c.z + side.z * s;
      pos.push(x, terrainHeight(x, z) + 0.04, z);
      uv.push(j / m, t * L / 3);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  // speed-line stripes painted into the groove
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#e8f1ff'; g.fillRect(0, 0, 64, 256);
  g.fillStyle = 'rgba(140,170,230,.35)'; for (let k = 0; k < 6; k++) g.fillRect(4 + k * 11, 0, 2, 256);
  g.fillStyle = 'rgba(214,40,57,.55)'; for (let y = 0; y < 256; y += 64) { g.fillRect(0, y, 6, 30); g.fillRect(58, y + 32, 6, 30); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
  const mat = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.2, sheen: 0.4, sheenColor: 0xd8e8ff, polygonOffset: true, polygonOffsetFactor: -2 });
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true;
  return { mesh, curve };
}

// glossy ice sheets for the harbor shelf/causeway and the frozen creek
function iceSheets(group) {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xa8dcff, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.82, polygonOffset: true, polygonOffsetFactor: -3 });
  const shelf = new THREE.Shape();
  const pts = [];
  for (let z = 43; z <= 56; z += 1) pts.push([17 + Math.sin(z * 0.4) * 1.2, z]);
  pts.push([4.2, 56], [4.2, 66], [-4.2, 66], [-4.2, 56]);
  for (let z = 56; z >= 43; z -= 1) pts.push([-(17 + Math.sin(z * 0.4) * 1.2), z]);
  pts.forEach(([x, z], i) => i ? shelf.lineTo(x, -z) : shelf.moveTo(x, -z));
  const geo = new THREE.ShapeGeometry(shelf, 8); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.position.y = -2.97; m.receiveShadow = true; group.add(m);
  // cracks
  const crackMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
  for (let i = 0; i < 9; i++) {
    const a = new THREE.Vector3(-14 + Math.random() * 28, -2.95, 44 + Math.random() * 11);
    const pts2 = [a]; for (let k = 0; k < 4; k++) pts2.push(pts2[k].clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.5, 0, (Math.random() - 0.5) * 2.5)));
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 12, 0.02, 3), crackMat));
  }
  // creek ice ribbon along the ravine floor
  const creek = new THREE.Mesh(new THREE.PlaneGeometry(7, 280, 4, 140), mat);
  creek.geometry.rotateX(-Math.PI / 2);
  const cp = creek.geometry.attributes.position;
  for (let i = 0; i < cp.count; i++) { const z = cp.getZ(i); cp.setX(i, cp.getX(i) + RAVINE_X + Math.sin(z * 0.045) * 3); cp.setY(i, -6.55); }
  creek.geometry.computeVertexNormals();
  group.add(creek);
}

// ------------------------------------------------------------------ zone placement
function placeZone(world, build, off, extra = {}) {
  const z = { group: new THREE.Group(), colliders: [], updaters: [], exits: [], platforms: [], world: true, ...extra };
  build(z);
  z.group.position.copy(off);
  world.group.add(z.group);
  z.colliders.forEach(c => { c.x += off.x; c.z += off.z; world.colliders.push(c); });
  z.platforms.forEach(p => { p.x += off.x; p.z += off.z; p.top += off.y; p.bottom += off.y; if (p.dx !== undefined) p.offX = off.x; world.platforms.push(p); });
  world.updaters.push(...z.updaters);
  const tg = z.targets || (z.target ? [z.target] : []);
  tg.forEach(t => { t.pos.add(off); if (t.baseY !== undefined) t.baseY += off.y; world.targets.push(t); });
  z.off = off;
  return z;
}

// ------------------------------------------------------------------ the world builder
export function buildWorld(ctx) {
  ctx.platforms = []; ctx.targets = []; ctx.lookouts = []; ctx.updrafts = []; ctx.rings = []; ctx.firePits = []; ctx.benches = []; ctx.interact = [];
  const town = placeZone(ctx, buildTown, OFF.town);
  const forts = placeZone(ctx, buildForts, OFF.forts);
  const berg = placeZone(ctx, buildIceberg, OFF.iceberg);
  const peaks = placeZone(ctx, buildPeaks, OFF.peaks);
  ctx.cafeDoor = town.cafeDoor; ctx.outfitterDoor = town.outfitterDoor; ctx.townTree = town.tree;
  ctx.benches.push(...(town.benches || []));
  // the berg itself is a big round platform floating in the sea
  ctx.berg = berg.berg; ctx.bergC = new THREE.Vector3(OFF.iceberg.x, OFF.iceberg.y, OFF.iceberg.z);
  ctx.platforms.push({ type: 'cyl', x: OFF.iceberg.x, z: OFF.iceberg.z, r: 12.4, top: OFF.iceberg.y, bottom: OFF.iceberg.y - 6, berg: true });
  ctx.fishingHoles = [new THREE.Vector3(5, -3, 77), new THREE.Vector3(-9, -3, 49), new THREE.Vector3(10, -3, 52.5)];
  // Snowball Blitz + parkour data, shifted into world space
  ctx.blitz = forts.blitz; ctx.blitz.pad.x += OFF.forts.x; ctx.blitz.pad.z += OFF.forts.z; ctx.blitz.pad.y = OFF.forts.y;
  ctx.parkour = peaks.parkour;
  ctx.parkour.startZ += OFF.peaks.z;
  [...ctx.parkour.checkpoints, ctx.parkour.finish].forEach(c => { c.x += OFF.peaks.x; c.z += OFF.peaks.z; c.y += OFF.peaks.y; });
  ctx.parkour.start = new THREE.Vector3(0, OFF.peaks.y, OFF.peaks.z + 6);

  // --- forest: instanced sculpted pines scattered on the slopes, kept off paths/zones
  const trees = [], blockers = [];
  ctx.colliders.forEach(c => blockers.push(c.type === 'box' ? { box: true, x: c.x, z: c.z, hw: c.hw, hd: c.hd, y: terrainHeight(c.x, c.z) } : { x: c.x, z: c.z, r: c.r, y: terrainHeight(c.x, c.z) }));
  let tries = 0;
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  while (trees.length < 520 && tries < 20000) {
    tries++;
    const x = X0 + 8 + rnd() * (X1 - X0 - 16), z = Z0 + 8 + rnd() * (Z1 - Z0 - 60);
    const h = terrainHeight(x, z);
    if (h < -2 || h > 34) continue;
    if (Math.hypot(x - TOWN_C.x, z - TOWN_C.z) < 27) continue;
    if (polyNearest(TRAIL3, x, z).d < 6) continue;
    if (chuteInfo(x, z).d < 7) continue;
    if (Math.abs(x - RAVINE_X) < 9) continue;
    if (Math.abs(x) < 22 && z < -20 && z > -136) continue; // ridge + chasm
    if (Math.abs(x) < 15 && z > 10 && z < 50) continue;    // harbor path
    if (Math.abs(x - OFF.forts.x) < 26 && Math.abs(z) < 22) continue;
    if (z > 30) continue;
    // slope check: no trees on cliffs
    const sl = Math.abs(terrainHeight(x + 1, z) - h) + Math.abs(terrainHeight(x, z + 1) - h);
    if (sl > 1.6) continue;
    const dense = fbm(x * 0.04 + 11, z * 0.04, 3);
    if (dense < 0.42) continue;
    const s = 0.75 + rnd() * 0.85;
    trees.push({ x, y: h - 0.15, z, s, ry: rnd() * 6.28 });
    if (Math.hypot(x, z) < 90) ctx.colliders.push({ x, z, r: 0.7 * s });
    blockers.push({ x, z, r: 0.5 * s, y: h });
  }
  ctx.group.add(pineForest(trees, ctx));
  // boulders along the trail and ridge
  const rocks = [[-31, 5.5], [-34, -4.5], [-60, 6.5], [-57, -3], [9.5, -33], [-10.5, -35], [14, 30], [-13, 33], [21, 40], [-19, 42], [-24, 8], [-25.5, -7]];
  rocks.forEach(([x, z], i) => { const h = terrainHeight(x, z); const b = boulder(0.9 + (i % 3) * 0.35, i); b.position.set(x, h + 0.1, z); ctx.group.add(b); ctx.colliders.push({ x, z, r: 0.9 + (i % 3) * 0.35 }); blockers.push({ x, z, r: 1, y: h }); });

  // --- the trail: timber posts with lanterns, rope bridge over the ravine
  for (let i = 0; i < TRAIL3.length - 1; i++) {
    if (i === 3) continue; // the bridge span
    const [ax, ay, az] = TRAIL3[i], [bx, by, bz] = TRAIL3[i + 1];
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.floor(L / 6));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = lerp(ax, bx, t), z = lerp(az, bz, t);
      const sx = -(bz - az) / L, sz = (bx - ax) / L, side = k % 2 ? 1 : -1;
      const px = x + sx * 2.9 * side, pz = z + sz * 2.9 * side;
      trailPost(ctx, px, terrainHeight(px, pz), pz, true);
      blockers.push({ x: px, z: pz, r: 0.3, y: terrainHeight(px, pz) });
    }
  }
  ropeBridge(ctx, new THREE.Vector3(-37.4, 2.05, 0), new THREE.Vector3(-53.6, 2.65, 0), { width: 2.6, sag: 0.55 });

  // --- harbor: lighthouse on a rocky islet + plank pier from the berg
  const lhX = 26, lhZ = 92;
  const islet = new THREE.Group();
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const b = boulder(2.2 + (i % 3) * 0.6, i + 3); b.position.set(lhX + Math.cos(a) * 3.2, -4.6, lhZ + Math.sin(a) * 3.2); islet.add(b); }
  const top = boulder(4.2, 1); top.position.set(lhX, -4.4, lhZ); top.scale.y = 0.55; islet.add(top);
  ctx.group.add(islet);
  ctx.platforms.push({ type: 'cyl', x: lhX, z: lhZ, r: 4.6, top: -2.6, bottom: -8, surface: 'stone' });
  lighthouse(ctx, lhX, -2.6, lhZ);
  pier(ctx, new THREE.Vector3(11.2, 0, 81.5), new THREE.Vector3(22.6, 0, 89.2), { width: 2.3, y: -2.7 });
  ctx.lighthouse = new THREE.Vector3(lhX, -2.6, lhZ);
  // fishing huts / holes on the shelf
  ctx.fishingHoles.slice(1).forEach(h => {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.85, 32), new THREE.MeshPhysicalMaterial({ color: 0x08305e, roughness: 0.04, clearcoat: 1 }));
    hole.rotation.x = -Math.PI / 2; hole.position.set(h.x, -2.94, h.z); ctx.group.add(hole);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.16, 10, 32), MB.snow); rim.rotation.x = -Math.PI / 2; rim.scale.z = 0.45; rim.position.set(h.x, -2.95, h.z); ctx.group.add(rim);
    ctx.colliders.push({ x: h.x, z: h.z, r: 0.95 });
  });

  // --- lookouts (bench + brass viewfinder → cinematic panorama)
  const L = [
    { name: 'Lighthouse Pier', x: 21.2, z: 86.6, ry: -2.25, view: { from: [6, 6, 104], at: [0, 0, 40], sweep: 0.7 } },
    { name: 'Summit Lookout', x: -2.6, z: -124.6, ry: 0.0, y: 16, view: { from: [-6, 30, -134], at: [0, 2, -40], sweep: 0.5 } },
    { name: 'Town Overlook', x: -6.5, z: -37.5, ry: 0.15, view: { from: [-14, 18, -46], at: [0, 1, -2], sweep: 0.8 } },
    { name: 'Fort Ridge', x: -66.5, z: -9.5, ry: 1.35, view: { from: [-78, 14, -16], at: [-40, 0, 4], sweep: 0.6 } }
  ];
  L.forEach(l => {
    const y = l.y !== undefined ? l.y : terrainHeight(l.x, l.z);
    const lo = lookout(ctx, l.x, y, l.z, l.ry, l.name);
    ctx.lookouts.push({ ...l, y, ...lo });
    blockers.push({ x: l.x, z: l.z, r: 1.4, y });
  });

  // --- fire pit in town (NPCs warm their flippers here)
  ctx.firePits.push(firePit(ctx, -6.5, 0, 9.2));

  // --- warm updrafts around Frosty Peaks: hold Space to glide up them
  const updrafts = [[9, -66, 4, 18], [-9, -84, 6, 20], [8.5, -101, 9, 22], [-8, -113, 11, 24], [26, -116, 12, 24], [44, -70, 6, 18]];
  updrafts.forEach(([x, z, y0, y1]) => {
    const u = { x, z, r: 2.4, y0, y1 };
    const riser = new Riser({ count: 40, origin: new THREE.Vector3(x, y0, z), color: 0xffc27a, size: 0.5, life: 3, rise: (y1 - y0) / 3, spread: 1.6, additive: true, opacity: 0.8, drift: 0 });
    ctx.group.add(riser.points);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.06, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.4, 0.5), transparent: true, opacity: 0.6 }));
    ring.rotation.x = Math.PI / 2; ring.position.set(x, y0, z); ctx.group.add(ring);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, y1 - y0, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    col.position.set(x, (y0 + y1) / 2, z); ctx.group.add(col);
    ctx.updaters.push((dt, t) => { riser.update(dt, t); ring.position.y = y0 + ((t * 3) % (y1 - y0)); ring.material.opacity = 0.6 * (1 - (ring.position.y - y0) / (y1 - y0)); });
    ctx.updrafts.push(u);
  });

  // --- floating coin rings on skilled lines (parkour gaps, chute air, updraft tops)
  const ringMat = new THREE.MeshPhysicalMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.2, emissive: 0x6a4000, emissiveIntensity: 0.6, clearcoat: 1 });
  const ringGeo = new THREE.TorusGeometry(0.85, 0.11, 10, 36);
  const ringSpots = [
    [4.2, 8.2, -64], [-4.4, 9.5, -73.5], [4.5, 12, -85.4], [0, 16.5, -90.6], [5.8, 15, -104.6], [-3.6, 19.5, -113],
    [9, 19, -66], [-9, 21, -84], [8.5, 23, -101], [-8, 25, -113],
    [41.5, 12, -96], [47, 9.5, -70], [45.5, 7.2, -46], [38, 2.6, -2], [32, 0.4, 18], [22, -1.4, 37]
  ];
  ringSpots.forEach(([x, y, z], i) => {
    const m = new THREE.Mesh(ringGeo, ringMat); m.position.set(x, y, z); m.castShadow = true; ctx.group.add(m);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1.6, 1.1, 0.3), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })); glow.scale.setScalar(2.6); m.add(glow);
    ctx.rings.push({ mesh: m, x, y, z, ph: i, taken: 0 });
  });
  ctx.updaters.push((dt, t) => ctx.rings.forEach(r => { r.mesh.rotation.y = t * 1.6 + r.ph; r.mesh.position.y = r.y + Math.sin(t * 2 + r.ph) * 0.15; if (r.taken > 0) { r.taken -= dt; r.mesh.visible = r.taken <= 0; } }));

  // --- trail-head signposts
  signBoard(ctx, -22.5, 4.4, -Math.PI / 2, '◀ Snow Forts');
  signBoard(ctx, 4.2, 22.5, Math.PI, 'Iceberg Harbor ▼');
  signBoard(ctx, 6.2, -26.5, 0.2, '▲ Frosty Peaks');
  signBoard(ctx, 6.4, -121.8, Math.PI / 2, 'Summit Chute ▶');

  // terrain + chute + ice
  const terrain = buildTerrain(blockers);
  ctx.group.add(terrain);
  const chute = buildChute(); ctx.group.add(chute.mesh); ctx.chuteCurve = chute.curve;
  iceSheets(ctx.group);
  // fresh snow glitter scattered on the valley floor
  ctx.group.add(createGlitter(2200, () => { const x = -60 + Math.random() * 110, z = -40 + Math.random() * 80; return [x, terrainHeight(x, z) + 0.07, z]; }));

  // gifts + NPCs from every zone, in world space
  ctx.giftList = [];
  ['town', 'forts', 'iceberg', 'peaks'].forEach(k => ZONES[k].gifts.forEach(([x, z, y], i) => {
    const o = OFF[k];
    ctx.giftList.push({ id: `${k}-${i}`, x: x + o.x, z: z + o.z, y: y !== undefined ? y + o.y : null });
  }));
  ctx.npcDefs = [];
  ['town', 'forts', 'iceberg', 'peaks'].forEach(k => ZONES[k].npcs.forEach(d => { const o = OFF[k]; ctx.npcDefs.push({ ...d, x: d.x + o.x, z: d.z + o.z, zone: k }); }));

  bevelPass(ctx.group);
  ctx.terrain = terrain;
}

function signBoard(ctx, x, z, ry, text) {
  const g = new THREE.Group();
  const y = terrainHeight(x, z);
  const post = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.12, 0), new THREE.Vector2(0.1, 2.2), new THREE.Vector2(0.13, 2.3), new THREE.Vector2(0, 2.4)], 10), MB.cedar); g.add(post);
  const tex = signTexture(text, { bg: '#5c3a21', w: 560, h: 140 });
  const board = new THREE.Mesh(new THREE.ExtrudeGeometry((() => { const s = new THREE.Shape(); s.moveTo(-1.1, -0.3); s.lineTo(1.1, -0.3); s.lineTo(1.25, 0); s.lineTo(1.1, 0.3); s.lineTo(-1.1, 0.3); s.closePath(); return s; })(), { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), MB.cedar);
  board.position.set(0, 1.8, 0.1); g.add(board);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.52), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })); face.position.set(0, 1.8, 0.22); g.add(face);
  const snow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), MB.snow); snow.scale.y = 0.5; snow.position.y = 2.38; g.add(snow);
  g.position.set(x, y, z); g.rotation.y = ry;
  g.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  ctx.group.add(g);
  ctx.colliders.push({ x, z, r: 0.25 });
}

export const WORLD_DEF = {
  name: 'Snowdrift Valley', icon: '🏔️', interior: false, terrain: true, spawn: [0, 7],
  bounds: { type: 'rect', minX: X0 + 6, maxX: X1 - 6, minZ: Z0 + 6, maxZ: 104 },
  build: buildWorld, gifts: [], npcs: []
};
