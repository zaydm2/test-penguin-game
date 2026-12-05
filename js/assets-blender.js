// "Blender-grade" procedural assets: everything here is built from lathe profiles, beveled extrusions,
// tube splines and noise-displaced buffers instead of raw cones/boxes/cylinders.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MB, windowTexture, cedarTexture, AO_COLOR } from './materials.js';
import { noise2, fbm, logTexture, signTexture, softDot } from './textures.js';
import { Riser } from './particles.js';
import { G } from './state.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const rand = (a, b) => a + Math.random() * (b - a);
function shade(o, cast = true, receive = true) { o.traverse(c => { if (c.isMesh) { c.castShadow = cast; c.receiveShadow = receive; } }); return o; }

// ------------------------------------------------------------------ wind sway (shared uniform)
export const windUniform = { value: 0 };
export function addWindSway(mat, strength = 0.012, base = 0.8) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.windTime = windUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float windTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        #ifdef USE_INSTANCING
        vec3 wOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
        vec3 wOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #endif
        float hh = max(position.y - ${base.toFixed(2)}, 0.0);
        float sway = hh * hh * ${strength.toFixed(4)};
        float ph = windTime * 1.3 + wOrigin.x * 0.21 + wOrigin.z * 0.17;
        transformed.x += (sin(ph) + 0.35 * sin(ph * 2.7 + 1.3)) * sway;
        transformed.z += cos(ph * 0.8 + 0.6) * sway * 0.6;
      }`);
  };
  const key = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.customProgramCacheKey = () => key + '-wind' + strength;
  mat.userData.mergeSafe = false; // sways around each mesh's own origin, so it can't be merged
  return mat;
}

// ------------------------------------------------------------------ bevel pass
// Swaps any raw Box/Cylinder/Cone geometry left in a scene graph for a beveled equivalent
// (rounded box or a lathe with rounded rims). Geometries that were displaced or moved after
// creation are left alone (detected by comparing their bounding box with the analytic one).
const bevelCache = new Map();
function bevelLathe(rt, rb, h, seg) {
  const b = Math.min(0.08, Math.max(0.004, Math.min(Math.max(rt, rb), h) * 0.14));
  const pts = [V2(0, -h / 2)];
  const arc = (cx, cy, r, a0, a1) => { for (let i = 0; i <= 3; i++) { const a = a0 + (a1 - a0) * i / 3; pts.push(V2(cx + Math.cos(a) * r, cy + Math.sin(a) * r)); } };
  if (rb > b) arc(rb - b, -h / 2 + b, b, -Math.PI / 2, 0); else pts.push(V2(rb, -h / 2));
  if (rt > b) arc(rt - b, h / 2 - b, b, 0, Math.PI / 2); else pts.push(V2(Math.max(rt, 0.0005), h / 2));
  pts.push(V2(0, h / 2));
  const g = new THREE.LatheGeometry(pts, seg);
  return g;
}
export function bevelPass(root) {
  let swapped = 0;
  root.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry, t = g.type, P = g.parameters;
    if (!P) return;
    let key, make, expect;
    if (t === 'BoxGeometry') {
      key = `box${P.width},${P.height},${P.depth}`;
      expect = [-P.width / 2, -P.height / 2, -P.depth / 2, P.width / 2, P.height / 2, P.depth / 2];
      make = () => new RoundedBoxGeometry(P.width, P.height, P.depth, 2, Math.min(0.06, Math.min(P.width, P.height, P.depth) * 0.2));
    } else if (t === 'CylinderGeometry' || t === 'ConeGeometry') {
      const rt = t === 'ConeGeometry' ? 0 : P.radiusTop, rb = t === 'ConeGeometry' ? P.radius : P.radiusBottom;
      if (P.openEnded || P.thetaLength < Math.PI * 2 - 1e-3 || P.radialSegments < 8) return;
      const R = Math.max(rt, rb);
      key = `cyl${rt},${rb},${P.height},${P.radialSegments}`;
      expect = [-R, -P.height / 2, -R, R, P.height / 2, R];
      make = () => bevelLathe(rt, rb, P.height, Math.max(12, P.radialSegments));
    } else return;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox, e = expect, tol = 0.02 + Math.max(...e.map(Math.abs)) * 0.04;
    const ok = Math.abs(bb.min.y - e[1]) < tol && Math.abs(bb.max.y - e[4]) < tol && Math.abs(bb.max.x - e[3]) < tol * 3 && Math.abs(bb.min.z - e[2]) < tol * 3;
    if (!ok) return;
    if (!bevelCache.has(key)) bevelCache.set(key, make());
    o.geometry = bevelCache.get(key);
    swapped++;
  });
  return swapped;
}

// ------------------------------------------------------------------ sculpted pine
// Each tier is a drooping, scalloped lathe skirt: snow-laden on top (vertex colour by normal),
// dark needles underneath. Trunk has flared roots and bark ridges.
const NEEDLE_MAT = addWindSway(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.82, sheen: 0.35, sheenColor: 0xa8e8c0 }), 0.006, 0.8);
const TRUNK_MAT = MB.bark;
function tierGeo(r, h, seed, segs = 28) {
  const prof = [
    V2(0.03, h), V2(r * 0.18, h * 0.9), V2(r * 0.42, h * 0.62), V2(r * 0.7, h * 0.3), V2(r * 0.92, h * 0.04),
    V2(r * 1.0, -h * 0.1), V2(r * 0.94, -h * 0.2), V2(r * 0.74, -h * 0.1), V2(r * 0.45, h * 0.06), V2(0.03, h * 0.18)
  ];
  const g = new THREE.LatheGeometry(prof, segs);
  const p = g.attributes.position;
  const lobes = 7 + (seed % 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(x, z), rr = Math.hypot(x, z) / r;
    const lobe = Math.pow(Math.abs(Math.sin(a * lobes * 0.5 + seed)), 0.6);
    const n = fbm(a * 2 + seed, y * 2 + seed, 3);
    const k = 1 + (lobe - 0.6) * 0.18 * rr + (n - 0.5) * 0.22 * rr;
    // branch tips droop between the lobes
    const droop = rr > 0.7 ? (1 - lobe) * 0.22 * h * rr : 0;
    p.setXYZ(i, x * k, y - droop + (n - 0.5) * 0.08, z * k);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal, col = new Float32Array(p.count * 3);
  const green = new THREE.Color(0x1f5a38), deep = new THREE.Color(0x0c3320), snow = new THREE.Color(0xf6f9ff), blue = new THREE.Color(0xd2def6);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const ny = n.getY(i), x = p.getX(i), z = p.getZ(i), y = p.getY(i);
    const a = Math.atan2(x, z);
    c.copy(green).lerp(deep, THREE.MathUtils.clamp(0.5 - ny * 0.5 + (noise2(a * 5 + seed, y * 4) - 0.5) * 0.4, 0, 1));
    const snowy = ny - 0.25 + (noise2(a * 3.3 + seed * 2, y * 3) - 0.5) * 0.7;
    if (snowy > 0.25) c.lerp(snowy > 0.5 ? snow : blue, THREE.MathUtils.clamp((snowy - 0.25) * 4, 0, 1));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function trunkGeo(seed, segs = 14) {
  const prof = [V2(0, -0.25), V2(0.5, -0.25), V2(0.42, -0.05), V2(0.3, 0.15), V2(0.22, 0.45), V2(0.19, 1.2), V2(0.15, 2.4), V2(0.1, 3.6), V2(0.04, 4.6), V2(0, 4.7)];
  const g = new THREE.LatheGeometry(prof, segs);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(x, z);
    const root = y < 0.5 ? Math.pow(Math.max(0, Math.cos(a * 5 + seed)), 3) * (0.5 - y) * 1.6 : 0;
    const ridge = 1 + Math.sin(a * 21 + noise2(y * 3, seed) * 3) * 0.05;
    const k = (1 + root) * ridge;
    p.setXYZ(i, x * k, y, z * k);
    // periwinkle AO at the base, snow dusting on the root tops
    c.setRGB(1, 1, 1);
    if (y < 0.35) c.lerp(AO_COLOR, (0.35 - y) * 2);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const pineCache = {};
// lod 0 = hero detail (near the camera), lod 1 = distant silhouette
export function pineGeometries(v, lod = 0) {
  const key = v + '_' + lod;
  if (pineCache[key]) return pineCache[key];
  const segs = lod ? 11 : 28;
  const tiers = [];
  const n = 5;
  for (let k = 0; k < n; k++) {
    const r = 1.75 - k * 0.3, h = 1.25 - k * 0.08;
    const g = tierGeo(r, h, v * 13 + k, segs);
    g.rotateY(k * 0.7 + v);
    g.translate(0, 1.05 + k * 0.78, 0);
    tiers.push(g);
  }
  // little snow-capped crown
  const crown = tierGeo(0.38, 0.6, v * 13 + 9, lod ? 8 : 16); crown.translate(0, 1.05 + n * 0.78, 0); tiers.push(crown);
  const needles = mergeGeometries(tiers);
  needles.computeBoundingSphere();
  const trunk = trunkGeo(v * 2.3, lod ? 6 : 14);
  pineCache[key] = { needles, trunk };
  return pineCache[key];
}
export function sculptedPine(scale = 1, variant = 0) {
  const { needles, trunk } = pineGeometries(variant % 4);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(trunk, TRUNK_MAT), new THREE.Mesh(needles, NEEDLE_MAT));
  g.scale.setScalar(scale);
  return shade(g);
}
// Instanced forest with distance LOD: every variant has a detailed, shadow-casting set near the
// camera and a light silhouette set far away; trees are re-bucketed a few times a second.
export function pineForest(list, ctx, near = 48) {
  const group = new THREE.Group();
  const byV = [[], [], [], []];
  list.forEach((t, i) => { t.sy = t.s * (0.9 + (i % 5) * 0.05); byV[i % 4].push(t); });
  const d = new THREE.Object3D();
  const sets = [];
  byV.forEach((arr, v) => {
    if (!arr.length) return;
    const mk = (lod) => {
      const { needles, trunk } = pineGeometries(v, lod);
      const a = new THREE.InstancedMesh(needles, NEEDLE_MAT, arr.length), b = new THREE.InstancedMesh(trunk, TRUNK_MAT, arr.length);
      a.castShadow = b.castShadow = !lod; a.receiveShadow = b.receiveShadow = true;
      a.frustumCulled = b.frustumCulled = false;
      a.count = b.count = 0;
      group.add(a, b);
      return [a, b];
    };
    sets.push({ arr, hi: mk(0), lo: mk(1) });
  });
  const last = new THREE.Vector3(1e9, 0, 0);
  const rebucket = (cx, cz) => {
    for (const s of sets) {
      let h = 0, l = 0;
      for (const t of s.arr) {
        d.position.set(t.x, t.y, t.z); d.rotation.set(0, t.ry, 0); d.scale.set(t.s, t.sy, t.s); d.updateMatrix();
        const isNear = Math.hypot(t.x - cx, t.z - cz) < near;
        const [a, b] = isNear ? s.hi : s.lo, i = isNear ? h++ : l++;
        a.setMatrixAt(i, d.matrix); b.setMatrixAt(i, d.matrix);
      }
      s.hi[0].count = s.hi[1].count = h; s.lo[0].count = s.lo[1].count = l;
      [...s.hi, ...s.lo].forEach(m => { m.instanceMatrix.needsUpdate = true; });
    }
  };
  rebucket(0, 0);
  if (ctx && ctx.updaters) ctx.updaters.push(() => {
    const c = G.camera; if (!c) return;
    // only when the camera has moved a few metres
    if (Math.hypot(c.position.x - last.x, c.position.z - last.z) < 6) return;
    last.copy(c.position);
    rebucket(c.position.x, c.position.z);
  });
  return group;
}

// ------------------------------------------------------------------ noise-displaced rocks
const rockCache = [];
export function rockGeometry(seed = 0) {
  const k = seed % 6;
  if (rockCache[k]) return rockCache[k];
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  const c = new THREE.Color(), rock = new THREE.Color(0x6f7894), dark = new THREE.Color(0x474d66), snow = new THREE.Color(0xf2f6ff);
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
    const n = fbm(v.x * 1.7 + k * 5, v.z * 1.7 + v.y * 1.3, 4);
    const facet = Math.round(n * 5) / 5; // terraced, chiselled look
    v.multiplyScalar(0.75 + facet * 0.45 + n * 0.1);
    v.y *= 0.7;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const nn = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    c.copy(rock).lerp(dark, THREE.MathUtils.clamp(0.4 - p.getY(i) * 0.5, 0, 1));
    if (nn.getY(i) > 0.55 + noise2(p.getX(i) * 3, p.getZ(i) * 3) * 0.3) c.copy(snow);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  rockCache[k] = g;
  return g;
}
const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, bumpMap: MB.stone.bumpMap, bumpScale: 2 });
export function boulder(s = 1, seed = 0) {
  const m = new THREE.Mesh(rockGeometry(seed), rockMat);
  m.scale.set(s * rand(0.9, 1.3), s, s * rand(0.9, 1.2));
  m.rotation.y = Math.random() * 6;
  return shade(m);
}

// ------------------------------------------------------------------ timber helpers
export function timber(len, w, h, mat = MB.cedar) {
  return new THREE.Mesh(new RoundedBoxGeometry(w, h, len, 2, Math.min(w, h) * 0.22), mat);
}
// a rounded log lying along X, with end-grain caps and slight irregularity
function logGeometry(len, r, seed) {
  const prof = [V2(0, -len / 2), V2(r * 0.72, -len / 2), V2(r * 0.95, -len / 2 + 0.04), V2(r, -len / 2 + 0.1)];
  const segs = Math.max(2, Math.round(len / 0.8));
  for (let i = 1; i < segs; i++) prof.push(V2(r * (1 + (noise2(i * 1.7, seed) - 0.5) * 0.12), -len / 2 + 0.1 + (len - 0.2) * i / segs));
  prof.push(V2(r, len / 2 - 0.1), V2(r * 0.95, len / 2 - 0.04), V2(r * 0.72, len / 2), V2(0, len / 2));
  const g = new THREE.LatheGeometry(prof, 12);
  g.rotateZ(Math.PI / 2);
  return g;
}

// wrought-iron lantern hanging from a chain of torus links, candle flame inside
const linkGeo = new THREE.TorusGeometry(0.045, 0.012, 6, 12);
export function chainLantern(len = 0.8, { light = false, color = 0xffb25e } = {}) {
  const g = new THREE.Group();
  const n = Math.max(2, Math.round(len / 0.075));
  const im = new THREE.InstancedMesh(linkGeo, MB.iron, n);
  const d = new THREE.Object3D();
  for (let i = 0; i < n; i++) { d.position.set(0, -i * 0.075, 0); d.rotation.set(0, i % 2 ? Math.PI / 2 : 0, Math.PI / 2); d.updateMatrix(); im.setMatrixAt(i, d.matrix); }
  g.add(im);
  const L = new THREE.Group(); L.position.y = -len - 0.05; g.add(L);
  // cage: lathe roof + base, 6 vertical bars, glass
  const roof = new THREE.Mesh(new THREE.LatheGeometry([V2(0, 0.28), V2(0.05, 0.27), V2(0.08, 0.2), V2(0.2, 0.06), V2(0.21, 0.02), V2(0.16, 0.0), V2(0, 0)], 6), MB.iron);
  roof.position.y = 0.18; L.add(roof);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 12), MB.iron); ring.position.y = 0.48; L.add(ring);
  const base = new THREE.Mesh(new THREE.LatheGeometry([V2(0, -0.08), V2(0.06, -0.08), V2(0.15, -0.03), V2(0.16, 0.0), V2(0, 0)], 6), MB.iron);
  base.position.y = -0.2; L.add(base);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + Math.PI / 6;
    const bar = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(Math.sin(a) * 0.15, -0.2, Math.cos(a) * 0.15), new THREE.Vector3(Math.sin(a) * 0.17, 0, Math.cos(a) * 0.17), new THREE.Vector3(Math.sin(a) * 0.16, 0.19, Math.cos(a) * 0.16)]), 6, 0.012, 5), MB.iron);
    L.add(bar);
  }
  const glass = new THREE.Mesh(new THREE.LatheGeometry([V2(0.14, -0.2), V2(0.16, 0), V2(0.15, 0.19)], 6), new THREE.MeshPhysicalMaterial({ color: 0xffe2b0, emissive: color, emissiveIntensity: 0.9, transparent: true, opacity: 0.55, roughness: 0.1, side: THREE.DoubleSide }));
  L.add(glass);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), MB.flame); flame.scale.y = 1.8; flame.position.y = -0.02; L.add(flame);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1.6, 1.0, 0.45), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(1.1); L.add(halo);
  if (light) { const pl = new THREE.PointLight(color, 7, 9, 1.6); pl.position.y = -0.05; L.add(pl); }
  g.userData.lantern = L; g.userData.flame = flame;
  shade(g, true, false); glass.castShadow = false;
  return g;
}

// ------------------------------------------------------------------ log cabin
// Same contract as the old props.cabin: front faces local +z, returns { group, doorPos }.
const shingleGeo = new RoundedBoxGeometry(0.5, 0.05, 0.42, 1, 0.02);
export function logCabin(ctx, { x, z, y = 0, ry = 0, w = 7, d = 5.5, h = 3.4, roof = 0x8e2b2b, sign = 'Shop', signColor = '#7b3f1e', windowColor = null, curtain = '#b3122c', chimney = true }) {
  const g = new THREE.Group();
  // --- mortared stone foundation: individual beveled stones around a mortar plinth
  const plinth = new THREE.Mesh(new RoundedBoxGeometry(w + 0.35, 0.5, d + 0.35, 2, 0.08), MB.mortar); plinth.position.y = 0.2; g.add(plinth);
  const stones = [];
  const per = (len) => Math.round(len / 0.55);
  [[w + 0.4, d / 2 + 0.2, 0], [w + 0.4, -d / 2 - 0.2, 0], [d + 0.4, w / 2 + 0.2, 1], [d + 0.4, -w / 2 - 0.2, 1]].forEach(([len, off, side]) => {
    for (let row = 0; row < 2; row++) for (let i = 0; i < per(len); i++) {
      const t = -len / 2 + (i + 0.5 + (row % 2) * 0.5) * len / per(len);
      if (Math.abs(t) > len / 2 - 0.1) continue;
      stones.push({ x: side ? off : t, z: side ? t : off, y: 0.12 + row * 0.24, s: rand(0.85, 1.1) });
    }
  });
  const sIm = new THREE.InstancedMesh(new RoundedBoxGeometry(0.5, 0.22, 0.3, 2, 0.07), MB.stone, stones.length);
  const dm = new THREE.Object3D(), sc = new THREE.Color();
  stones.forEach((s, i) => {
    dm.position.set(s.x, s.y, s.z); dm.rotation.set(rand(-0.05, 0.05), Math.abs(s.x) > w / 2 ? Math.PI / 2 : 0, rand(-0.05, 0.05)); dm.scale.set(s.s, rand(0.85, 1.1), 1); dm.updateMatrix(); sIm.setMatrixAt(i, dm.matrix);
    sc.setHSL(0.6, rand(0.05, 0.12), rand(0.45, 0.62)); sIm.setColorAt(i, sc);
  });
  g.add(sIm);

  // --- inner core (dark) fills gaps between logs and forms the window recesses
  const core = new THREE.Mesh(new RoundedBoxGeometry(w - 0.3, h, d - 0.3, 2, 0.05), new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.9 }));
  core.position.y = h / 2 + 0.4; g.add(core);
  const H0 = 0.45; // logs start above the plinth
  const r = 0.19, rows = Math.floor((h - 0.1) / (r * 1.85));
  const door = { x0: -0.8, x1: 0.8, y1: 2.45 };
  const winY = H0 + h * 0.52, winH = 1.25;
  const frontWins = [-w / 2 + 1.45, w / 2 - 1.45];
  const logs = [];
  for (let row = 0; row < rows; row++) {
    const yy = H0 + r + row * r * 1.85;
    // front & back walls (logs run along x); side walls (along z) are offset half a log up
    [1, -1].forEach(fs => {
      const zz = fs * (d / 2 - r * 0.6);
      const holes = [];
      if (fs === 1) {
        if (yy - r < door.y1 + H0) holes.push([door.x0 - 0.1, door.x1 + 0.1]);
        frontWins.forEach(wx => { if (yy + r > winY - winH / 2 && yy - r < winY + winH / 2) holes.push([wx - 0.7, wx + 0.7]); });
      }
      let segs = [[-w / 2 - 0.35, w / 2 + 0.35]];
      holes.forEach(([a, b]) => { segs = segs.flatMap(([s0, s1]) => (b <= s0 || a >= s1) ? [[s0, s1]] : [[s0, a], [b, s1]].filter(([p, q]) => q - p > 0.25)); });
      segs.forEach(([s0, s1]) => logs.push({ len: s1 - s0, x: (s0 + s1) / 2, y: yy, z: zz, rot: 0 }));
    });
    [1, -1].forEach(fs => {
      const xx = fs * (w / 2 - r * 0.6), y2 = yy + r * 0.92;
      if (y2 + r > h + H0) return;
      let segs = [[-d / 2 - 0.35, d / 2 + 0.35]];
      if (y2 + r > winY - 0.5 && y2 - r < winY + 0.5) segs = [[-d / 2 - 0.35, -0.6], [0.6, d / 2 + 0.35]];
      segs.forEach(([s0, s1]) => logs.push({ len: s1 - s0, x: xx, y: y2, z: (s0 + s1) / 2, rot: 1 }));
    });
  }
  const logGeos = logs.map((L, i) => {
    const lg = logGeometry(L.len, r * rand(0.95, 1.05), i * 3.1);
    if (L.rot) lg.rotateY(Math.PI / 2);
    lg.translate(L.x, L.y, L.z);
    return lg;
  });
  const logTex = cedarTexture().clone(); logTex.repeat.set(1, 3); logTex.needsUpdate = true;
  const wallMesh = new THREE.Mesh(mergeGeometries(logGeos), new THREE.MeshStandardMaterial({ map: logTex, roughness: 0.78, bumpMap: logTex, bumpScale: 1.5, color: 0xf0d8c0 }));
  g.add(wallMesh);
  const top = H0 + h;

  // --- roof deck (chevron) + individual shingles + lumpy snow blanket
  const roofH = 2.1, over = 0.6, thick = 0.22, halfD = d / 2 + over;
  const chev = (hd, rh, t) => { const s = new THREE.Shape(); s.moveTo(-hd, 0); s.lineTo(0, rh); s.lineTo(hd, 0); s.lineTo(hd - t * 0.6, -t); s.lineTo(0, rh - t * 1.2); s.lineTo(-hd + t * 0.6, -t); s.closePath(); return s; };
  const deckGeo = new THREE.ExtrudeGeometry(chev(halfD, roofH, thick), { depth: w + 1.0, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
  deckGeo.translate(0, 0, -(w + 1.0) / 2); deckGeo.rotateY(Math.PI / 2);
  const deck = new THREE.Mesh(deckGeo, MB.cedarDark); deck.position.y = top; g.add(deck);
  // gables (log-textured triangles)
  const gable = new THREE.Shape(); gable.moveTo(-d / 2 + 0.2, 0); gable.lineTo(0, roofH * (d / 2) / halfD); gable.lineTo(d / 2 - 0.2, 0); gable.closePath();
  const gGeo = new THREE.ExtrudeGeometry(gable, { depth: w - 0.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 });
  gGeo.translate(0, 0, -(w - 0.2) / 2); gGeo.rotateY(Math.PI / 2);
  const gm = new THREE.Mesh(gGeo, wallMesh.material); gm.position.y = top; g.add(gm);
  // shingles
  const slopeLen = Math.hypot(halfD, roofH), ang = Math.atan2(roofH, halfD);
  const rowsS = Math.floor(slopeLen / 0.3), cols = Math.ceil((w + 1.0) / 0.48);
  const shIm = new THREE.InstancedMesh(shingleGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, bumpMap: MB.stone.bumpMap, bumpScale: 1.2 }), rowsS * cols * 2);
  const base = new THREE.Color(roof), cc = new THREE.Color();
  let si = 0;
  [1, -1].forEach(side => {
    for (let rI = 0; rI < rowsS; rI++) for (let cI = 0; cI < cols; cI++) {
      const s = (rI + 0.5) * 0.3; // distance up the slope from the eave
      const xx = -(w + 1.0) / 2 + (cI + 0.5 + (rI % 2) * 0.5) * (w + 1.0) / cols;
      if (Math.abs(xx) > (w + 1.0) / 2 - 0.15) continue;
      const zz = side * (halfD - Math.cos(ang) * s), yy = top + Math.sin(ang) * s + 0.02;
      dm.position.set(xx, yy, zz);
      dm.rotation.set(side * ang + rand(-0.04, 0.04) + side * 0.1, rand(-0.05, 0.05), rand(-0.03, 0.03), 'YXZ');
      dm.rotation.x = side * ang + side * 0.08;
      dm.scale.set(rand(0.92, 1.05), 1, 1);
      dm.updateMatrix(); shIm.setMatrixAt(si, dm.matrix);
      cc.copy(base).offsetHSL(rand(-0.01, 0.01), rand(-0.05, 0.05), rand(-0.07, 0.05)); shIm.setColorAt(si, cc);
      si++;
    }
  });
  shIm.count = si; g.add(shIm);
  // snow: covers the ridge and upper slope, with a lumpy dripping edge
  const snowShape = new THREE.Shape();
  const sd = halfD * 0.62, sh = roofH * 0.62;
  snowShape.moveTo(-sd, roofH - sh); snowShape.lineTo(0, roofH + 0.05); snowShape.lineTo(sd, roofH - sh);
  snowShape.lineTo(sd - 0.1, roofH - sh - 0.12); snowShape.lineTo(0, roofH - 0.12); snowShape.lineTo(-sd + 0.1, roofH - sh - 0.12); snowShape.closePath();
  const snowGeo = new THREE.ExtrudeGeometry(snowShape, { depth: w + 0.9, steps: 24, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.14, bevelSegments: 4, curveSegments: 4 });
  snowGeo.translate(0, 0.08, -(w + 0.9) / 2); snowGeo.rotateY(Math.PI / 2);
  const sp = snowGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) { const sx = sp.getX(i), sy = sp.getY(i), szz = sp.getZ(i); sp.setY(i, sy + (noise2(sx * 1.3, szz * 1.1) - 0.5) * 0.16); if (Math.abs(szz) > sd * 0.8) sp.setY(i, sp.getY(i) - Math.max(0, Math.sin(sx * 3.1) * 0.12)); }
  snowGeo.computeVertexNormals();
  const snowRoof = new THREE.Mesh(snowGeo, MB.snow); snowRoof.position.y = top; g.add(snowRoof);
  // barge boards along the gable edges
  [-1, 1].forEach(sx => [1, -1].forEach(sz => {
    const bb = timber(slopeLen + 0.1, 0.12, 0.26, MB.cedar);
    bb.position.set(sx * (w / 2 + 0.52), top + roofH / 2 - 0.02, sz * halfD / 2);
    bb.rotation.x = -sz * (Math.PI / 2 - ang) + Math.PI / 2 * 0; bb.rotation.x = sz * ang; bb.rotation.order = 'YXZ';
    g.add(bb);
  }));

  // --- recessed multi-pane windows with curtains and warm interiors
  const glowMat = new THREE.MeshStandardMaterial({ map: windowTexture(windowColor ? '#' + new THREE.Color(windowColor).getHexString() : '#ffb45a', curtain), emissive: 0xffffff, emissiveMap: windowTexture(windowColor ? '#' + new THREE.Color(windowColor).getHexString() : '#ffb45a', curtain), emissiveIntensity: 1.6, roughness: 0.3 });
  const addWindow = (px, py, pz, ryW, ww = 1.15, wh = 1.2) => {
    const wg = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), glowMat); wg.add(pane);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), MB.glass); glass.position.z = 0.02; wg.add(glass);
    const fr = (fw, fh, fx, fy, dz = 0.07) => { const b = new THREE.Mesh(new RoundedBoxGeometry(fw, fh, 0.12, 2, 0.03), MB.cedar); b.position.set(fx, fy, dz); wg.add(b); };
    fr(ww + 0.24, 0.14, 0, wh / 2 + 0.05); fr(ww + 0.24, 0.14, 0, -wh / 2 - 0.05); fr(0.14, wh + 0.2, -ww / 2 - 0.05, 0); fr(0.14, wh + 0.2, ww / 2 + 0.05, 0);
    fr(0.05, wh, 0, 0, 0.04); fr(ww, 0.05, 0, wh * 0.18, 0.04); fr(ww, 0.05, 0, -wh * 0.18, 0.04); // 6 panes
    const sill = new THREE.Mesh(new RoundedBoxGeometry(ww + 0.45, 0.1, 0.42, 2, 0.04), MB.cedar); sill.position.set(0, -wh / 2 - 0.14, 0.22); wg.add(sill);
    const snowS = new THREE.Mesh(new RoundedBoxGeometry(ww + 0.35, 0.09, 0.36, 2, 0.045), MB.snow); snowS.position.set(0, -wh / 2 - 0.05, 0.22); wg.add(snowS);
    // flower box with tiny holly
    const box = new THREE.Mesh(new RoundedBoxGeometry(ww + 0.1, 0.22, 0.22, 2, 0.04), MB.cedarDark); box.position.set(0, -wh / 2 - 0.32, 0.3); wg.add(box);
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), new THREE.MeshStandardMaterial({ color: i % 3 ? 0x1c6b3c : 0xc8102e, roughness: 0.5 })); b.position.set(-ww / 2 + 0.15 + i * (ww - 0.3) / 5, -wh / 2 - 0.18, 0.3); wg.add(b); }
    wg.position.set(px, py, pz); wg.rotation.y = ryW;
    g.add(wg);
  };
  const fz = d / 2 - 0.15;
  frontWins.forEach(wx => addWindow(wx, winY, fz, 0));
  addWindow(w / 2 - 0.15, winY, 0, Math.PI / 2, 0.95, 0.95);
  addWindow(-w / 2 + 0.15, winY, 0, -Math.PI / 2, 0.95, 0.95);

  // --- plank door with Z brace, hammered-brass handle, timber frame, stone step
  const dg = new THREE.Group();
  for (let i = 0; i < 5; i++) { const pl = new THREE.Mesh(new RoundedBoxGeometry(0.27, 2.25, 0.1, 2, 0.03), MB.cedar); pl.position.set(-0.56 + i * 0.28, 0, 0); pl.scale.y = 1 + (i % 2) * 0.01; dg.add(pl); }
  [0.75, -0.75].forEach(yy => { const br = new THREE.Mesh(new RoundedBoxGeometry(1.35, 0.14, 0.07, 2, 0.03), MB.cedarDark); br.position.set(0, yy, 0.07); dg.add(br); });
  const diag = new THREE.Mesh(new RoundedBoxGeometry(1.75, 0.13, 0.06, 2, 0.03), MB.cedarDark); diag.rotation.z = Math.atan2(1.5, 1.25); diag.position.z = 0.07; dg.add(diag);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 8, 16), MB.brass); handle.position.set(0.45, 0, 0.14); dg.add(handle);
  const plate = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), MB.brass); plate.position.set(0.45, 0.08, 0.115); dg.add(plate);
  dg.position.set(0, H0 + 1.13, d / 2 - 0.2); g.add(dg);
  [[-0.78, 0], [0.78, 0]].forEach(([fx2]) => { const jamb = new THREE.Mesh(new RoundedBoxGeometry(0.18, 2.45, 0.32, 2, 0.05), MB.cedar); jamb.position.set(fx2, H0 + 1.22, d / 2 - 0.1); g.add(jamb); });
  const lintel = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.24, 0.36, 2, 0.06), MB.cedar); lintel.position.set(0, H0 + 2.5, d / 2 - 0.08); g.add(lintel);
  const lSnow = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.1, 0.34, 2, 0.05), MB.snow); lSnow.position.set(0, H0 + 2.66, d / 2 - 0.06); g.add(lSnow);
  const step = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.22, 0.9, 2, 0.08), MB.stone); step.position.set(0, 0.11, d / 2 + 0.45); g.add(step);
  const step2 = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.2, 0.6, 2, 0.07), MB.stone); step2.position.set(0, 0.3, d / 2 + 0.25); g.add(step2);

  // --- wrought-iron lantern on a bracket by the door (this one actually lights the doorstep)
  const bracket = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.12, 0.25), new THREE.Vector3(0, 0.1, 0.5)]), 12, 0.025, 6), MB.iron);
  bracket.position.set(-1.05, H0 + 2.55, d / 2); g.add(bracket);
  const lan = chainLantern(0.25, { light: true }); lan.position.set(-1.05, H0 + 2.65, d / 2 + 0.5); g.add(lan);

  // --- carved sign over the door on two short chains
  const signTex = signTexture(sign, { bg: signColor });
  const signBoard = new THREE.Mesh(new RoundedBoxGeometry(2.9, 0.82, 0.12, 2, 0.05), [MB.cedar, MB.cedar, MB.cedar, MB.cedar, new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.12, roughness: 0.6 }), MB.cedar]);
  signBoard.position.set(0, top + 1.0, d / 2 + 0.25); g.add(signBoard);
  const signSnow = new THREE.Mesh(new RoundedBoxGeometry(2.8, 0.1, 0.22, 2, 0.05), MB.snow); signSnow.position.set(0, top + 1.45, d / 2 + 0.25); g.add(signSnow);

  // --- icicles (lathe) + fairy lights along the front eave
  const eaveZ = halfD - 0.1, eaveY = top - thick * 0.6;
  const icGeo = new THREE.LatheGeometry([V2(0, -1), V2(0.15, -0.6), V2(0.32, -0.25), V2(0.45, -0.05), V2(0.5, 0), V2(0, 0)], 8);
  const icN = Math.floor(w * 3), icIm = new THREE.InstancedMesh(icGeo, new THREE.MeshPhysicalMaterial({ color: 0xe6f6ff, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85 }), icN);
  for (let i = 0; i < icN; i++) { const len = rand(0.15, 0.6); dm.position.set(-w / 2 - 0.25 + (i + 0.5) / icN * (w + 0.5), eaveY, eaveZ); dm.rotation.set(0, 0, 0); dm.scale.set(0.1, len, 0.1); dm.updateMatrix(); icIm.setMatrixAt(i, dm.matrix); }
  g.add(icIm);
  const bulbs = [];
  for (let i = 0; i <= 20; i++) { const t = i / 20; bulbs.push(new THREE.Vector3(-w / 2 - 0.35 + t * (w + 0.7), eaveY + 0.02 - Math.sin(t * Math.PI * 3) ** 2 * 0.18, eaveZ + 0.06)); }
  g.userData.eaveCurve = new THREE.CatmullRomCurve3(bulbs);

  // --- mortared stone chimney: stone courses around a mortar core, capped, smoking
  if (chimney) {
    const cx = w * 0.28, cz = -d * 0.18, ch0 = top + 0.4, chH = roofH + 1.4;
    const coreC = new THREE.Mesh(new RoundedBoxGeometry(0.82, chH, 0.82, 2, 0.06), MB.mortar); coreC.position.set(cx, ch0 + chH / 2 - 0.4, cz); g.add(coreC);
    const cs = [];
    for (let row = 0; row < Math.floor(chH / 0.24); row++) for (let side = 0; side < 4; side++) for (let k = 0; k < 2; k++) {
      const off = (k - 0.5) * 0.42 + (row % 2) * 0.1 - 0.05;
      const yy = ch0 - 0.3 + row * 0.24;
      const ax = side < 2 ? off : (side === 2 ? 0.43 : -0.43), az = side < 2 ? (side === 0 ? 0.43 : -0.43) : off;
      cs.push([cx + ax, yy, cz + az, side < 2 ? 0 : Math.PI / 2]);
    }
    const csIm = new THREE.InstancedMesh(new RoundedBoxGeometry(0.4, 0.2, 0.14, 2, 0.05), MB.stone, cs.length);
    cs.forEach(([px, py, pz, rr], i) => { dm.position.set(px, py, pz); dm.rotation.set(rand(-0.04, 0.04), rr, rand(-0.04, 0.04)); dm.scale.set(rand(0.85, 1.05), rand(0.9, 1.05), 1); dm.updateMatrix(); csIm.setMatrixAt(i, dm.matrix); sc.setHSL(0.07, rand(0.05, 0.15), rand(0.4, 0.58)); csIm.setColorAt(i, sc); });
    g.add(csIm);
    const capS = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.14, 1.15, 2, 0.05), MB.stone); capS.position.set(cx, ch0 + chH - 0.36, cz); g.add(capS);
    const capSnow = new THREE.Mesh(new THREE.LatheGeometry([V2(0, 0.16), V2(0.35, 0.13), V2(0.55, 0.05), V2(0.6, 0)], 16), MB.snow); capSnow.scale.set(1, 1, 1); capSnow.position.set(cx, ch0 + chH - 0.29, cz); g.add(capSnow);
    g.updateMatrixWorld(true);
  }

  g.position.set(x, y, z); g.rotation.y = ry;
  shade(g);
  ctx.group.add(g);
  ctx.colliders.push({ type: 'box', x, z, hw: w / 2 + 0.35, hd: d / 2 + 0.35, rot: ry });
  if (chimney) {
    g.updateMatrixWorld(true);
    const topP = new THREE.Vector3(w * 0.28, top + 0.4 + roofH + 1.2, -d * 0.18).applyMatrix4(g.matrix);
    const smoke = new Riser({ count: 26, origin: topP, color: 0xdfe3ee, size: 2.4, life: 5, rise: 0.7, spread: 0.2, opacity: 0.35, drift: 1.6 });
    ctx.group.add(smoke.points);
    ctx.updaters.push((dt, t) => smoke.update(dt, t));
  }
  const doorPos = new THREE.Vector3(0, 0, d / 2 + 1.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(new THREE.Vector3(x, y, z));
  return { group: g, doorPos, eaveCurve: g.userData.eaveCurve };
}

// ------------------------------------------------------------------ rope-and-post timber bridge
// a, b: Vector3 deck end points (deck top). Registers walkable box platforms that follow the sag.
export function ropeBridge(ctx, a, b, { width = 2.4, sag = 0.6, posts = true } = {}) {
  const g = new THREE.Group();
  const len = Math.hypot(b.x - a.x, b.z - a.z), ang = Math.atan2(b.x - a.x, b.z - a.z);
  const n = Math.round(len / 0.36);
  const deckY = t => THREE.MathUtils.lerp(a.y, b.y, t) - Math.sin(t * Math.PI) * sag;
  const plankGeo = new RoundedBoxGeometry(width, 0.1, 0.3, 2, 0.035);
  const im = new THREE.InstancedMesh(plankGeo, MB.cedar, n);
  const d = new THREE.Object3D(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    d.position.set(THREE.MathUtils.lerp(a.x, b.x, t), deckY(t) - 0.05, THREE.MathUtils.lerp(a.z, b.z, t));
    d.rotation.set(rand(-0.03, 0.03), ang + rand(-0.04, 0.04), rand(-0.02, 0.02), 'YXZ');
    d.scale.set(rand(0.94, 1.04), 1, 1); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
    col.setHSL(0.07, 0.4, rand(0.55, 0.75)); im.setColorAt(i, col);
  }
  g.add(im);
  // stringers under the planks + snow along the edges
  const side = new THREE.Vector3(Math.cos(ang), 0, -Math.sin(ang));
  [-1, 1].forEach(s => {
    const pts = [], snowPts = [], rail = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const c = new THREE.Vector3(THREE.MathUtils.lerp(a.x, b.x, t), deckY(t), THREE.MathUtils.lerp(a.z, b.z, t));
      pts.push(c.clone().addScaledVector(side, s * (width / 2 - 0.15)).add(new THREE.Vector3(0, -0.16, 0)));
      snowPts.push(c.clone().addScaledVector(side, s * (width / 2 - 0.12)).add(new THREE.Vector3(0, 0.02, 0)));
      rail.push(c.clone().addScaledVector(side, s * (width / 2 + 0.05)).add(new THREE.Vector3(0, 1.05 - Math.sin(t * Math.PI) * 0.25, 0)));
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.09, 8), MB.cedarDark));
    const sn = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(snowPts), 40, 0.09, 8), MB.snow); sn.scale.y = 1; g.add(sn);
    // twisted rope hand rail + vertical suspenders
    const railCurve = new THREE.CatmullRomCurve3(rail);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(railCurve, 60, 0.045, 8), MB.rope));
    for (let i = 1; i < 12; i++) {
      const t = i / 12, top = railCurve.getPoint(t), bot = pts[Math.round(t * 16)].clone().add(new THREE.Vector3(0, 0.12, 0));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(top, bot), 2, 0.018, 5), MB.rope));
    }
  });
  // end posts: lathe-turned with carved knob caps, wrapped rope, snow caps
  if (posts) [a, b].forEach((p, k) => [-1, 1].forEach(s => {
    const pp = p.clone().addScaledVector(side, s * (width / 2 + 0.15));
    const post = new THREE.Mesh(new THREE.LatheGeometry([V2(0, -0.6), V2(0.16, -0.6), V2(0.15, 1.2), V2(0.18, 1.3), V2(0.18, 1.38), V2(0.12, 1.45), V2(0.13, 1.55), V2(0.06, 1.62), V2(0, 1.63)], 12), MB.cedar);
    post.position.copy(pp); g.add(post);
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 6, 16), MB.rope); wrap.rotation.x = Math.PI / 2; wrap.position.copy(pp).add(new THREE.Vector3(0, 1.05, 0)); g.add(wrap);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), MB.snow); cap.scale.y = 0.6; cap.position.copy(pp).add(new THREE.Vector3(0, 1.62, 0)); g.add(cap);
    ctx.colliders.push({ x: pp.x, z: pp.z, r: 0.22 });
    if (s === 1 && k === 0) { const lan = chainLantern(0.2, { light: false }); lan.position.copy(pp).add(new THREE.Vector3(0, 1.7, 0)); g.add(lan); }
  }));
  shade(g);
  ctx.group.add(g);
  // walkable segments
  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs, tm = (t0 + t1) / 2;
    ctx.platforms.push({ type: 'box', x: THREE.MathUtils.lerp(a.x, b.x, tm), z: THREE.MathUtils.lerp(a.z, b.z, tm), hw: width / 2 - 0.05, hd: len / segs / 2 + 0.06, rot: ang, top: deckY(tm), bottom: deckY(tm) - 0.4, surface: 'wood', ramp: { t0: deckY(t0), t1: deckY(t1), ang, cx: THREE.MathUtils.lerp(a.x, b.x, tm), cz: THREE.MathUtils.lerp(a.z, b.z, tm), half: len / segs / 2 } });
  }
  // keep walkers from stepping off the sides
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    [-1, 1].forEach(s => { const c = new THREE.Vector3(THREE.MathUtils.lerp(a.x, b.x, t), 0, THREE.MathUtils.lerp(a.z, b.z, t)).addScaledVector(side, s * (width / 2 + 0.25)); ctx.colliders.push({ x: c.x, z: c.z, r: 0.2, minY: deckY(t) - 0.5 }); });
  }
  return g;
}

// simple plank pier on lathe posts (for the lighthouse)
export function pier(ctx, a, b, { width = 2.2, y = 0, postDepth = 3 } = {}) {
  const g = new THREE.Group();
  const len = Math.hypot(b.x - a.x, b.z - a.z), ang = Math.atan2(b.x - a.x, b.z - a.z);
  const n = Math.round(len / 0.34);
  const im = new THREE.InstancedMesh(new RoundedBoxGeometry(width, 0.1, 0.3, 2, 0.035), MB.cedar, n);
  const d = new THREE.Object3D(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    d.position.set(THREE.MathUtils.lerp(a.x, b.x, t), y - 0.05, THREE.MathUtils.lerp(a.z, b.z, t)); d.rotation.set(0, ang + rand(-0.03, 0.03), 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
    col.setHSL(0.07, 0.35, rand(0.5, 0.7)); im.setColorAt(i, col);
  }
  g.add(im);
  const side = new THREE.Vector3(Math.cos(ang), 0, -Math.sin(ang));
  const postGeo = new THREE.LatheGeometry([V2(0, -postDepth), V2(0.17, -postDepth), V2(0.16, 0.25), V2(0.12, 0.38), V2(0, 0.4)], 10);
  for (let i = 0; i <= Math.round(len / 3); i++) [-1, 1].forEach(s => {
    const t = i / Math.round(len / 3);
    const p = new THREE.Vector3(THREE.MathUtils.lerp(a.x, b.x, t), y, THREE.MathUtils.lerp(a.z, b.z, t)).addScaledVector(side, s * (width / 2 + 0.1));
    const post = new THREE.Mesh(postGeo, MB.cedarDark); post.position.copy(p); g.add(post);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), MB.snow); cap.scale.y = 0.5; cap.position.copy(p).add(new THREE.Vector3(0, 0.38, 0)); g.add(cap);
    ctx.colliders.push({ x: p.x, z: p.z, r: 0.2 });
  });
  [-1, 1].forEach(s => {
    const pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3(THREE.MathUtils.lerp(a.x, b.x, t), y + 0.32 - Math.sin(t * Math.PI * Math.round(len / 3)) ** 2 * 0.12, THREE.MathUtils.lerp(a.z, b.z, t)).addScaledVector(side, s * (width / 2 + 0.1))); }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.035, 6), MB.rope));
  });
  shade(g);
  ctx.group.add(g);
  const segs = Math.max(1, Math.round(len / 4));
  for (let i = 0; i < segs; i++) {
    const tm = (i + 0.5) / segs;
    ctx.platforms.push({ type: 'box', x: THREE.MathUtils.lerp(a.x, b.x, tm), z: THREE.MathUtils.lerp(a.z, b.z, tm), hw: width / 2, hd: len / segs / 2 + 0.05, rot: ang, top: y, bottom: y - 0.5, surface: 'wood' });
  }
  return g;
}

// ------------------------------------------------------------------ lighthouse
export function lighthouse(ctx, x, y, z) {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.55, bumpMap: MB.stone.bumpMap, bumpScale: 0.8 });
  const red = new THREE.MeshPhysicalMaterial({ color: 0xb8162f, roughness: 0.45, clearcoat: 0.4 });
  const H = 11;
  const R = t => 1.75 - t * 0.55; // radius along the tower
  // banded tower: lathe slices so the stripes have tiny rounded lips
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands, t1 = (i + 1) / bands;
    const prof = [V2(R(t0) + 0.02, t0 * H), V2(R(t0) + 0.04, t0 * H + 0.06), V2(R(t1) + 0.04, t1 * H - 0.06), V2(R(t1) + 0.02, t1 * H)];
    const m = new THREE.Mesh(new THREE.LatheGeometry(prof, 32), i % 2 ? red : white); g.add(m);
  }
  // flared stone base
  const base = new THREE.Mesh(new THREE.LatheGeometry([V2(0, -0.3), V2(2.5, -0.3), V2(2.45, 0.1), V2(2.1, 0.5), V2(1.85, 0.9), V2(0, 0.9)], 32), MB.stone); g.add(base);
  // gallery deck with railings
  const deck = new THREE.Mesh(new THREE.LatheGeometry([V2(0, -0.15), V2(1.8, -0.15), V2(1.85, -0.05), V2(1.85, 0.05), V2(0, 0.05)], 32), MB.iron); deck.position.y = H; g.add(deck);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; const p = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(Math.sin(a) * 1.75, 0, Math.cos(a) * 1.75), new THREE.Vector3(Math.sin(a) * 1.75, 0.8, Math.cos(a) * 1.75)), 1, 0.025, 5), MB.iron); p.position.y = H; g.add(p); }
  [0.4, 0.8].forEach(yy => { const rr = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.03, 6, 48), MB.iron); rr.rotation.x = Math.PI / 2; rr.position.y = H + yy; g.add(rr); });
  // lamp room: glass drum with mullions, brass dome + finial
  const glass = new THREE.Mesh(new THREE.LatheGeometry([V2(1.0, 0), V2(1.0, 1.4)], 8), new THREE.MeshPhysicalMaterial({ color: 0xfff3d0, emissive: 0xffd080, emissiveIntensity: 1.2, transparent: true, opacity: 0.5, roughness: 0.05, side: THREE.DoubleSide })); glass.position.y = H; g.add(glass);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), new THREE.Vector3(Math.sin(a), 1.4, Math.cos(a))), 1, 0.04, 5), MB.iron); m.position.y = H; g.add(m); }
  const dome = new THREE.Mesh(new THREE.LatheGeometry([V2(1.25, 0), V2(1.2, 0.1), V2(1.0, 0.45), V2(0.6, 0.8), V2(0.2, 1.0), V2(0, 1.02)], 24), MB.brass); dome.position.y = H + 1.4; g.add(dome);
  const fin = new THREE.Mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.1, 0.05), V2(0.05, 0.3), V2(0.12, 0.4), V2(0, 0.6)], 12), MB.brass); fin.position.y = H + 2.4; g.add(fin);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.5, 2.2) })); lamp.position.y = H + 0.7; g.add(lamp);
  const beamGeo = new THREE.ConeGeometry(4, 46, 24, 1, true); beamGeo.translate(0, -23, 0); beamGeo.rotateZ(Math.PI / 2);
  // volumetric-looking beam: bright at the lamp, fading along its length and toward its silhouette edges
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { strength: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying vec2 vUv; varying float vFacing; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vec3 n = normalize(normalMatrix * normal); vFacing = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float strength; varying vec2 vUv; varying float vFacing; void main(){ float along = pow(vUv.y, 2.2); float edge = pow(vFacing, 1.5); gl_FragColor = vec4(vec3(1.0, 0.93, 0.72) * along * edge * 0.16 * strength, 1.0); }`
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  G.lighthouseBeam = beamMat;
  beam.position.y = H + 0.7; g.add(beam);
  const pl = new THREE.PointLight(0xffd890, 12, 18, 1.5); pl.position.y = H + 0.7; g.add(pl);
  // arched door + porthole windows
  const doorM = new THREE.Mesh(new THREE.ExtrudeGeometry((() => { const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.lineTo(-0.5, 1.4); s.absarc(0, 1.4, 0.5, Math.PI, 0, true); s.lineTo(0.5, 0); s.closePath(); return s; })(), { depth: 0.12, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }), MB.cedar);
  doorM.position.set(0, 0.85, 1.62); g.add(doorM);
  [3.6, 6.4, 9].forEach((yy, i) => { const w = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), MB.candle); const rr = R(yy / H) + 0.06; const a = i * 2.1; w.position.set(Math.sin(a) * rr, yy, Math.cos(a) * rr); w.rotation.y = a; g.add(w); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 6, 16), MB.brass); rim.position.copy(w.position); rim.rotation.y = a; g.add(rim); });
  g.position.set(x, y, z);
  shade(g);
  beam.castShadow = false; glass.castShadow = false;
  ctx.group.add(g);
  ctx.colliders.push({ x, z, r: 2.3 });
  ctx.updaters.push((dt, t) => { beam.rotation.y = t * 0.6; });
  return g;
}

