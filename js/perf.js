// Rendering performance: automatic draw-call batching, instanced-mesh chunking, baked lantern
// light pools and contact shadows. Nothing here changes how the scene is authored. The builders keep
// making ordinary meshes, and this module merges whatever stays still into a few big ones.
//
// How the static batcher stays safe:
//  - It watches a room for a moment before batching and only merges meshes that didn't move,
//    change geometry or change visibility during that time.
//  - Originals are NOT deleted. They move to a hidden layer, so game code can still find, move,
//    raycast or remove them.
//  - A watchdog sweeps the originals every few frames. If one of them changes (moves, hides,
//    swaps material, gets removed), its batch is dissolved and the originals are restored. A
//    pop-up target or a collected gift therefore keeps working exactly as before.
//
// What lets so much merge:
//  - Per-mesh values move into vertex attributes: colour (vertex colours), roughness / metalness /
//    emissive (a small shader patch), and each instance's matrix and colour for static InstancedMeshes.
//    Meshes then only need the same kind of material to share a draw call.
//  - Shadow casters get a separate depth-only proxy, drawn only on the rare frames that refresh the
//    cached shadow map. The main pass draws each batch once.
//  - The work is time-sliced: merging, shader compiles (compileAsync) and buffer uploads are spread
//    over a few frames before the batches are swapped in.
//  - Animated rigs (penguins, pets) use CrowdSkin instead: one skinned mesh per material type, with each
//    part as a bone that follows its original object.
import * as THREE from 'three';
import { G } from './state.js';
import { softDot } from './textures.js';

export const HIDDEN = 30;              // layer the batched originals live on
const CHUNK = 120;                     // cell size for splitting big instanced sets (instances are cheap, calls aren't)
const CELL = 100;                      // spatial cell size (metres) for merged batches
const _m = new THREE.Matrix4(), _n3 = new THREE.Matrix3(), _v = new THREE.Vector3(), _s = new THREE.Sphere();
const _box = new THREE.Box3();

// ------------------------------------------------------------------ eligibility
// A material whose shader patch only uses world-space data (userData.mergeSafe) survives being baked into
// world space; anything else that patches the shader (wind sway, custom ShaderMaterials) stays as it is.
function plainMaterial(m) {
  return m && !Array.isArray(m) && !m.isShaderMaterial && !m.isRawShaderMaterial && !m.userData.noBatch &&
    (!Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile') || m.userData.mergeSafe === true);
}
// Material.clone() drops shader patches; carry the merge-safe ones over
function cloneMat(m) {
  const c = m.clone();
  if (Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) { c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; }
  return c;
}
// Plain meshes, multi-material meshes (one part per geometry group) and small static InstancedMeshes (one part
// per instance) can all be baked into the world batches.
const INST_MAX = 1500, INST_VERTS = 120000;
function batchableMesh(o) {
  if (!o.isMesh || o.isSkinnedMesh || o.userData.noBatch || o.userData.batched) return false;
  const g = o.geometry;
  if (!g || !g.attributes.position || g.morphAttributes.position || (g.drawRange.count !== Infinity && g.drawRange.count < (g.index ? g.index.count : g.attributes.position.count))) return false;
  if (g.isInstancedBufferGeometry) return false;
  if (Array.isArray(o.material)) { if (!g.groups.length || !o.material.every(plainMaterial)) return false; }
  else if (!plainMaterial(o.material)) return false;
  if (o.isInstancedMesh) {
    if (Array.isArray(o.material) || o.instanceMatrix.usage === THREE.DynamicDrawUsage || o.count > INST_MAX || o.count * g.attributes.position.count > INST_VERTS) return false;
    if (o.instanceColor && o.instanceColor.usage === THREE.DynamicDrawUsage) return false;
  }
  if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  return true;
}
const matsOf = o => Array.isArray(o.material) ? o.material : [o.material];
function underNoBatch(o, root) { for (let p = o; p && p !== root; p = p.parent) if (p.userData.noBatch) return true; return false; }
function effVisible(o, root) { for (let p = o; p; p = p.parent) { if (!p.visible) return false; if (p === root) break; } return true; }

// identical-looking materials share one, so their meshes can merge
const MAT_KEYS = ['type', 'side', 'transparent', 'opacity', 'roughness', 'metalness', 'emissiveIntensity', 'flatShading', 'vertexColors', 'depthWrite', 'depthTest', 'blending', 'toneMapped', 'fog', 'alphaTest',
  'clearcoat', 'clearcoatRoughness', 'sheen', 'sheenRoughness', 'transmission', 'thickness', 'ior', 'envMapIntensity', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'wireframe', 'bumpScale', 'normalScale', 'iridescence', 'specularIntensity', 'reflectivity', 'shininess'];
const MAP_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap', 'envMap', 'clearcoatNormalMap', 'sheenColorMap', 'specularMap', 'lightMap'];
const COL_KEYS = ['color', 'emissive', 'sheenColor', 'specular', 'specularColor', 'attenuationColor'];
// fold = the colour goes into vertex colours, so it (and vertexColors) is left out of the signature; for lit
// (standard / physical) materials roughness, metalness and emissive move into vertex attributes as well
const PBR_FOLD = new Set(['roughness', 'metalness', 'emissiveIntensity', 'emissive']);
function matSig(m, fold = false) {
  const pbr = fold && m.isMeshStandardMaterial;
  let s = m.type + '|' + (m.customProgramCacheKey ? m.customProgramCacheKey() : '') + '|';
  for (const k of MAT_KEYS) { if (fold && k === 'vertexColors') continue; if (pbr && PBR_FOLD.has(k)) continue; const v = m[k]; s += (v && v.isVector2 ? v.x + ',' + v.y : v) + '|'; }
  for (const k of COL_KEYS) { if (fold && k === 'color') continue; if (pbr && PBR_FOLD.has(k)) continue; s += (m[k] ? m[k].getHexString() : '-') + '|'; }
  for (const k of MAP_KEYS) s += (m[k] ? m[k].uuid : '-') + '|';
  return s;
}
const canonical = new Map();          // signature -> material
// signatures are memoised per commit pass (a pass sees each shared material hundreds of times)
let sigEpoch = 0;
const sigMemo = new WeakMap();
function memoSig(m, fold) {
  let e = sigMemo.get(m);
  if (!e || e.ep !== sigEpoch) { e = { ep: sigEpoch, f: null, n: null }; sigMemo.set(m, e); }
  const k = fold ? 'f' : 'n';
  return e[k] !== null ? e[k] : (e[k] = matSig(m, fold));
}
function canon(m) { const k = memoSig(m, false); let c = canonical.get(k); if (!c) { c = m; canonical.set(k, m); } return c; }
// Materials that differ only by .color share one white, vertex-coloured copy (the tint is baked per vertex)
const folded = new Map();
function foldMat(m) {
  if (!m.color) return null;
  const k = memoSig(m, true);
  let c = folded.get(k);
  if (!c) {
    c = cloneMat(m); c.vertexColors = true; c.color.set(0xffffff); c.userData.noBatch = true; c.userData.folded = true;
    if (m.isMeshStandardMaterial) pbrFold(c);
    folded.set(k, c);
  }
  return c;
}
// per-vertex roughness / metalness (aRM) and emissive radiance (aEm = emissive * intensity), multiplied into the
// standard shader's own factors, which are set to 1 on the shared material
function pbrFold(c) {
  c.roughness = 1; c.metalness = 1; c.emissive.setRGB(1, 1, 1); c.emissiveIntensity = 1; c.userData.pbrFold = true;
  const prev = Object.prototype.hasOwnProperty.call(c, 'onBeforeCompile') ? c.onBeforeCompile : null;
  const prevKey = prev && c.customProgramCacheKey ? c.customProgramCacheKey() : '';
  c.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.vertexShader = 'attribute vec2 aRM;\nattribute vec3 aEm;\nvarying vec2 vRM;\nvarying vec3 vEm;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRM = aRM; vEm = aEm;');
    sh.fragmentShader = 'varying vec2 vRM;\nvarying vec3 vEm;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor *= vRM.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= vRM.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vEm;');
  };
  c.customProgramCacheKey = () => prevKey + '-pbrfold';
}
const volatileSig = m => (m.color ? m.color.getHex() : 0) + ':' + (m.emissive ? m.emissive.getHex() : 0) + ':' + m.emissiveIntensity + ':' + m.opacity;