// ------------------------------------------------------------------ lookout bench + brass viewfinder
export function lookout(ctx, x, y, z, ry, label = 'Lookout') {
  const g = new THREE.Group();
  // bench: beveled seat planks, curved carved backrest (tube splines), lathe legs
  for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.08, 0.16, 2, 0.03), MB.cedar); p.position.set(0, 0.52, -0.24 + i * 0.17); g.add(p); }
  for (let i = 0; i < 3; i++) {
    const pts = []; for (let k = 0; k <= 10; k++) { const t = k / 10; pts.push(new THREE.Vector3(-1.1 + t * 2.2, 0.8 + i * 0.2 + Math.sin(t * Math.PI) * 0.12, -0.4 - i * 0.04)); }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.05, 8), MB.cedar));
  }
  const legGeo = new THREE.LatheGeometry([V2(0, 0), V2(0.08, 0), V2(0.07, 0.15), V2(0.05, 0.3), V2(0.065, 0.45), V2(0.06, 0.5), V2(0, 0.5)], 10);
  [[-0.95, 0.2], [0.95, 0.2], [-0.95, -0.35], [0.95, -0.35]].forEach(([lx, lz]) => { const l = new THREE.Mesh(legGeo, MB.cedarDark); l.position.set(lx, 0, lz); g.add(l); });
  [-1.05, 1.05].forEach(lx => { const back = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(lx, 0, -0.38), new THREE.Vector3(lx, 0.6, -0.4), new THREE.Vector3(lx, 1.3, -0.5)]), 10, 0.055, 8), MB.cedarDark); g.add(back); });
  const snow = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.08, 0.4, 2, 0.04), MB.snow); snow.position.set(0.2, 0.6, -0.05); g.add(snow);
  // viewfinder on a turned post next to the bench
  const vf = new THREE.Group();
  const post = new THREE.Mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.25, 0), V2(0.22, 0.1), V2(0.09, 0.2), V2(0.07, 1.0), V2(0.12, 1.1), V2(0, 1.12)], 16), MB.iron); vf.add(post);
  const head = new THREE.Group(); head.position.y = 1.3; vf.add(head);
  const body = new THREE.Mesh(new THREE.LatheGeometry([V2(0, -0.2), V2(0.16, -0.2), V2(0.2, -0.1), V2(0.2, 0.12), V2(0.15, 0.2), V2(0, 0.2)], 16), MB.brass); body.rotation.x = Math.PI / 2; head.add(body);
  [-0.09, 0.09].forEach(ex => { const eye = new THREE.Mesh(new THREE.LatheGeometry([V2(0.05, 0), V2(0.07, 0.02), V2(0.07, 0.12), V2(0.05, 0.14)], 12), MB.brass); eye.rotation.x = -Math.PI / 2; eye.position.set(ex, 0.05, -0.2); head.add(eye); });
  [-0.12, 0.12].forEach(ex => { const lens = new THREE.Mesh(new THREE.LatheGeometry([V2(0.06, 0), V2(0.09, 0.05), V2(0.09, 0.22)], 12), MB.brass); lens.rotation.x = Math.PI / 2; lens.position.set(ex, 0, 0.2); head.add(lens); const gl = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), new THREE.MeshPhysicalMaterial({ color: 0x4060a0, roughness: 0.02, clearcoat: 1, metalness: 0.3 })); gl.position.set(ex, 0, 0.43); head.add(gl); });
  const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 6, 16, Math.PI), MB.iron); yoke.rotation.z = Math.PI; yoke.position.y = -0.02; head.add(yoke);
  vf.position.set(1.7, 0, 0.1);
  g.add(vf);
  // little carved plaque
  const plaque = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.26, 0.05, 2, 0.02), [MB.cedar, MB.cedar, MB.cedar, MB.cedar, new THREE.MeshStandardMaterial({ map: signTexture(label, { bg: '#5c3a21', w: 420, h: 120 }) }), MB.cedar]);
  plaque.position.set(0, 1.55, -0.46); plaque.rotation.x = -0.15; g.add(plaque);
  g.position.set(x, y, z); g.rotation.y = ry;
  shade(g);
  ctx.group.add(g);
  ctx.colliders.push({ type: 'box', x, z, hw: 1.15, hd: 0.4, rot: ry });
  const vfp = new THREE.Vector3(1.7, 0, 0.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(new THREE.Vector3(x, y, z));
  ctx.colliders.push({ x: vfp.x, z: vfp.z, r: 0.3 });
  return { group: g, head, vfPos: vfp, seat: new THREE.Vector3(0, 0, 0.35).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(new THREE.Vector3(x, y, z)), ry };
}