// ------------------------------------------------------------------ geometry merging
// bake a list of { geometry, matrix } into one indexed geometry (positions in the target space)
function mergeInto(items, withUV, colSize, pbr = false) {
  const g = mergeGen(items, withUV, colSize, pbr, null);
  let r; while (!(r = g.next()).done);
  return r.value;
}
// resumable merge: yields between items whenever over() says the frame's budget is spent
function* mergeGen(items, withUV, colSize, pbr, over) {
  let nv = 0, ni = 0;
  const span = it => { const g = it.geometry, total = g.index ? g.index.count : g.attributes.position.count; if (!it.range) return [0, total]; const a = Math.min(it.range[0], total); return [a, Math.min(total, a + it.range[1])]; };
  for (const it of items) { const [a, b] = span(it); nv += it.geometry.attributes.position.count; ni += b - a; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
  const uvs = withUV ? new Float32Array(nv * 2) : null, cols = colSize ? new Float32Array(nv * colSize) : null;
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const rm = pbr ? new Float32Array(nv * 2) : null, em = pbr ? new Float32Array(nv * 3) : null;
  let vo = 0, io = 0;
  for (const it of items) {
    const g = it.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color;
    _n3.getNormalMatrix(it.matrix);
    const flip = it.matrix.determinant() < 0;
    const e = it.matrix.elements, q = _n3.elements, n = P.count;
    // fast path: plain (non-interleaved, non-normalized) float attributes read straight from their arrays
    const raw = A => A && !A.isInterleavedBufferAttribute && !A.normalized && A.itemSize >= 2;
    if (raw(P) && (!N || raw(N))) {
      const pa = P.array, ps = P.itemSize, na = N ? N.array : null, ns = N ? N.itemSize : 0;
      for (let i = 0; i < n; i++) {
        const x = pa[i * ps], y = pa[i * ps + 1], z = pa[i * ps + 2], o = (vo + i) * 3;
        pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (na) {
          const a = na[i * ns], b = na[i * ns + 1], c = na[i * ns + 2];
          let u = q[0] * a + q[3] * b + q[6] * c, v = q[1] * a + q[4] * b + q[7] * c, w = q[2] * a + q[5] * b + q[8] * c;
          const l = Math.hypot(u, v, w) || 1; nor[o] = u / l; nor[o + 1] = v / l; nor[o + 2] = w / l;
        }
      }
    } else {
      for (let i = 0; i < n; i++) {
        _v.fromBufferAttribute(P, i).applyMatrix4(it.matrix); pos[(vo + i) * 3] = _v.x; pos[(vo + i) * 3 + 1] = _v.y; pos[(vo + i) * 3 + 2] = _v.z;
        if (N) { _v.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize(); nor[(vo + i) * 3] = _v.x; nor[(vo + i) * 3 + 1] = _v.y; nor[(vo + i) * 3 + 2] = _v.z; }
      }
    }
    if (uvs && U) {
      if (raw(U)) { const ua = U.array, us = U.itemSize; for (let i = 0; i < n; i++) { uvs[(vo + i) * 2] = ua[i * us]; uvs[(vo + i) * 2 + 1] = ua[i * us + 1]; } }
      else for (let i = 0; i < n; i++) { uvs[(vo + i) * 2] = U.getX(i); uvs[(vo + i) * 2 + 1] = U.getY(i); }
    }
    if (cols) {
      const useC = C && it.useC !== false, t = it.tint, tr = t ? t.r : 1, tg = t ? t.g : 1, tb = t ? t.b : 1;
      const ca = useC && raw(C) ? C.array : null, cs = useC ? C.itemSize : 0;
      for (let i = 0; i < n; i++) {
        const o = (vo + i) * colSize;
        for (let c = 0; c < colSize; c++) {
          let val = !useC || c >= cs ? 1 : ca ? ca[i * cs + c] : C.getComponent(i, c);
          if (c < 3) val *= c === 0 ? tr : c === 1 ? tg : tb;
          cols[o + c] = val;
        }
      }
    }
    if (pbr) {
      const m = it.pbr;
      for (let i = 0; i < P.count; i++) {
        rm[(vo + i) * 2] = m.roughness; rm[(vo + i) * 2 + 1] = m.metalness;
        em[(vo + i) * 3] = m.emissive.r * m.emissiveIntensity; em[(vo + i) * 3 + 1] = m.emissive.g * m.emissiveIntensity; em[(vo + i) * 3 + 2] = m.emissive.b * m.emissiveIntensity;
      }
    }
    const I = g.index, [k0, k1] = span(it);
    for (let k = k0; k < k1; k += 3) {
      const a = I ? I.getX(k) : k, b = I ? I.getX(k + 1) : k + 1, c = I ? I.getX(k + 2) : k + 2;
      idx[io++] = vo + a; idx[io++] = vo + (flip ? c : b); idx[io++] = vo + (flip ? b : c);
    }
    vo += P.count;
    if (over && over()) yield;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uvs) out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (cols) out.setAttribute('color', new THREE.BufferAttribute(cols, colSize));
  if (pbr) { out.setAttribute('aRM', new THREE.BufferAttribute(rm, 2)); out.setAttribute('aEm', new THREE.BufferAttribute(em, 3)); }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}
const noRaycast = () => {};

// ------------------------------------------------------------------ batch bookkeeping + watchdog
const batches = [];                    // live static batches
const watch = [];                      // { o, batch, ... } entries swept by the watchdog
let sweep = 0;
function hideOriginal(o) { o.userData.batchMask = o.layers.mask; o.layers.set(HIDDEN); o.userData.batched = true; }
function restoreOriginal(o) { o.layers.mask = o.userData.batchMask !== undefined ? o.userData.batchMask : 1; o.userData.batched = false; }
function dissolve(b, reason, rebatch = false) {
  if (b.dead) return;
  b.dead = true;
  if (b.mesh.parent) b.mesh.parent.remove(b.mesh);
  b.mesh.geometry.dispose();
  if (b.proxy) {
    if (b.proxy.parent) b.proxy.parent.remove(b.proxy);
    b.proxy.geometry.dispose();
    const i = shadowProxies.indexOf(b.proxy); if (i >= 0) shadowProxies.splice(i, 1);
  }
  // members that still haven't moved may be merged again; anything else is dynamic and stays out for good
  b.members.forEach(w => {
    // a mesh split over several batches (multi-material) goes back whole, so the other batches go too
    if (w.batches) for (const b2 of w.batches) if (b2 !== b) dissolve(b2, reason, rebatch);
    restoreOriginal(w.o); if (!rebatch) w.o.userData.noBatch = true; w.dead = true;
  });
  if (G.perf) { G.perf.dissolved++; G.perf.lastDissolve = reason; if (rebatch) G.perf.rebatch = true; }
  G.shadowDirty = true;
}
// sweep a slice of the watched originals each frame; anything that changed dissolves its batch
const chunkWatch = [];
export function watchdog(budget = 600) {
  // chunked instanced meshes: if the game ever edits the original's instances, go back to it
  for (let i = chunkWatch.length - 1; i >= 0; i--) {
    const c = chunkWatch[i];
    if (c.im.instanceMatrix.version !== c.ver || (c.im.instanceColor && c.im.instanceColor.version !== c.cver) || !c.im.parent) {
      c.parts.forEach(p => { if (p.parent) p.parent.remove(p); p.dispose(); });
      c.im.visible = true; c.im.userData.chunked = false; chunkWatch.splice(i, 1); G.shadowDirty = true;
    }
  }
  if (!watch.length) return;
  for (let k = 0; k < budget && watch.length; k++) {
    if (sweep >= watch.length) { sweep = 0; for (let i = watch.length - 1; i >= 0; i--) if (watch[i].dead) watch.splice(i, 1); if (!watch.length) return; }
    const w = watch[sweep++];
    if (w.dead || w.batch.dead) { w.dead = true; continue; }
    const o = w.o;
    let changed = o.parent !== w.parent || o.material !== w.material || o.geometry !== w.geometry || o.geometry.attributes.position.version !== w.ver || instChanged(o, w);
    if (!changed) {
      const e = o.matrixWorld.elements, s = w.mat;
      for (let i = 0; i < 16; i++) if (Math.abs(e[i] - s[i]) > 1e-4) { changed = true; break; }
    }
    if (!changed) changed = !effVisible(o, w.root);
    if (changed) { dissolve(w.batch, o.name || o.geometry.type); continue; }
    // a shared/folded material started animating its colour (e.g. lanterns at sunset): split the batch, but let
    // its members be merged again on the next pass, this time on their own live material
    if (w.dedupe && vsigOf(o) !== w.vsig) { matsOf(o).forEach(m => { m.userData.animated = true; }); dissolve(w.batch, 'animated', true); }
  }
}
const vsigOf = o => Array.isArray(o.material) ? o.material.map(volatileSig).join('|') : volatileSig(o.material);
const instChanged = (o, w) => o.isInstancedMesh && (o.instanceMatrix.version !== w.iver || o.count !== w.icount || (o.instanceColor ? o.instanceColor.version : -1) !== w.cver);
function snapshot(o, root) {
  return { o, root, parent: o.parent, material: o.material, geometry: o.geometry, ver: o.geometry.attributes.position.version,
    mat: Float32Array.from(o.matrixWorld.elements), vis: effVisible(o, root), vsig: vsigOf(o),
    iver: o.isInstancedMesh ? o.instanceMatrix.version : 0, icount: o.count, cver: o.isInstancedMesh && o.instanceColor ? o.instanceColor.version : -1 };
}

// ------------------------------------------------------------------ shadow-only proxies
// Shadows are cached and only re-rendered now and then, so casters don't need their own main-pass draw calls.
// Each batch keeps one main-pass mesh (castShadow off) plus a hidden depth-only proxy of its casters, which is
// switched on just for the frames that refresh the shadow map. It writes no colour or depth in the main pass.
export const shadowProxies = [];
const proxyMats = new Map();
function proxyMaterial(m) {
  const at = m.alphaTest > 0 && (m.map || m.alphaMap);
  const k = m.side + '|' + (m.shadowSide ?? '') + '|' + (at ? m.alphaTest + (m.map ? m.map.uuid : '') + (m.alphaMap ? m.alphaMap.uuid : '') : '');
  let p = proxyMats.get(k);
  if (!p) {
    p = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: m.side });
    p.shadowSide = m.shadowSide;
    if (at) { p.map = m.map; p.alphaMap = m.alphaMap; p.alphaTest = m.alphaTest; }
    proxyMats.set(k, p);
  }
  return p;
}
function shadowProxyMesh(geo, mat, root) {
  const p = new THREE.Mesh(geo, proxyMaterial(mat));
  p.castShadow = true; p.receiveShadow = false; p.visible = false;
  p.matrixAutoUpdate = false; p.raycast = noRaycast; p.userData.batch = true; p.userData.noBatch = true; p.userData.shadowProxy = true;
  root.add(p); p.updateMatrixWorld(true);
  shadowProxies.push(p);
  return p;
}
export function showShadowProxies(on) { for (const p of shadowProxies) p.visible = on; }