// ------------------------------------------------------------------ fire pit
export function firePit(ctx, x, y, z) {
  const g = new THREE.Group();
  for (let i = 0; i < 11; i++) { const a = i / 11 * Math.PI * 2; const s = boulder(0.3, i); s.position.set(Math.cos(a) * 0.95, 0.1, Math.sin(a) * 0.95); g.add(s); }
  [[0, 0.5], [1.2, -0.4], [2.3, 0.2]].forEach(([a, tilt]) => { const lg = new THREE.Mesh(logGeometry(1.2, 0.11, a), MB.bark); lg.rotation.set(0, a, tilt * 0.3); lg.position.y = 0.18; g.add(lg); });
  const flames = [];
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.22 - i * 0.03, 10, 8), MB.flame); f.position.set((i - 1.5) * 0.12, 0.45 + i * 0.05, 0); f.scale.y = 2; g.add(f); flames.push(f); }
  const light = new THREE.PointLight(0xff8a3a, 14, 10, 1.5); light.position.y = 0.9; g.add(light);
  const embers = new Riser({ count: 22, origin: new THREE.Vector3(x, y + 0.4, z), color: 0xff9a3c, size: 0.22, life: 1.8, rise: 1.2, spread: 0.35, additive: true, opacity: 1, drift: 0 });
  ctx.group.add(embers.points);
  g.position.set(x, y, z);
  shade(g); flames.forEach(f => { f.castShadow = false; });
  ctx.group.add(g);
  ctx.colliders.push({ x, z, r: 1.15 });
  ctx.updaters.push((dt, t) => {
    embers.update(dt, t);
    light.intensity = 12 + Math.sin(t * 17) * 2 + Math.sin(t * 7.3) * 3;
    flames.forEach((f, i) => { f.scale.y = 2 + Math.sin(t * 11 + i * 2) * 0.4; f.position.x = (i - 1.5) * 0.12 + Math.sin(t * 6 + i) * 0.03; });
  });
  return { group: g, pos: new THREE.Vector3(x, y, z) };
}

// ------------------------------------------------------------------ lathe-turned timber post with a lantern (trail marker)
export function trailPost(ctx, x, y, z, lantern = true) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.13, 0), V2(0.12, 1.5), V2(0.15, 1.6), V2(0.15, 1.68), V2(0.08, 1.75), V2(0, 1.76)], 10), MB.cedar); g.add(post);
  const arm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0.2, 1.62, 0), new THREE.Vector3(0.42, 1.6, 0)]), 8, 0.022, 6), MB.iron); g.add(arm);
  if (lantern) { const l = chainLantern(0.12); l.position.set(0.42, 1.6, 0); g.add(l); }
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), MB.snow); cap.scale.y = 0.5; cap.position.y = 1.74; g.add(cap);
  g.position.set(x, y, z); g.rotation.y = Math.random() * 6;
  shade(g);
  ctx.group.add(g);
  ctx.colliders.push({ x, z, r: 0.2 });
  return g;
}