// ------------------------------------------------------------------ 1) world-static batching
// Phase 1 (observe): remember every candidate. Phase 2 (commit, after a while): merge the ones that stayed still.
export function observeStatic(root) {
  root.updateMatrixWorld(true);
  const cands = [];
  root.traverse(o => { if (batchableMesh(o) && !underNoBatch(o, root)) cands.push(snapshot(o, root)); });
  return { root, cands };
}
export function commitStatic(obs, { smallR = 0.9, shadowMinR = 0.3 } = {}) {
  const { root, cands } = obs;
  root.updateMatrixWorld(true);
  const groups = new Map();
  const splitSmall = (G.lodDistance || 170) < 120;
  sigEpoch++;
  let kept = 0;
  const _ic = new THREE.Color();
  for (const c of cands) {
    const o = c.o;
    if (!o.parent || o.userData.noBatch || o.userData.batched || !batchableMesh(o)) continue;
    if (o.material !== c.material || o.geometry !== c.geometry || o.geometry.attributes.position.version !== c.ver || instChanged(o, c)) continue;
    const e = o.matrixWorld.elements; let moved = false;
    for (let i = 0; i < 16; i++) if (Math.abs(e[i] - c.mat[i]) > 1e-4) { moved = true; break; }
    if (moved || !c.vis || !effVisible(o, root)) continue;
    // colour / glow animating (twinkling bulbs, lanterns): keep the live material so the animation still shows
    const vsNow = vsigOf(o);
    const mats = matsOf(o);
    if (vsNow !== c.vsig) mats.forEach(m => { m.userData.animated = true; });
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    // ---- split the candidate into parts: { material, geometry, matrix, range, instColor }
    const parts = [];
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        const m4 = new THREE.Matrix4(); o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld);
        parts.push({ material: o.material, matrix: m4, range: null, inst: o.instanceColor ? o.getColorAt(i, new THREE.Color()) : null });
      }
    } else if (Array.isArray(o.material)) {
      for (const g of o.geometry.groups) { const m = o.material[g.materialIndex]; if (m && m.visible !== false) parts.push({ material: m, matrix: o.matrixWorld, range: [g.start, g.count], inst: null }); }
    } else parts.push({ material: o.material, matrix: o.matrixWorld, range: null, inst: null });
    // instance colours can only be baked into a colour-folded material
    if (o.instanceColor && (o.material.userData.animated || !o.material.color)) continue;
    const items = [];
    let ok = true;
    for (const pt of parts) {
      const m = pt.material, animated = !!m.userData.animated;
      _s.copy(o.geometry.boundingSphere).applyMatrix4(pt.matrix);
      const small = _s.radius < smallR;
      const cast = o.castShadow && _s.radius >= shadowMinR;   // tiny props don't need to be in the shadow map
      const C = m.vertexColors ? o.geometry.attributes.color : null;
      const fm = animated ? null : foldMat(m);
      if (pt.inst && !fm) { ok = false; break; }
      const mat = animated ? m : fm || canon(m);
      const col = fm ? Math.max(3, C ? C.itemSize : 3) : (C ? C.itemSize : 0);
      const attr = (o.geometry.attributes.uv ? 'u' : '') + (col ? 'c' + col : '');
      // casters and non-casters share one main-pass mesh (the casters also go into a shadow-only proxy); cells are
      // centred on the origin (the town would otherwise be cut into four); small props only get their own
      // distance-culled batches on presets with a short draw distance (Low / Medium)
      const key = [mat.uuid, o.receiveShadow, o.renderOrder, attr, small && splitSmall ? 's' : 'b', Math.floor(_s.center.x / CELL + 0.5), Math.floor(_s.center.z / CELL + 0.5)].join('/');
      let tint = fm ? m.color : null;
      if (pt.inst) tint = _ic.copy(m.color).multiply(pt.inst).clone();
      items.push({ key, mat, small: small && splitSmall, col, c, geometry: o.geometry, matrix: pt.matrix, range: pt.range, tint, useC: !!C, pbr: m, cast, dedupe: mat !== m });
    }
    if (!ok || !items.length) continue;
    c.simple = items.length === 1 && !o.isInstancedMesh;
    c.dedupe = items.some(it => it.dedupe);
    c.batches = [];
    for (const it of items) {
      let gr = groups.get(it.key);
      if (!gr) groups.set(it.key, gr = { mat: it.mat, recv: o.receiveShadow, order: o.renderOrder, small: it.small, uv: !!o.geometry.attributes.uv, col: it.col, list: [] });
      gr.list.push(it);
    }
    kept++;
  }
  // the merging itself is time-sliced (see commitStep): batches are baked a few per frame while hidden, then all
  // switched in at once, so entering a room never stalls on one long frame
  return { root, list: [...groups.values()], i: 0, built: [], stats: { candidates: cands.length, kept, batches: 0, merged: 0 } };
}
// Bake queued groups for up to `budgetMs`; returns the stats once every batch is live (null while still working).
export function commitStep(job, budgetMs = 4) {
  const t0 = performance.now(), root = job.root;
  job.deadline = t0 + budgetMs;
  const over = job.over || (job.over = () => performance.now() > job.deadline);
  while (job.cur || job.i < job.list.length) {
    if (!job.cur) {
      const gr = job.list[job.i++];
      // a lone plain mesh gains nothing; parts of split meshes / instances always merge (their original gets hidden)
      if (gr.list.length < 2 && !gr.small && gr.list[0].c.simple) continue;
      if (gr.list.some(it => !it.c.o.parent)) continue;
      job.cur = { gr, gen: mergeGen(gr.list, gr.uv, gr.col, !!gr.mat.userData.pbrFold, over), geo: null, pgen: null };
    }
    const cur = job.cur, gr = cur.gr;
    // big groups (hundreds of thousands of vertices) are merged across several frames
    if (!cur.geo) { const r = cur.gen.next(); if (!r.done) return null; cur.geo = r.value; }
    const casters = gr.list.filter(it => it.cast);
    let pgeo = null;
    if (casters.length) {
      const at = gr.mat.alphaTest > 0 && (gr.mat.map || gr.mat.alphaMap);
      if (!cur.pgen) cur.pgen = mergeGen(casters.map(it => ({ geometry: it.geometry, matrix: it.matrix, range: it.range })), !!at && casters.every(it => it.geometry.attributes.uv), 0, false, over);
      const r = cur.pgen.next(); if (!r.done) return null; pgeo = r.value;
    }
    job.cur = null;
    const geo = cur.geo;
    const mesh = new THREE.Mesh(geo, gr.mat);
    mesh.castShadow = false; mesh.receiveShadow = gr.recv; mesh.renderOrder = gr.order;
    mesh.matrixAutoUpdate = false; mesh.raycast = noRaycast; mesh.visible = false;
    mesh.userData.batch = true; mesh.userData.noBatch = true;
    root.add(mesh); mesh.updateMatrixWorld(true);
    const proxy = pgeo ? shadowProxyMesh(pgeo, gr.mat, root) : null;
    const b = { mesh, proxy, members: [], small: gr.small, center: geo.boundingSphere.center.clone(), radius: geo.boundingSphere.radius };
    for (const it of gr.list) {
      const c = it.c;
      if (c.batches.includes(b)) continue;
      c.batches.push(b); b.members.push(c);
      // what got baked: the watchdog compares against this, so anything that moves from now on splits the batch
      if (!c.baked) { c.baked = true; c.vsig = vsigOf(c.o); c.mat = Float32Array.from(c.o.matrixWorld.elements); }
    }
    job.built.push(b);
    if (over()) return null;
  }
  // all baked: compile their shader programs off the main thread first (no hitch on the swap frame), then swap in
  if (!job.compiled) {
    if (!job.compiling) {
      job.compiling = true;
      const p = job.compile && job.built.length ? job.compile(job.built.map(b => b.mesh)) : null;
      if (!p) job.compiled = true;
      else { p.then(() => { job.compiled = true; }, () => { job.compiled = true; }); return null; }
    } else return null;
  }
  // upload the new vertex buffers a few batches per frame (otherwise they all go to the GPU on the swap frame)
  if (job.warm) {
    job.w = job.w || 0;
    while (job.w < job.built.length) {
      const b = job.built[job.w++];
      job.warm(b.mesh); if (b.proxy) job.warm(b.proxy);
      if (performance.now() - t0 > budgetMs) return null;
    }
  }
  const members = new Set();
  for (const b of job.built) {
    b.mesh.visible = true; batches.push(b);
    for (const c of b.members) if (!members.has(c)) { members.add(c); hideOriginal(c.o); c.batch = b; watch.push(c); }
  }
  G.shadowDirty = true;
  job.stats.batches = job.built.length; job.stats.merged = members.size;
  return job.stats;
}

// ------------------------------------------------------------------ 3) chunk big static InstancedMeshes so they frustum-cull
export function chunkInstanced(root, minSpread = 50) {
  root.updateMatrixWorld(true);
  const list = [];
  root.traverse(o => { if (o.isInstancedMesh && !o.userData.noBatch && !o.userData.batched && !o.userData.chunked && o.count > 12 && o.visible && o.instanceMatrix.usage !== THREE.DynamicDrawUsage) list.push(o); });
  let made = 0;
  for (const im of list) {
    const cells = new Map();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, _m); _m.premultiply(im.matrixWorld); _v.setFromMatrixPosition(_m);
      const k = Math.floor(_v.x / CHUNK + 0.5) + "," + Math.floor(_v.z / CHUNK + 0.5);
      let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(i);
    }
    if (cells.size < 2) continue;
    // spread check: only worth it when instances cover a large area
    _box.makeEmpty();
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, _m); _box.expandByPoint(_v.setFromMatrixPosition(_m)); }
    if (Math.max(_box.max.x - _box.min.x, _box.max.z - _box.min.z) < minSpread) continue;
    const col = new THREE.Color(), parts = [];
    for (const ids of cells.values()) {
      const part = new THREE.InstancedMesh(im.geometry, im.material, ids.length);
      ids.forEach((id, j) => { im.getMatrixAt(id, _m); part.setMatrixAt(j, _m); if (im.instanceColor) { im.getColorAt(id, col); part.setColorAt(j, col); } });
      part.castShadow = im.castShadow; part.receiveShadow = im.receiveShadow; part.renderOrder = im.renderOrder;
      part.position.copy(im.position); part.quaternion.copy(im.quaternion); part.scale.copy(im.scale);
      part.userData.chunked = true; part.userData.noBatch = true;
      part.computeBoundingSphere();
      im.parent.add(part); made++; parts.push(part);
    }
    im.visible = false; im.userData.chunked = true; im.userData.noBatch = true;
    chunkWatch.push({ im, ver: im.instanceMatrix.version, cver: im.instanceColor ? im.instanceColor.version : 0, parts });
  }
  G.shadowDirty = true;
  return made;
}

// ------------------------------------------------------------------ 4) bake point lights into emissive ground pools
// Every PointLight costs a loop iteration in every lit pixel on screen. Lanterns, windows and the tree star
// keep their glowing emissive bulbs (+ bloom). The warm splash they used to throw on the snow becomes a soft
// additive "light pool" decal: one instanced draw call for the whole room.
const poolTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
export function bakeLights(ctx, { keep = () => false, groundAt = () => 0 } = {}) {
  ctx.group.updateMatrixWorld(true);
  const lights = [];
  ctx.group.traverse(o => { if (o.isPointLight || o.isSpotLight) lights.push(o); });
  const pools = [];
  for (const l of lights) {
    if (keep(l)) continue;
    l.visible = false; l.userData.baked = true;
    const p = l.getWorldPosition(new THREE.Vector3());
    const r = Math.min(7, (l.distance || 10) * 0.42);
    const y = groundAt(p.x, p.z, p.y);
    if (p.y - y > (l.distance || 10) * 0.8) continue; // too high above anything to splash on it
    pools.push({ x: p.x, y: y + 0.05, z: p.z, r: r * (1 - Math.min(0.5, (p.y - y) / 12)), color: l.color.clone(), k: Math.min(1, l.intensity / 12) });
  }
  if (!pools.length) return { baked: lights.length, pools: 0 };
  const mat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false, fog: true });
  const geo = new THREE.PlaneGeometry(2, 2); geo.rotateX(-Math.PI / 2);
  const im = new THREE.InstancedMesh(geo, mat, pools.length);
  const d = new THREE.Object3D(), c = new THREE.Color();
  pools.forEach((p, i) => { d.position.set(p.x, p.y, p.z); d.scale.set(p.r, 1, p.r); d.updateMatrix(); im.setMatrixAt(i, d.matrix); c.copy(p.color).multiplyScalar(0.55 + p.k * 0.6); im.setColorAt(i, c); });
  im.userData.noBatch = true; im.renderOrder = 1; im.computeBoundingSphere();
  ctx.group.add(im);
  ctx.lightPools = im;
  return { baked: lights.length, pools: pools.length };
}

// ------------------------------------------------------------------ 5) contact shadows for everything that moves
// Moving characters no longer go into the (now cached) sun shadow map. Each gets a soft blob decal instead.
export class ContactShadows {
  constructor(max = 96) {
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({ color: 0x0a1030, alphaMap: softDot(), transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.userData.noBatch = true;
    this.max = max; this.n = 0; this.d = new THREE.Object3D();
  }
  begin() { this.n = 0; }
  // (x, groundY, z), footprint radius, height above the ground (fades + shrinks while airborne)
  add(x, gy, z, r, h = 0) {
    if (this.n >= this.max || !isFinite(gy)) return;
    const k = THREE.MathUtils.clamp(1 - h * 0.12, 0.35, 1), d = this.d;
    d.position.set(x, gy + 0.04, z); d.scale.set(r * 2 * k, 1, r * 2 * k * 0.92); d.updateMatrix();
    this.mesh.setMatrixAt(this.n++, d.matrix);
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}

// ------------------------------------------------------------------ distance LOD for small-prop batches
export function lodBatches(cam, maxD) {
  const cx = cam.position.x, cz = cam.position.z, m2 = maxD * maxD;
  for (const b of batches) {
    if (b.dead || !b.small) continue;
    const dx = b.center.x - cx, dz = b.center.z - cz, r = b.radius;
    b.mesh.visible = dx * dx + dz * dz < m2 + 2 * maxD * r + r * r;
  }
}
// quality change that alters how batches are split (small-prop LOD): undo every batch so it can be rebuilt
export function dissolveAll() { for (const b of batches.slice()) if (!b.dead) dissolve(b, 'quality', true); if (G.perf) G.perf.rebatch = false; }
export function stats() {
  const live = batches.filter(b => !b.dead);
  return { batches: live.length, watched: watch.length, dissolved: G.perf ? G.perf.dissolved : 0 };
}

// ------------------------------------------------------------------ 6) crowd skin: every penguin + pet in ~20 draw calls
// A penguin is ~51 meshes hung off ~11 animated joints, so it can't be merged statically. Instead each mesh
// becomes a *bone* of one shared SkinnedMesh per material type: the vertices stay in the mesh's own local space
// and the bone matrix is simply that mesh's live matrixWorld. All existing animation code keeps moving the real
// Object3Ds; the GPU does the rest. Colours that differ only by .color are folded into vertex colours.
const skinMatCache = new Map();
function skinSig(m) {
  let s = m.type + '|';
  const pbr = m.isMeshStandardMaterial; // roughness / metalness / emissive become per-vertex values, as in the world batches
  // alphaTest (fur shells use a different cut-off per shell) becomes a per-vertex value
  for (const k of MAT_KEYS) { if (pbr && PBR_FOLD.has(k)) continue; const v = m[k]; s += (k === 'alphaTest' ? (v > 0 ? 'v' : 0) : v && v.isVector2 ? v.x + ',' + v.y : v) + '|'; }
  // .color goes into vertex colours; the faint sheen tint is shared per group (the shades are near-identical)
  for (const k of COL_KEYS) if (k !== 'color' && k !== 'sheenColor' && !(pbr && PBR_FOLD.has(k))) s += (m[k] ? m[k].getHexString() : '-') + '|';
  // atlas views (same image, different offset) share a group: their UV transform is baked per vertex
  for (const k of MAP_KEYS) { const t = m[k]; s += (!t ? '-' : t.userData.atlasBase ? 'A' + t.userData.atlasBase.uuid : t.uuid) + '|'; }
  return s;
}
function atlasView(m) {
  for (const k of MAP_KEYS) if (m[k] && m[k].userData.atlasBase) return m[k];
  return null;
}
function skinMaterial(m, sig) {
  let c = skinMatCache.get(sig);
  if (!c) {
    c = cloneMat(m); c.vertexColors = true; if (c.color) c.color.set(0xffffff); c.userData.noBatch = true;
    for (const k of MAP_KEYS) if (c[k] && c[k].userData.atlasBase) c[k] = c[k].userData.atlasBase;
    if (c.alphaTest > 0) {
      const prev = Object.prototype.hasOwnProperty.call(c, 'onBeforeCompile') ? c.onBeforeCompile : null;
      const prevKey = prev && c.customProgramCacheKey ? c.customProgramCacheKey() : '';
      c.onBeforeCompile = (sh, r) => {
        if (prev) prev(sh, r);
        sh.vertexShader = 'attribute float aTest;\nvarying float vTest;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTest = aTest;');
        sh.fragmentShader = 'varying float vTest;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>', 'if ( diffuseColor.a < vTest ) discard;');
      };
      c.customProgramCacheKey = () => prevKey + '-crowd-vtest';
    }
    if (m.isMeshStandardMaterial) pbrFold(c);
    skinMatCache.set(sig, c);
  }
  return c;
}
const _uvm = new THREE.Matrix3();
const geoCache = new WeakMap(); // geometry -> { pos, nor, uv, idx, n }
function geoArrays(g) {
  let a = geoCache.get(g);
  if (a && a.ver === g.attributes.position.version) return a;
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = P.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i);
    if (N) { nor[i * 3] = N.getX(i); nor[i * 3 + 1] = N.getY(i); nor[i * 3 + 2] = N.getZ(i); }
    if (U) { uv[i * 2] = U.getX(i); uv[i * 2 + 1] = U.getY(i); }
  }
  const I = g.index, ni = I ? I.count : n, idx = new Uint32Array(ni);
  for (let k = 0; k < ni; k++) idx[k] = I ? I.getX(k) : k;
  a = { pos, nor, uv, idx, n, ver: P.version, vcol: g.attributes.color || null };
  geoCache.set(g, a);
  return a;
}
const _col = new THREE.Color(), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
export class CrowdSkin {
  constructor(scene) { this.scene = scene; this.meshes = []; this.bones = []; this.recs = []; this.hash = -1; this.dirty = true; this.builds = 0; }
  // rigs: Object3D roots currently in the scene (penguins + pets)
  sync(rigs) {
    let h = rigs.length;
    for (const r of rigs) h = (h * 31 + r.id) | 0;
    if (h !== this.hash) this.dirty = true;
    if (!this.dirty) for (const r of this.recs) if (r.o.material !== r.mat) { this.dirty = true; break; }
    if (this.dirty) { this.build(rigs); this.hash = h; this.dirty = false; }
  }
  clear() {
    this.meshes.forEach(m => { this.scene.remove(m); m.geometry.dispose(); if (m.skeleton) m.skeleton.dispose(); });
    this.recs.forEach(r => restoreOriginal(r.o));
    this.meshes = []; this.recs = []; this.bones = [];
  }
  build(rigs) {
    this.clear();
    const groups = new Map();
    for (const root of rigs) root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.batch || o.userData.skinSkip) return;
      const m = o.material;
      if (!plainMaterial(m) || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender || o.geometry.morphAttributes.position) return;
      // rigs don't cast shadows any more, so every part can receive them: no need to split on receiveShadow
      const sig = skinSig(m) + '|' + o.renderOrder;
      let g = groups.get(sig); if (!g) groups.set(sig, g = { sig, m, list: [] });
      g.list.push(o);
    });
    for (const g of groups.values()) {
      let nv = 0, ni = 0;
      for (const o of g.list) { const a = geoArrays(o.geometry); nv += a.n; ni += a.idx.length; }
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
      const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), idx = new Uint32Array(ni);
      const at = g.m.alphaTest > 0 ? new Float32Array(nv) : null;
      const pbr = g.m.isMeshStandardMaterial, rm = pbr ? new Float32Array(nv * 2) : null, em = pbr ? new Float32Array(nv * 3) : null;
      const bones = [];
      let vo = 0, io = 0;
      g.list.forEach((o, b) => {
        const a = geoArrays(o.geometry);
        pos.set(a.pos, vo * 3); nor.set(a.nor, vo * 3); uv.set(a.uv, vo * 2);
        const av = atlasView(o.material);
        if (av) {
          av.updateMatrix(); const e = _uvm.copy(av.matrix).elements;
          for (let i = vo * 2, end = (vo + a.n) * 2; i < end; i += 2) {
            const u = uv[i], v = uv[i + 1];
            uv[i] = e[0] * u + e[3] * v + e[6]; uv[i + 1] = e[1] * u + e[4] * v + e[7];
          }
        }
        _col.copy(o.material.color || _col.set(0xffffff));
        for (let i = 0; i < a.n; i++) {
          const v = vo + i;
          let r = _col.r, gg = _col.g, bb = _col.b;
          if (a.vcol && o.material.vertexColors) { r *= a.vcol.getX(i); gg *= a.vcol.getY(i); bb *= a.vcol.getZ(i); }
          col[v * 3] = r; col[v * 3 + 1] = gg; col[v * 3 + 2] = bb;
          si[v * 4] = b; sw[v * 4] = 1;
        }
        if (at) at.fill(o.material.alphaTest, vo, vo + a.n);
        if (pbr) {
          const m = o.material, ei = m.emissiveIntensity;
          for (let i = vo; i < vo + a.n; i++) { rm[i * 2] = m.roughness; rm[i * 2 + 1] = m.metalness; em[i * 3] = m.emissive.r * ei; em[i * 3 + 1] = m.emissive.g * ei; em[i * 3 + 2] = m.emissive.b * ei; }
        }
        // negative-scale parts would render inside-out once the winding is no longer flipped per object
        const flip = o.matrixWorld.determinant() < 0;
        for (let k = 0; k < a.idx.length; k += 3) { idx[io++] = vo + a.idx[k]; idx[io++] = vo + a.idx[flip ? k + 2 : k + 1]; idx[io++] = vo + a.idx[flip ? k + 1 : k + 2]; }
        vo += a.n;
        bones.push(o);
        hideOriginal(o); this.recs.push({ o, mat: o.material });
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      if (at) geo.setAttribute('aTest', new THREE.BufferAttribute(at, 1));
      if (pbr) { geo.setAttribute('aRM', new THREE.BufferAttribute(rm, 2)); geo.setAttribute('aEm', new THREE.BufferAttribute(em, 3)); }
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      const mesh = new THREE.SkinnedMesh(geo, skinMaterial(g.m, g.sig));
      const skel = new THREE.Skeleton(bones.map(() => new THREE.Bone()), bones.map(() => new THREE.Matrix4()));
      const scene = this.scene;
      // bone i = live world matrix of part i (or zero when the part is hidden / detached from the scene)
      skel.update = function () {
        const out = this.boneMatrices;
        for (let i = 0; i < bones.length; i++) {
          const o = bones[i];
          let alive = true, p = o;
          for (; p; p = p.parent) { if (!p.visible) { alive = false; break; } if (!p.parent) break; }
          if (alive && p !== scene) alive = false;
          (alive ? o.matrixWorld : _zero).toArray(out, i * 16);
        }
        if (this.boneTexture) this.boneTexture.needsUpdate = true;
      };
      skel.computeBoneTexture();
      mesh.bind(skel, new THREE.Matrix4());
      mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.renderOrder = g.list[0].renderOrder;
      mesh.raycast = noRaycast; mesh.userData.noBatch = true; mesh.userData.crowd = true;
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
      this.meshes.push(mesh);
    }
    this.builds++;
  }
}
