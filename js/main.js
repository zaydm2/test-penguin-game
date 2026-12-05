// Test Penguin Game — main entry: renderer, lighting & atmosphere, the seamless valley + café,
// player/NPC updates, camera, minigames and the frame loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { G } from './state.js';
import { createPenguin, animatePenguin, createPuff, COLORS } from './penguin.js';
import { createSky, buildEnvironment, ATMOS, SKY_PRESETS } from './sky.js';
import { createSnowfall, Bursts } from './particles.js';
import { ZONES, buildLodge, oceanMat } from './rooms.js';
import { WORLD_DEF, terrainHeight, zoneAt, killY, OFF } from './world.js';
import { twinkleBulbs, giftBox, BULBS } from './props.js';
import { softDot } from './textures.js';
import { sparkleUniforms } from './materials.js';
import { windUniform, bevelPass } from './assets-blender.js';
import { STEP, supportAt, placeOnSupport, groundAt, inPlat } from './physics.js';
import { HIDDEN, observeStatic, commitStatic, commitStep, chunkInstanced, bakeLights, ContactShadows, CrowdSkin, watchdog, lodBatches, showShadowProxies, dissolveAll, stats as perfStats } from './perf.js';
import { Decals, updatePlayerMotion, moveEntity, updateVertical, applyTraversalPose, updatePet, kick, clearBalls } from './player.js';
import { Audio } from './audio.js';
import { initUI } from './ui.js';

// ------------------------------------------------------------------ save data
const SAVE_KEY = 'test-penguin-game-save';
const save = Object.assign({
  name: '', colorIdx: 0, hat: 'santa', scarf: 'red', puff: 'blue',
  coins: 0, gifts: [], quality: 'high', music: true, sfx: true, musicVol: 0.6, sfxVol: 0.8,
  parkourBest: 0, blitzBest: 0, atmos: 'afternoon',
  perks: {}, owned: [], catches: {}, quests: {}, medals: {}, puffAcc: 'none', trail: false, photos: 0
}, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
if (save.quality === 'low' || save.quality === 'high' || save.quality === 'med') { /* ok */ } else save.quality = 'high';
const persist = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));
const ROOMS = { world: WORLD_DEF, lodge: ZONES.lodge };
const TOTAL_GIFTS = ['town', 'forts', 'iceberg', 'peaks', 'lodge'].reduce((s, k) => s + ZONES[k].gifts.length, 0);
G.save = save; G.persist = persist;

// ------------------------------------------------------------------ renderer
const app = document.getElementById('app');
const labels = document.getElementById('labels');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// the sun's shadow map is cached: it's only re-rendered when the light moves (time of day, a new
// shadow-grid cell, a room change) — moving characters use contact shadows instead
renderer.shadowMap.autoUpdate = false;
G.shadowDirty = true;
G.perf = { dissolved: 0 };
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
app.appendChild(renderer.domElement);
renderer.domElement.tabIndex = 0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 1200);
Object.assign(G, { scene, camera, renderer, labels });

const sky = createSky(new THREE.Vector3(0.5, 0.6, -0.35));
scene.add(sky.mesh);

// three-point rig: hemisphere fill + warm key (casts shadows) + cool rim from behind
const hemi = new THREE.HemisphereLight(0xd4e3ff, 0xeae6f2, 1.0);
const sun = new THREE.DirectionalLight(0xffe0b2, 2.6);
sun.castShadow = true;
// a 64 m square that follows the player in 8 m steps (so it never needs re-rendering while you walk inside a cell)
const SHADOW_HALF = 32, SHADOW_SNAP = 8;
sun.shadow.camera.left = sun.shadow.camera.bottom = -SHADOW_HALF;
sun.shadow.camera.right = sun.shadow.camera.top = SHADOW_HALF;
sun.shadow.camera.near = 20; sun.shadow.camera.far = 130;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
sun.shadow.radius = 4;
const rim = new THREE.DirectionalLight(0xaecbff, 0.55);
scene.add(hemi, sun, sun.target, rim, rim.target);

const snowfall = createSnowfall();
scene.add(snowfall);
const bursts = new Bursts(700);
scene.add(bursts.mesh);
G.bursts = bursts;
G.decals = {
  slide: new Decals(900, { opacity: 0.45, life: 60 }),
  roll: new Decals(600, { opacity: 0.5, life: 90 }),
  prints: new Decals(700, { opacity: 0.38, life: 30 })
};
Object.values(G.decals).forEach(d => scene.add(d.mesh));

// post-processing: HDR target with MSAA -> thresholded bloom -> ACES tone mapping
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 0.92);
// NaN/Inf guard lives inside bloom's bright-pass now (one fewer full-screen pass): a single bad pixel
// would otherwise smear into a black block through the bloom mip chain
bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace(
  'vec4 texel = texture2D( tDiffuse, vUv );',
  'vec4 texel = texture2D( tDiffuse, vUv ); if ( any( isnan( texel ) ) || any( isinf( texel ) ) ) texel = vec4( 0.0 ); texel.rgb = min( texel.rgb, vec3( 64.0 ) );');
bloom.materialHighPassFilter.needsUpdate = true;
// bloom runs at half the screen resolution (its blur chain starts at a quarter): ~75% cheaper, softer glow
const bloomSetSize = bloom.setSize.bind(bloom);
bloom.setSize = (w, h) => bloomSetSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
composer.addPass(bloom);
composer.addPass(new OutputPass());
G.composer = composer; G.bloom = bloom; // (debug / profiling handles)

// Graphics presets (Field Guide → Settings). particles scales snowfall + burst density; lod is how far
// small-prop batches are drawn; msaa is the HDR target's sample count.
const QUALITY = {
  low: { pr: 1, bloom: false, shadow: 0, particles: 0.3, lod: 60, msaa: 0, composer: false },
  med: { pr: 1.25, bloom: true, shadow: 1024, particles: 0.6, lod: 95, msaa: 2, composer: true },
  high: { pr: 1.5, bloom: true, shadow: 2048, particles: 1, lod: 170, msaa: 4, composer: true }
};
const SNOW_MAX = 2200;
let shadowsOn = null;
function applyQuality() {
  const q = QUALITY[save.quality] || QUALITY.high;
  const pr = Math.min(devicePixelRatio, q.pr);
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
  bloom.enabled = q.bloom;
  [composer.renderTarget1, composer.renderTarget2].forEach(t => { if (t.samples !== q.msaa) { t.samples = q.msaa; t.dispose(); } });
  const wantShadows = q.shadow > 0;
  if (wantShadows !== shadowsOn) {
    shadowsOn = wantShadows;
    renderer.shadowMap.enabled = wantShadows; // (Low: contact shadows only)
    scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }
  if (wantShadows && sun.shadow.mapSize.x !== q.shadow) {
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  G.shadowDirty = true;
  G.particleScale = q.particles;
  // Low / Medium give small props their own distance-culled batches (High merges everything): rebuild on a change
  const split = q.lod < 120, wasSplit = (G.lodDistance || 170) < 120;
  G.lodDistance = q.lod;
  if (split !== wasSplit && G.modsReady) {
    dissolveAll();
    for (const k in built) built[k].batchState = null;
    scheduleBatch(current, 0.3);
  }
  snowfall.geometry.setDrawRange(0, Math.round(SNOW_MAX * q.particles));
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ------------------------------------------------------------------ atmosphere cycle
const envs = {};
['afternoon', 'sunset', 'night'].forEach(k => { envs[k] = buildEnvironment(renderer, ATMOS[k].sky); });
const envInterior = buildEnvironment(renderer, 'dusk');
const atm = { name: save.atmos in ATMOS ? save.atmos : 'afternoon', from: null, k: 1, sunDir: new THREE.Vector3() };
Object.defineProperty(G, 'atmos', { get: () => atm.name });
const lerpC = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
function atmosState(name) {
  const A = ATMOS[name], P = SKY_PRESETS[A.sky];
  return { A, P, sun: new THREE.Vector3(...A.sun).normalize() };
}
function setAtmosphere(name, instant = false) {
  atm.from = instant ? null : snapshotAtmos();
  atm.dirty = true; G.shadowDirty = true;
  atm.name = name; atm.k = instant ? 1 : 0;
  save.atmos = name; persist();
  if (G.onAtmos) G.onAtmos(name, instant); // villagers follow the sundial
  scene.environment = envs[name];
  sky.moon.visible = name === 'night';
  if (G.ui.setAtmos) G.ui.setAtmos(ATMOS[name]);
  if (!instant && G.started) toast(`${ATMOS[name].icon} ${ATMOS[name].label}`);
}
function snapshotAtmos() {
  const u = sky.uniforms;
  return { top: u.top.value.clone(), mid: u.mid.value.clone(), horizon: u.horizon.value.clone(), glow: u.glow.value.clone(), stars: u.stars.value, aurora: u.aurora.value,
    sun: atm.sunDir.clone(), hemiC: hemi.color.clone(), hemiG: hemi.groundColor.clone(), hemiI: hemi.intensity, keyC: sun.color.clone(), keyI: sun.intensity,
    rimC: rim.color.clone(), rimI: rim.intensity, fogC: scene.fog ? scene.fog.color.clone() : new THREE.Color(), fogN: scene.fog ? scene.fog.near : 80, fogF: scene.fog ? scene.fog.far : 360, exp: renderer.toneMappingExposure };
}
function updateAtmosphere(dt) {
  if (G.current && G.current.def.interior) return;
  if (!atm.from && !atm.dirty) return; // settled: nothing to blend this frame
  atm.dirty = false;
  if (atm.from) G.shadowDirty = true; // the sun is sweeping across the sky
  atm.k = Math.min(1, atm.k + dt / 2.2);
  const { A, P, sun: sd } = atmosState(atm.name);
  const f = atm.from, k = f ? THREE.MathUtils.smootherstep(atm.k, 0, 1) : 1;
  const L = (a, b) => f ? lerpC(a, b, k) : new THREE.Color(b);
  const N = (a, b) => f ? THREE.MathUtils.lerp(a, b, k) : b;
  const u = sky.uniforms;
  u.top.value.copy(L(f && f.top, P.top)); u.mid.value.copy(L(f && f.mid, P.mid)); u.horizon.value.copy(L(f && f.horizon, P.horizon)); u.glow.value.copy(L(f && f.glow, P.glow));
  u.stars.value = N(f && f.stars, P.stars); u.aurora.value = N(f && f.aurora, P.aurora);
  atm.sunDir.copy(f ? f.sun.clone().lerp(sd, k).normalize() : sd);
  u.sunDir.value.copy(atm.sunDir);
  sparkleUniforms.sparkleDir.value.copy(atm.sunDir);
  hemi.color.copy(L(f && f.hemiC, A.hemi[0])); hemi.groundColor.copy(L(f && f.hemiG, A.hemi[1])); hemi.intensity = N(f && f.hemiI, A.hemi[2]);
  sun.color.copy(L(f && f.keyC, A.key[0])); sun.intensity = N(f && f.keyI, A.key[1]);
  rim.color.copy(L(f && f.rimC, A.rim[0])); rim.intensity = N(f && f.rimI, A.rim[1]);
  if (!scene.fog) scene.fog = new THREE.Fog(A.fog[0], A.fog[1], A.fog[2]);
  scene.fog.color.copy(L(f && f.fogC, A.fog[0])); scene.fog.near = N(f && f.fogN, A.fog[1]); scene.fog.far = N(f && f.fogF, A.fog[2]);
  renderer.toneMappingExposure = N(f && f.exp, A.exposure);
  scene.environmentIntensity = A.env;
  if (oceanMat) { const o = A.ocean; oceanMat.uniforms.deep.value.copy(L(oceanMat.uniforms.deep.value, o.deep)); oceanMat.uniforms.sky.value.copy(L(oceanMat.uniforms.sky.value, o.sky)); oceanMat.uniforms.horizon.value.copy(L(oceanMat.uniforms.horizon.value, o.horizon)); oceanMat.uniforms.aurora.value = o.aurora; oceanMat.uniforms.moonDir.value.copy(atm.sunDir); }
  const tint = atm.name === 'night' ? 0x34407a : atm.name === 'sunset' ? 0x9a88c0 : 0x8fa8d6;
  Object.values(G.decals).forEach(d => d.uniforms.color.value.set(tint));
  G.lampBoost = A.lamps;
  if (current && current.lightPools) current.lightPools.material.opacity = THREE.MathUtils.clamp(0.08 + (A.lamps - 0.6) * 0.45, 0.08, 0.5);
  if (G.lighthouseBeam) G.lighthouseBeam.uniforms.strength.value = Math.max(0.15, A.lamps - 0.5);
  if (atm.k >= 1) atm.from = null;
}

// ------------------------------------------------------------------ entities
const ui = G.ui;
function makeEntity(def, isPlayer = false) {
  const e = {
    name: def.name, isPlayer, colorIdx: def.colorIdx, hat: def.hat, scarf: def.scarf, puff: def.puff,
    x: def.x, z: def.z, vx: 0, vz: 0, rotY: Math.random() * 6, target: null,
    isMoving: false, walkPhase: 0, action: null, actionTimer: 0, seed: Math.random() * 10,
    chat: '', chatT: 0, emote: '', emoteT: 0, stepT: 0, mode: 'walk',
    home: { x: def.x, z: def.z }, lines: def.lines || [], thrower: !!def.thrower, stay: !!def.stay, def,
    aiT: 1 + Math.random() * 3, throwT: 3 + Math.random() * 4,
    y: 0, vy: 0, onGround: true, supportY: 0, lastGroundY: 0, plat: null, coyote: 0, petY: 0, surface: 'snow',
    spring: { s: 0, v: 0 }
  };
  e.P = createPenguin(e);
  if (def.scale) e.P.root.scale.setScalar(def.scale);
  e.P.root.userData.noBatch = true;
  e.puffMesh = createPuff(e.puff);
  e.puffMesh.userData.noBatch = true;
  e.puffPos = new THREE.Vector3(e.x - 1, 0, e.z + 1);
  e.puffHop = 0;
  e.tag = document.createElement('div');
  e.tag.className = 'name-tag' + (isPlayer ? ' me' : '');
  e.tag.textContent = e.name;
  return e;
}
function refreshPuff(e) {
  const parent = e.puffMesh.parent;
  if (parent) parent.remove(e.puffMesh);
  e.puffMesh = createPuff(e.puff);
  e.puffMesh.userData.noBatch = true; e.rigReady = false;
  if (G.applyPuffAcc) G.applyPuffAcc(e);
  if (current) current.group.add(e.puffMesh);
}

const player = makeEntity({ name: save.name || 'Penguin', colorIdx: save.colorIdx, hat: save.hat, scarf: save.scarf, puff: save.puff, x: 0, z: 7 }, true);
let npcs = [];
G.player = player;

function say(e, text) {
  e.chat = text; e.chatT = 4 + text.length * 0.06; e.emoteT = 0; e.typed = 0;
  if (e.isPlayer) Audio.sfx('chat');
}
function emote(e, em) { e.emote = em; e.emoteT = 3; e.chatT = 0; }
function act(e, a, dur = 0) {
  e.action = e.action === a && a !== 'wave' && a !== 'cheer' ? null : a;
  e.actionTimer = dur || (a === 'wave' ? 2 : a === 'cheer' ? 2.2 : 999);
  if (a === 'sit' || a === 'dance') e.target = null;
  if (e === player && G.onPlayerAct) G.onPlayerAct(e.action); // villagers mirror your emotes
}
Object.assign(G, { say, emote, act, toast: (...a) => toast(...a), addCoins: n => addCoins(n) });

// ------------------------------------------------------------------ rooms (the valley + the café interior)
const built = {};
let current = null, currentId = null;
const giftObjs = [];
function buildRoom(id) {
  if (built[id]) return built[id];
  const def = ROOMS[id];
  const ctx = { id, def, group: new THREE.Group(), colliders: [], updaters: [], exits: [], platforms: [], targets: [], interactables: [] };
  if (id === 'world') def.build(ctx);
  else { buildLodge(ctx); bevelPass(ctx.group); }
  ctx.timed = [];
  ctx.group.traverse(o => { if (o.isPoints && o.material.uniforms && o.material.uniforms.time) ctx.timed.push(o.material); });
  ctx.gifts = id === 'world' ? ctx.giftList : ZONES.lodge.gifts.map(([x, z], i) => ({ id: `lodge-${i}`, x, z, y: 0 }));
  ctx.npcDefs = id === 'world' ? ctx.npcDefs : ZONES.lodge.npcs.map(d => ({ ...d, zone: 'lodge' }));
  // NPCs live in their room permanently (so the valley stays populated)
  ctx.npcs = ctx.npcDefs.map(d => makeEntity(d));
  built[id] = ctx;
  if (G.onRoomBuilt) G.onRoomBuilt(ctx);
  // lantern/window/tree point lights -> emissive bulbs + baked ground light pools (the café keeps its hearth fire)
  ctx.lightBake = bakeLights(ctx, { keep: l => l.castShadow, groundAt: (x, z, y) => roomGround(ctx, x, z, y) });
  return ctx;
}
function roomGround(ctx, x, z, fromY) {
  let y = ctx.def.terrain ? terrainHeight(x, z) : 0;
  for (const p of ctx.platforms || []) if (!p.ramp && inPlat(p, x, z, 0) && p.top <= fromY && p.top > y) y = p.top;
  return y;
}
// static batching: watch the room for a moment, then merge everything that held still
function scheduleBatch(ctx, delay = 1.2) {
  if (ctx.batchState) return;
  ctx.batchState = { obs: observeStatic(ctx.group), t: delay };
}
// stand-ins with the batches' real geometry + material, so their programs compile (in parallel, where the driver
// supports it) before the batches go live
function compileBatches(meshes) {
  if (!renderer.compileAsync) return null;
  const g = new THREE.Group();
  for (const m of meshes) { const t = new THREE.Mesh(m.geometry, m.material); t.receiveShadow = m.receiveShadow; t.frustumCulled = false; g.add(t); }
  // programs depend on the output target (the composer's linear HDR buffer: no tone mapping / sRGB encode there),
  // and compileAsync builds them synchronously for whatever target is bound right now
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(QUALITY[save.quality].composer ? composer.readBuffer : null);
  const p = renderer.compileAsync(g, camera, scene);
  renderer.setRenderTarget(prev);
  return p;
}
// draw a batch once into a 1x1 target with a trivial material: three uploads every attribute of the geometry
// on first use, so this moves the buffer upload off the swap frame (programs are handled by compileBatches)
const warmRT = new THREE.WebGLRenderTarget(1, 1), warmScene = new THREE.Scene();
const warmMat = new THREE.MeshBasicMaterial(), warmObj = new THREE.Mesh(new THREE.BufferGeometry(), warmMat);
warmObj.frustumCulled = false; warmScene.add(warmObj);
function warmMesh(m) {
  warmObj.geometry = m.geometry;
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(warmRT); renderer.render(warmScene, camera); renderer.setRenderTarget(prev);
}
function tickBatch(ctx, dt) {
  // a batch split because its colours started animating: observe + merge the freed meshes again
  if (G.perf.rebatch && ctx.batchState && ctx.batchState.done) {
    G.perf.rebatch = false;
    const prev = ctx.batchState.result;
    ctx.batchState = null; scheduleBatch(ctx, 0.6);
    ctx.batchState.prev = prev;
  }
  const b = ctx.batchState;
  if (!b || b.done) return;
  b.t -= dt;
  if (b.t > 0) return;
  // the merge runs a few ms per frame (no hitch on entering a room); `ms` is the total work, `frames` the spread
  const t0 = performance.now();
  if (!b.job) { b.job = commitStatic(b.obs); b.job.compile = compileBatches; b.job.warm = warmMesh; b.obs = null; b.ms = 0; b.frames = 0; }
  const res = commitStep(b.job, G.batchBudgetMs || 4);
  b.ms += performance.now() - t0; b.frames++;
  if (!res) return;
  const t1 = performance.now();
  b.result = res;
  b.result.chunks = chunkInstanced(ctx.group) + (b.prev ? b.prev.chunks : 0);
  b.ms += performance.now() - t1;
  b.result.swapMs = Math.round(t1 - t0); b.result.chunkMs = Math.round(performance.now() - t1);
  b.result.ms = Math.round(b.ms); b.result.frames = b.frames;
  b.result.passes = (b.prev ? b.prev.passes || 1 : 0) + 1;
  b.job = null; b.done = true;
}

const giftGlowMat = new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1.4, 1.05, 0.4), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
function spawnGifts(ctx) {
  giftObjs.forEach(g => g.mesh.parent && g.mesh.parent.remove(g.mesh));
  giftObjs.length = 0;
  ctx.gifts.forEach((gd, i) => {
    if (save.gifts.includes(gd.id)) return;
    const y = gd.y !== null && gd.y !== undefined ? gd.y : supportAt(gd.x, gd.z, 100).y;
    const m = new THREE.Group();
    m.userData.noBatch = true;
    m.add(giftBox(0.6, '#ffcf3a', '#c8102e'));
    m.traverse(o => { o.castShadow = false; });
    const glow = new THREE.Sprite(giftGlowMat); glow.scale.setScalar(1.6); glow.position.y = 0.3; m.add(glow);
    m.position.set(gd.x, y + 0.3, gd.z);
    ctx.group.add(m);
    giftObjs.push({ id: gd.id, mesh: m, x: gd.x, y, z: gd.z, ph: i * 2 });
  });
}
G.nearestGift = (x, z, r) => { let best = null, bd = r; giftObjs.forEach(g => { const d = Math.hypot(g.x - x, g.z - z); if (d < bd) { bd = d; best = g; } }); return best; };

function applyRoomLook(def) {
  const outdoor = !def.interior;
  sky.mesh.visible = outdoor;
  snowfall.visible = outdoor;
  Object.values(G.decals).forEach(d => { d.mesh.visible = outdoor; });
  if (outdoor) {
    scene.background = null;
    scene.environment = envs[atm.name];
    atm.from = null; atm.k = 1; atm.dirty = true;
    updateAtmosphere(0);
  } else {
    scene.fog = null;
    scene.background = new THREE.Color(0x140c08);
    hemi.color.set(0xffd2a0); hemi.groundColor.set(0x3a2418); hemi.intensity = 0.55;
    sun.color.set(0xffe2c0); sun.intensity = 0.35; rim.intensity = 0.15; rim.color.set(0xffc890);
    atm.sunDir.set(0.3, 0.9, 0.4).normalize();
    scene.environment = envInterior; scene.environmentIntensity = 0.35;
    renderer.toneMappingExposure = 1.1;
  }
  rim.visible = outdoor; // indoors: hemisphere + sun + the hearth fire = 3 lights
  G.shadowDirty = true;
}

function enterRoom(id, spawn) {
  if (current) {
    scene.remove(current.group);
    [player, ...npcs].forEach(e => { e.tag.remove(); clearBubble(e); });
    current.group.remove(player.P.root, player.puffMesh);
  }
  const ctx = buildRoom(id);
  current = ctx; currentId = id; G.current = ctx; G.currentId = id;
  scene.add(ctx.group);
  applyRoomLook(ctx.def);
  snowballs.forEach(s => s.mesh.parent && s.mesh.parent.remove(s.mesh));
  snowballs.length = 0;

  const sp = spawn || ctx.def.spawn;
  player.x = sp[0]; player.z = sp[1]; player.vx = player.vz = 0; player.target = null; player.action = null; player.mode = 'walk'; player.ball = null;
  placeOnSupport(player);
  player.rotY = ctx.def.interior ? Math.PI : Math.atan2(-player.x, -player.z - 2);
  ctx.group.add(player.P.root, player.puffMesh);
  player.puffPos.set(player.x - 1, 0, player.z + 1);
  player.petY = player.y;
  resetMinigames();
  labels.appendChild(player.tag);
  lastSafe.set(player.x, player.y, player.z);

  npcs = ctx.npcs;
  npcs.forEach(n => {
    if (!n.placed) { placeOnSupport(n); n.petY = n.y; n.puffPos.set(n.x - 1, n.y, n.z + 1); n.placed = true; }
    ctx.group.add(n.P.root, n.puffMesh); labels.appendChild(n.tag);
  });
  G.npcs = npcs;
  spawnGifts(ctx);
  if (G.modsReady) scheduleBatch(ctx);
  G.shadowDirty = true; lastShadowCell = '';
  camYaw = ctx.def.interior ? 0 : Math.atan2(player.x - 0, player.z + 3);
  camFollowY = player.y;
  camDist = ctx.def.interior ? 12 : 13;
  snapCamera = true;
  G.zone = ctx.def.interior ? 'lodge' : zoneAt(player.x, player.z);
  ui.setRoom && ui.setRoom(G.zone);
  if (Audio.setZone) Audio.setZone(G.zone);
  if (G.onEnterRoom) G.onEnterRoom(ctx);
  renderer.compile(scene, camera);
}

let travelling = false;
function travel(id, spawn) {
  if (travelling) return;
  travelling = true;
  Audio.sfx('door');
  const fade = document.getElementById('fade');
  fade.classList.add('on');
  setTimeout(() => {
    enterRoom(id, spawn);
    setTimeout(() => { fade.classList.remove('on'); travelling = false; }, 120);
  }, 380);
}

// ------------------------------------------------------------------ snowballs
const snowballs = [];
const sbGeo = new THREE.IcosahedronGeometry(0.18, 2);
const sbMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.6, sheen: 1 });
function throwSnowball(from, tx, ty, tz) {
  const sx = from.x + Math.sin(from.rotY) * 0.5, sz = from.z + Math.cos(from.rotY) * 0.5;
  const dist = Math.hypot(tx - sx, tz - sz);
  const mesh = new THREE.Mesh(sbGeo, sbMat);
  mesh.castShadow = true;
  current.group.add(mesh);
  snowballs.push({ mesh, owner: from, sx, sy: from.y + 2.0, sz, tx, ty, tz, t: 0, dur: 0.35 + dist * 0.045, arc: 1 + dist * 0.12 });
  from.rotY = Math.atan2(tx - from.x, tz - from.z);
  act(from, 'throw', 0.45);
  kick(from, -0.08);
  if (from.isPlayer || Math.hypot(from.x - player.x, from.z - player.z) < 20) Audio.sfx('whoosh');
}
G.throwSnowball = (...a) => throwSnowball(...a);
// villagers can move between the valley and the café: add / remove NPC entities at runtime
G.makeEntity = def => makeEntity(def);
G.addNPC = (ctx, e) => {
  if (ctx.npcs.includes(e)) return;
  ctx.npcs.push(e);
  if (ctx === current) {
    placeOnSupport(e, e.y + 2); e.petY = e.y; e.puffPos.set(e.x - 1, e.y, e.z + 1); e.placed = true;
    ctx.group.add(e.P.root, e.puffMesh); labels.appendChild(e.tag);
  } else e.placed = false;
};
G.removeNPC = (ctx, e) => {
  const i = ctx.npcs.indexOf(e); if (i < 0) return;
  ctx.npcs.splice(i, 1);
  e.P.root.parent && e.P.root.parent.remove(e.P.root);
  e.puffMesh.parent && e.puffMesh.parent.remove(e.puffMesh);
  e.tag.remove(); clearBubble(e); e.target = null;
};
function updateSnowballs(dt) {
  for (let i = snowballs.length - 1; i >= 0; i--) {
    const s = snowballs[i];
    s.t += dt / s.dur;
    const k = Math.min(1, s.t);
    s.mesh.position.set(
      THREE.MathUtils.lerp(s.sx, s.tx, k),
      THREE.MathUtils.lerp(s.sy, s.ty, k) + Math.sin(k * Math.PI) * s.arc,
      THREE.MathUtils.lerp(s.sz, s.tz, k));
    const tg = current.targets.find(o => targetLive(o) && s.mesh.position.distanceTo(o.pos) < o.r);
    if (k >= 1 || tg) {
      const p = s.mesh.position;
      const near = Math.hypot(p.x - player.x, p.z - player.z) < 30;
      if (near) { bursts.emit(p, { count: 18, color: 0xffffff, speed: 2.2, up: 2.5, life: 0.8 }); Audio.sfx('splat'); }
      if (tg) onTargetHit(tg, s.owner, p);
      [player, ...npcs].forEach(e => {
        if (e === s.owner) return;
        if (Math.hypot(e.x - p.x, e.z - p.z) < 0.9 && p.y - e.y < 2.6 && p.y - e.y > -0.6) {
          if (G.onSnowballHit && G.onSnowballHit(e, s.owner, p)) return; // villagers react in their own way
          emote(e, ['😵', '😆', '❄️', '😤'][Math.floor(Math.random() * 4)]);
          kick(e, -0.2);
          if (!e.isPlayer && s.owner === player) {
            setTimeout(() => { if (npcs.includes(e)) { say(e, ['Hey! ❄️', 'Oh it\'s ON!', 'Snowball fight!!', 'Haha, got me!'][Math.floor(Math.random() * 4)]); throwSnowball(e, player.x, player.y + 0.8, player.z); } }, 500);
          }
        }
      });
      if (G.onSnowballLand) G.onSnowballLand(p, s.owner);
      current.group.remove(s.mesh);
      snowballs.splice(i, 1);
    }
  }
}
function targetLive(tg) { return tg.kind !== 'pop' || (tg.up > 0.55 && tg.life > 0); }
function onTargetHit(tg, owner, p) {
  tg.wobble = 0.25;
  if (owner !== player) return;
  const sparkle = () => bursts.emit(p, { count: 16, colors: tg.gold ? [0xffd24a, 0xfff0a0, 0xffffff] : [0xffd24a, 0xff4d6d, 0x4dd2ff], speed: 3, up: 4, life: 1.2, glow: true });
  if (bz.state === 'run') {
    const pts = tg.kind === 'pop' ? (tg.gold ? 3 : 1) : 1;
    bz.score += pts;
    if (tg.kind === 'pop') tg.life = 0;
    sparkle(); Audio.sfx('hit');
    floatText(p, '+' + pts, tg.gold);
    if (tg.gold) hitStop(p);
    if (G.onBlitzHit) G.onBlitzHit(pts);
  } else if (tg.kind !== 'pop') {
    addCoins(5); sparkle(); toast('🎯 Bullseye! +5 coins');
  }
}
// 40 ms freeze + camera nudge for juicy moments (gold targets, trophy fish)
function hitStop(p, amt = 0.35) {
  G.hitStop = 0.04;
  const dir = p ? new THREE.Vector3().subVectors(p, camera.position).normalize() : new THREE.Vector3(0, -1, 0);
  camKick.addScaledVector(dir, amt);
}
G.hitStopFx = hitStop;
function floatText(p, text, gold) {
  const d = document.createElement('div');
  d.className = 'float-text' + (gold ? ' gold' : '');
  d.textContent = text;
  const s = toScreen(p.x, p.y, p.z);
  d.style.left = s.x + 'px'; d.style.top = s.y + 'px';
  labels.appendChild(d);
  requestAnimationFrame(() => { d.style.transform = 'translate(-50%, -160%) rotate(-4deg)'; d.style.opacity = '0'; });
  setTimeout(() => d.remove(), 950);
}
G.floatText = floatText;

// ------------------------------------------------------------------ coins / gifts / toasts / pickups
function toast(text, gold = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (gold ? ' gold' : '');
  t.textContent = text;
  document.getElementById('toasts').appendChild(t);
  setTimeout(() => t.remove(), 3400);
}
function addCoins(n) {
  save.coins += n; persist();
  ui.updateStats && ui.updateStats(true);
  Audio.sfx('coin');
}
function collectGift(g, i) {
  save.gifts.push(g.id); persist();
  current.group.remove(g.mesh);
  giftObjs.splice(i, 1);
  const p = g.mesh.position.clone();
  bursts.emit(p, { count: 40, colors: [0xffd24a, 0xff4d6d, 0x4dff9e, 0x4dd2ff, 0xffffff], speed: 4, up: 6, life: 1.6, glow: true });
  Audio.sfx('gift');
  addCoins(25);
  emote(player, '🎁');
  toast(`🎁 Gift found! ${save.gifts.length}/${TOTAL_GIFTS}  (+25 coins)`, true);
  if (G.onGift) G.onGift(g);
  if (save.gifts.length >= TOTAL_GIFTS) {
    setTimeout(() => {
      Audio.sfx('fanfare');
      toast('🎄 You found every gift! Merry Christmas! +500 coins', true);
      addCoins(500);
      act(player, 'cheer');
      celebrate = 4;
    }, 900);
  }
}
let celebrate = 0;
// coins the Snowpuff digs up
const pickups = [];
const coinGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.07, 24);
const coinMat = new THREE.MeshPhysicalMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.2, clearcoat: 1, emissive: 0x4a2c00, emissiveIntensity: 0.4 });
G.spawnCoinPickup = (x, z, value) => {
  const y = supportAt(x, z, 100).y;
  const m = new THREE.Mesh(coinGeo, coinMat); m.rotation.x = Math.PI / 2; m.castShadow = true;
  m.position.set(x, y + 0.5, z); current.group.add(m);
  bursts.emit(m.position, { count: 20, colors: [0xffd24a, 0xffffff], speed: 2.5, up: 3, life: 0.9, glow: true });
  pickups.push({ mesh: m, x, y, z, value, t: 0 });
  emote(player, '✨');
  Audio.sfx('pop');
};

// ------------------------------------------------------------------ input
const keys = G.keys;
let camYaw = 0, camPitch = 0.5, camDist = 13, snapCamera = true;
let aiming = false;
const mouse = new THREE.Vector2(0, 0);
let drag = null, rightDown = false, slideEdge = false;
const raycaster = new THREE.Raycaster();
raycaster.layers.enableAll();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let throwCooldown = 0;
G.jumpBuffer = 0; G.idleT = 0;

function uiFocused() { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); }
addEventListener('keydown', e => {
  if (!G.started) return;
  if (G.mode === 'vista') { endVista(); e.preventDefault(); return; }
  if (e.key === 'Enter' && G.mode === 'play') {
    const input = document.getElementById('chat-input');
    if (input && document.activeElement !== input) { input.focus(); e.preventDefault(); }
    return;
  }
  if (e.key === 'Escape') { ui.closeAll && ui.closeAll(); if (G.mode === 'photo' && G.exitPhoto) G.exitPhoto(); document.activeElement.blur(); return; }
  if (uiFocused()) return;
  keys[e.code] = true; // held state is tracked even when a minigame swallows the key
  if (G.keyHandler && G.keyHandler(e)) return; // fishing / brewing / photo mode capture keys
  if (e.code === 'Space') {
    e.preventDefault();
    if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
    if (!e.repeat) G.jumpBuffer = 0.15;
  }
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) slideEdge = true;
  if (e.code === 'Tab') { e.preventDefault(); ui.toggleGuide && ui.toggleGuide(); }
  if (e.code === 'KeyR' && pk.state !== 'idle') restartParkour();
  if (e.code === 'KeyT') throwAtMouse();
  if (e.code === 'KeyF' && !e.repeat) interact();
  if (e.code === 'KeyP' && !e.repeat && G.enterPhoto) G.enterPhoto();
  if (e.code === 'KeyN' && !e.repeat) cycleAtmosphere();
  if (e.code === 'Digit1') act(player, 'wave');
  if (e.code === 'Digit2') act(player, 'dance');
  if (e.code === 'Digit3') act(player, 'sit');
  if (e.code === 'Digit4') act(player, 'cheer');
  if (e.code === 'KeyM') ui.toggleModal && ui.toggleModal('map-modal');
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; rightDown = false; });
function cycleAtmosphere() { const order = ['afternoon', 'sunset', 'night']; setAtmosphere(order[(order.indexOf(atm.name) + 1) % 3]); Audio.sfx('click'); }

const canvas = renderer.domElement;
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  Audio.init();
  ui.closePopovers && ui.closePopovers();
  if (G.mode === 'vista') { endVista(); return; }
  if (G.pointerHandler && G.pointerHandler(e, 'down')) return;
  if (e.button === 2) { rightDown = true; slideEdge = true; }
  drag = { x: e.clientX, y: e.clientY, yaw: camYaw, pitch: camPitch, moved: false, button: e.button };
  canvas.setPointerCapture(e.pointerId);
  canvas.focus();
});
canvas.addEventListener('pointermove', e => {
  mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 6) { drag.moved = true; canvas.classList.add('dragging'); }
  if (drag.moved) {
    camYaw = drag.yaw - dx * 0.006;
    camPitch = THREE.MathUtils.clamp(drag.pitch + dy * 0.004, 0.05, 1.2);
    G.camManual = 1.5;
  }
});
canvas.addEventListener('pointerup', e => {
  canvas.classList.remove('dragging');
  if (e.button === 2) rightDown = false;
  if (G.pointerHandler && G.pointerHandler(e, 'up')) { drag = null; return; }
  if (drag && !drag.moved && drag.button === 0) {
    if (aiming) { throwAtMouse(); setAiming(false); }
    else if (bz.state === 'run') throwAtMouse();
    else {
      const p = pickGround();
      if (p) { player.target = { x: p.x, z: p.z }; if (player.action !== 'throw') player.action = null; spawnClickRing(p); }
    }
  }
  drag = null;
});
canvas.addEventListener('wheel', e => { camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.01, 4, current && current.def.interior ? 16 : 26); }, { passive: true });

function pickGround() {
  raycaster.setFromCamera(mouse, camera);
  if (current.def.terrain && current.terrain) {
    const hit = raycaster.intersectObject(current.terrain, false)[0];
    if (hit && hit.distance < 120) return hit.point;
  }
  groundPlane.constant = -player.lastGroundY;
  const p = new THREE.Vector3();
  return raycaster.ray.intersectPlane(groundPlane, p) ? p : null;
}
function throwAtMouse() {
  if (!current || G.mode !== 'play') return;
  raycaster.setFromCamera(mouse, camera);
  if (throwCooldown > 0) return;
  throwCooldown = save.perks.mittens ? 0.08 : 0.22;
  let tx, ty, tz;
  const live = current.targets.filter(targetLive).map(o => o.mesh);
  if (live.length) {
    const hits = raycaster.intersectObjects(live, true);
    if (hits.length && hits[0].distance < 40) { tx = hits[0].point.x; ty = hits[0].point.y; tz = hits[0].point.z; }
  }
  if (tx === undefined) {
    const p = pickGround();
    if (!p) return;
    tx = p.x; tz = p.z; ty = p.y + 0.1;
  }
  const dx = tx - player.x, dz = tz - player.z, d = Math.hypot(dx, dz);
  const R = bz.state === 'run' ? 19 : 16;
  if (d > R) { tx = player.x + dx / d * R; tz = player.z + dz / d * R; ty = groundAt(tx, tz) + 0.1; }
  throwSnowball(player, tx, ty, tz);
}
function setAiming(on) {
  aiming = on;
  canvas.classList.toggle('aiming', on);
  const b = document.getElementById('btn-snowball'); if (b) b.classList.toggle('active', on);
}
const clickRing = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.45, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2.2, 2.6), transparent: true, depthWrite: false }));
clickRing.rotation.x = -Math.PI / 2;
let clickRingT = 0;
function spawnClickRing(p) { clickRing.position.set(p.x, p.y + 0.06, p.z); clickRingT = 0.5; scene.add(clickRing); }

// ------------------------------------------------------------------ interactions ([F])
// Modules register { x, y, z, r, label, fn, when? } in G.current.interactables (or G.globalInteract).
const prompt = document.createElement('div'); prompt.className = 'prompt hidden'; labels.appendChild(prompt);
let interactTarget = null;
function findInteract() {
  let best = null, bd = 1e9;
  const list = [...(current.interactables || []), ...(G.globalInteract || [])];
  for (const it of list) {
    if (it.when && !it.when()) continue;
    const d = Math.hypot(it.x - player.x, it.z - player.z);
    if (d < (it.r || 2) && Math.abs((it.y || player.y) - player.y) < 2.5 && d < bd) { bd = d; best = it; }
  }
  return best;
}
function interact() {
  if (G.mode !== 'play' || !interactTarget) return;
  Audio.sfx('click');
  interactTarget.fn();
}
G.interactNow = interact;

// ------------------------------------------------------------------ lookouts → cinematic panorama
const vista = { lo: null, t: 0 };
const letterbox = document.getElementById('letterbox');
function startVista(lo) {
  G.mode = 'vista'; vista.lo = lo; vista.t = 0;
  player.x = lo.seat.x; player.z = lo.seat.z; placeOnSupport(player, lo.y + 2); player.rotY = lo.ry; act(player, 'sit');
  if (letterbox) { letterbox.querySelector('.lb-title').textContent = lo.name; letterbox.classList.add('on'); }
  document.body.classList.add('cinematic');
  Audio.sfx('chime');
  if (G.onVista) G.onVista(lo);
}
function endVista() {
  if (G.mode !== 'vista') return;
  G.mode = 'play'; vista.lo = null; snapCamera = true;
  if (letterbox) letterbox.classList.remove('on');
  document.body.classList.remove('cinematic');
  player.action = null;
}
G.startVista = startVista;
const vtmp = new THREE.Vector3();
function updateVistaCamera(dt) {
  vista.t += dt;
  const v = vista.lo.view, at = new THREE.Vector3(...v.at), from = new THREE.Vector3(...v.from);
  const k = THREE.MathUtils.smootherstep(Math.min(1, vista.t / 16), 0, 1);
  const ang = (-0.5 + k) * v.sweep;
  vtmp.subVectors(from, at).applyAxisAngle(new THREE.Vector3(0, 1, 0), ang).add(at);
  vtmp.y += Math.sin(vista.t * 0.4) * 0.4;
  if (vista.t < 1.2) camera.position.lerp(vtmp, Math.min(1, dt * 3)); else camera.position.copy(vtmp);
  camera.lookAt(at);
  if (vista.t > 17) endVista();
}

// ------------------------------------------------------------------ player update
const lastSafe = new THREE.Vector3();
let safeT = 0;
export const ZONE_INFO = {
  town: { name: 'Town Square', icon: '🎄' }, forts: { name: 'Snow Forts', icon: '🏰' }, trail: { name: 'Timber Trail', icon: '🌲' },
  harbor: { name: 'Iceberg Harbor', icon: '⚓' }, peaks: { name: 'Frosty Peaks', icon: '🏔️' }, chute: { name: 'Summit Chute', icon: '🛷' },
  wild: { name: 'Snowdrift Valley', icon: '❄️' }, lodge: { name: 'Cocoa Café', icon: '☕' }
};
function updatePlayer(dt) {
  let mx = 0, mz = 0;
  const canMove = !uiFocused() && G.mode === 'play';
  if (canMove) {
    if (keys.KeyW || keys.ArrowUp) mz -= 1;
    if (keys.KeyS || keys.ArrowDown) mz += 1;
    if (keys.KeyA || keys.ArrowLeft) mx -= 1;
    if (keys.KeyD || keys.ArrowRight) mx += 1;
  }
  let wx = 0, wz = 0;
  if (mx || mz) {
    player.target = null;
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    wx = mx * c + mz * s; wz = -mx * s + mz * c;
  } else if (player.target) {
    wx = player.target.x - player.x; wz = player.target.z - player.z;
    if (Math.hypot(wx, wz) < 0.25) { player.target = null; wx = wz = 0; }
  }
  if (player.action === 'sit' && !(mx || mz) && !player.target) { wx = wz = 0; }
  G.jumpBuffer -= dt;
  const inp = {
    wx, wz,
    jump: canMove && G.jumpBuffer > 0,
    jumpHeld: canMove && !!keys.Space,
    slidePressed: canMove && slideEdge,
    slideHeld: canMove && (keys.ShiftLeft || keys.ShiftRight || rightDown),
    rollHeld: canMove && !!keys.KeyE
  };
  slideEdge = false;
  const before = player.x + player.z;
  updatePlayerMotion(player, dt, inp);
  G.idleT = (mx || mz || inp.jumpHeld || player.mode !== 'walk' || !player.onGround || Math.abs(player.x + player.z - before) > 1e-3) ? 0 : G.idleT + dt;

  // falls: chasm, sea, creek
  if (current.def.terrain) {
    const ky = killY(player.x, player.z);
    if (player.y < ky && !player.plat) respawnFromFall();
    safeT -= dt;
    if (player.onGround && safeT <= 0 && (player.mode === 'walk' || (player.mode === 'slide' && player.surface !== 'chute')) && (!player.plat || (!player.plat.dx && !player.plat.ball))) {
      const g = groundAt(player.x, player.z);
      if (g > -3.2 || player.plat) { lastSafe.set(player.x, player.y, player.z); safeT = 0.6; }
    }
  }
  // doors
  if (!travelling) {
    for (const ex of current.exits) {
      if (Math.hypot(player.x - ex.x, player.z - ex.z) < (ex.r || 1.1) && Math.abs(player.y - (ex.y || groundAt(ex.x, ex.z))) < 1.2) {
        let spawn = ex.spawn;
        if (!spawn && ex.target === 'world') { const d = built.world.cafeDoor; spawn = [d.x + 0.9, d.z + 1.4]; }
        travel(ex.target, spawn);
        break;
      }
    }
  }
  // gifts
  for (let i = giftObjs.length - 1; i >= 0; i--) {
    const g = giftObjs[i];
    if (Math.hypot(player.x - g.x, player.z - g.z) < 1.3 && Math.abs(player.y - g.y) < 1.8) collectGift(g, i);
  }
  // coin rings (fly or slide through them)
  if (current.rings) current.rings.forEach(r => {
    if (r.taken > 0) return;
    if (Math.hypot(player.x - r.x, player.z - r.z) < 1.1 && Math.abs(player.y + 0.9 - r.mesh.position.y) < 1.1) {
      r.taken = 45; addCoins(5); floatText(r.mesh.position, '+5', true);
      bursts.emit(r.mesh.position, { count: 24, colors: [0xffd24a, 0xfff0a0], speed: 3, up: 2, life: 0.9, glow: true });
      Audio.sfx('ring'); if (pk.state === 'run') pk.rings++;
    }
  });
  // dug-up coins
  for (let i = pickups.length - 1; i >= 0; i--) {
    const c = pickups[i];
    if (Math.hypot(player.x - c.x, player.z - c.z) < 1.2) {
      addCoins(c.value); floatText(c.mesh.position, `+${c.value}`, true);
      current.group.remove(c.mesh); pickups.splice(i, 1);
    }
  }
  // zone tracking (music + HUD label)
  const z = current.def.interior ? 'lodge' : zoneAt(player.x, player.z);
  if (z !== G.zone) { G.zone = z; ui.setRoom && ui.setRoom(z); if (Audio.setZone) Audio.setZone(z); }
  // interaction prompt
  interactTarget = G.mode === 'play' ? findInteract() : null;
  if (interactTarget) {
    const s = toScreen(interactTarget.x, (interactTarget.y !== undefined ? interactTarget.y : player.y) + (interactTarget.h || 2.2), interactTarget.z);
    prompt.classList.remove('hidden');
    if (prompt.dataset.label !== interactTarget.label) { prompt.innerHTML = `<b>F</b> ${interactTarget.label}`; prompt.dataset.label = interactTarget.label; }
    prompt.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;
  } else prompt.classList.add('hidden');
}
G.lastSafe = lastSafe;

// ------------------------------------------------------------------ NPC brains (quests.js layers routines on top)
const GREET = /\b(hi|hello|hey|yo|merry|hiya|howdy|sup)\b/i;
function npcHear(text) {
  if (!GREET.test(text)) return;
  const near = npcs.filter(n => Math.hypot(n.x - player.x, n.z - player.z) < 10)
    .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
  near.slice(0, 2).forEach((n, i) => setTimeout(() => {
    n.target = null; n.rotY = Math.atan2(player.x - n.x, player.z - n.z);
    act(n, 'wave');
    say(n, [`Hi ${player.name}! 👋`, 'Merry Christmas! 🎄', `Hey ${player.name}!`, 'Happy holidays! ✨'][Math.floor(Math.random() * 4)]);
  }, 600 + i * 900));
}
function updateNPC(n, dt) {
  if (G.npcBrain && G.npcBrain(n, dt)) { /* routine handled it */ }
  else {
    n.aiT -= dt;
    if (n.aiT <= 0) {
      n.aiT = 2.5 + Math.random() * 4;
      const r = Math.random();
      if (r < 0.4 && !n.stay) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * 4.5;
        n.target = { x: n.home.x + Math.cos(a) * d, z: n.home.z + Math.sin(a) * d };
        if (n.action === 'sit' || n.action === 'dance') n.action = null;
      } else if (r < 0.62 && n.lines.length) {
        if (Math.hypot(n.x - player.x, n.z - player.z) < 25) say(n, n.lines[Math.floor(Math.random() * n.lines.length)]);
      } else if (r < 0.75) {
        emote(n, ['😊', '🎄', '❄️', '☕', '🎁', '⛄', '✨', '❤️'][Math.floor(Math.random() * 8)]);
      } else if (r < 0.88) {
        act(n, Math.random() < 0.5 ? 'dance' : 'wave');
        if (n.action === 'dance') n.actionTimer = 3 + Math.random() * 3;
      } else if (n.stay) {
        act(n, 'sit'); n.actionTimer = 8;
      }
    }
  }
  if (n.thrower) {
    n.throwT -= dt;
    if (n.throwT <= 0 && !n.isMoving) {
      n.throwT = 3 + Math.random() * 5;
      const board = current.targets.find(t => t.kind === 'board');
      if (board && Math.random() < 0.5 && Math.hypot(board.pos.x - n.x, board.pos.z - n.z) < 20) throwSnowball(n, board.pos.x + (Math.random() - 0.5) * 2, board.pos.y, board.pos.z);
      else { const o = npcs.filter(o => o !== n && Math.hypot(o.x - n.x, o.z - n.z) < 15)[0]; if (o) throwSnowball(n, o.x + (Math.random() - 0.5) * 2, o.y + 0.1, o.z + (Math.random() - 0.5) * 2); }
    }
  }
  let wx = 0, wz = 0;
  if (n.target) {
    wx = n.target.x - n.x; wz = n.target.z - n.z;
    if (Math.hypot(wx, wz) < 0.3) { n.target = null; wx = wz = 0; }
  }
  moveEntity(n, dt, wx, wz, n.speed || 2.6);
  updateVertical(n, dt, false);
  const pd = Math.hypot(player.x - n.x, player.z - n.z);
  if (!n.target && pd < 3.5 && !n.action && !n.busy) {
    const tr = Math.atan2(player.x - n.x, player.z - n.z);
    const d = Math.atan2(Math.sin(tr - n.rotY), Math.cos(tr - n.rotY));
    n.rotY += d * Math.min(1, dt * 4);
  }
}

// ------------------------------------------------------------------ per-entity visuals & labels
const tmpV = new THREE.Vector3();
function toScreen(x, y, z) {
  tmpV.set(x, y, z).project(camera);
  return { x: (tmpV.x * 0.5 + 0.5) * innerWidth, y: (-tmpV.y * 0.5 + 0.5) * innerHeight, vis: tmpV.z < 1 && tmpV.z > -1 };
}
G.toScreen = toScreen;
function clearBubble(e) { if (e.bubble) { e.bubble.remove(); e.bubble = null; e.bubbleKind = null; } }

function updateEntityVisual(e, dt, t) {
  if (e.actionTimer > 0) { e.actionTimer -= dt; if (e.actionTimer <= 0) e.action = null; }
  e.chatT -= dt; e.emoteT -= dt;
  const onBerg = current.berg && e.plat && e.plat.berg;
  const tiltY = onBerg ? -((e.x - current.bergC.x) * current.berg.rotation.z) : 0;
  const groundY = tiltY + e.y;
  animatePenguin(e.P, e, dt, t);
  const lift = applyTraversalPose(e, dt, t);
  if (G.poseHook) G.poseHook(e, dt, t);
  e.P.root.position.set(e.x, groundY + lift, e.z);
  e.P.root.rotation.y = e.rotY;
  if (e.puff !== 'none') {
    if (!e.isPlayer && !e.petPlaced) { e.petY = e.y; e.petPlaced = true; }
    updatePet(e, dt, t, groundY);
  }

  // labels
  const camD = camera.position.distanceTo(e.P.root.position);
  const far = !e.isPlayer && camD > 40;
  const hideAll = G.mode === 'photo' || G.mode === 'vista';
  const nameP = toScreen(e.x, groundY - 0.1, e.z);
  e.tag.style.display = nameP.vis && !far && !hideAll ? '' : 'none';
  e.tag.style.transform = `translate(${nameP.x}px, ${nameP.y + 6}px) translate(-50%, 0)`;
  const kind = e.chatT > 0 ? 'chat' : e.emoteT > 0 ? 'emote' : null;
  if (!kind) clearBubble(e);
  else {
    const text = kind === 'chat' ? e.chat : e.emote;
    if (e.bubbleKind !== kind || e.bubbleText !== text) {
      clearBubble(e);
      e.bubble = document.createElement('div');
      e.bubble.className = 'bubble' + (kind === 'emote' ? ' emote' : '');
      e.bubble.innerHTML = '<span></span>';
      labels.appendChild(e.bubble);
      e.bubbleKind = kind; e.bubbleText = text; e.typed = kind === 'emote' ? text.length : 0; e.blipT = 0;
      if (kind === 'emote') e.bubble.firstChild.textContent = text;
    }
    // comic typewriter: reveal a few letters at a time with little voice blips
    if (kind === 'chat' && e.typed < text.length) {
      const prev = Math.floor(e.typed);
      e.typed = Math.min(text.length, e.typed + dt * 38);
      const now = Math.floor(e.typed);
      if (now !== prev) {
        e.bubble.firstChild.textContent = Array.from(text).slice(0, now).join('');
        e.blipT -= dt;
        if (!e.isPlayer && camD < 16 && e.blipT <= 0 && /\w/.test(text[now - 1] || '')) { e.blipT = 0.05; Audio.blip && Audio.blip(e.seed); }
      }
    }
    const hatH = e.hat === 'elf' || e.hat === 'antlers' ? 3.0 : 2.75;
    const bp = toScreen(e.x, groundY + hatH * (e.def && e.def.scale ? e.def.scale : 1), e.z);
    e.bubble.style.left = bp.x + 'px'; e.bubble.style.top = bp.y + 'px';
    e.bubble.style.display = bp.vis && !far && !hideAll ? '' : 'none';
  }
}

// ------------------------------------------------------------------ camera
const camTarget = new THREE.Vector3();
const camKick = new THREE.Vector3();
const _goal = new THREE.Vector3(), _camPos = new THREE.Vector3();
let camFollowY = 0, focusOverride = null;
G.camManual = 0;
function updateCamera(dt) {
  const def = current.def;
  if (G.mode === 'vista' && vista.lo) { updateVistaCamera(dt); updateSunRig(); return; }
  if (G.mode === 'photo' && G.photoCam) { G.photoCam(dt, camera); updateSunRig(); return; }
  if (def.interior) camYaw = THREE.MathUtils.clamp(camYaw, -0.95, 0.95);
  const sp = Math.hypot(player.vx, player.vz);
  // during fast slides the camera swings in behind you (unless you're steering it by hand)
  G.camManual -= dt;
  if (player.mode === 'slide' && sp > 6 && G.camManual <= 0 && !def.interior) {
    const want = Math.atan2(-player.vx, -player.vz);
    const d = Math.atan2(Math.sin(want - camYaw), Math.cos(want - camYaw));
    camYaw += d * Math.min(1, dt * 1.6);
  }
  const pitch = def.interior ? Math.max(camPitch, 0.45) : camPitch;
  const fy = player.onGround ? player.y : THREE.MathUtils.clamp(camFollowY, player.y - 2.5, player.y + 1);
  camFollowY += (fy - camFollowY) * Math.min(1, dt * (player.onGround ? 5 : 2.2));
  if (snapCamera) camFollowY = player.y;
  const goal = focusOverride ? _goal.copy(focusOverride) : _goal.set(player.x, 1.3 + camFollowY, player.z);
  if (snapCamera) camTarget.copy(goal); else camTarget.lerp(goal, Math.min(1, dt * (player.mode === 'slide' ? 10 : 6)));
  const dist = camDist + Math.min(4, sp * 0.12);
  const pos = _camPos.set(
    camTarget.x + Math.sin(camYaw) * Math.cos(pitch) * dist,
    camTarget.y + Math.sin(pitch) * dist,
    camTarget.z + Math.cos(camYaw) * Math.cos(pitch) * dist);
  if (def.interior) { pos.x = THREE.MathUtils.clamp(pos.x, -11, 11); pos.y = Math.min(pos.y, 12); }
  else { const g = terrainHeight(pos.x, pos.z) + 0.8; if (pos.y < g) pos.y = g; }
  if (snapCamera) camera.position.copy(pos); else camera.position.lerp(pos, Math.min(1, dt * 8));
  // juice: speed FOV kick + hit-stop nudge
  const fov = 45 + Math.min(12, Math.max(0, sp - 6) * 0.6);
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
  camera.position.add(camKick);
  camKick.multiplyScalar(Math.pow(0.0005, dt));
  camera.lookAt(camTarget);
  snapCamera = false;
  updateSunRig();
}
let lastShadowCell = '', shadowRefreshT = 0;
function updateSunRig() {
  const dir = atm.sunDir;
  // snap the shadow frustum to an 8 m grid: the cached shadow map stays valid while you move within a cell
  const px = G.mode === 'play' ? player.x : camTarget.x, pz = G.mode === 'play' ? player.z : camTarget.z;
  const cx = Math.round(px / SHADOW_SNAP) * SHADOW_SNAP, cz = Math.round(pz / SHADOW_SNAP) * SHADOW_SNAP;
  const cy = Math.round(camFollowY / 4) * 4;
  const cell = cx + ',' + cy + ',' + cz;
  if (cell !== lastShadowCell) { lastShadowCell = cell; G.shadowDirty = true; }
  sun.target.position.set(cx, cy, cz);
  sun.position.set(cx + dir.x * 70, cy + dir.y * 70, cz + dir.z * 70);
  if (current.def.interior) { sun.target.position.set(0, 0, 0); sun.position.set(dir.x * 30, 30, dir.z * 30); }
  rim.target.position.copy(sun.target.position);
  rim.position.set(cx - dir.x * 40, cy + 25, cz - dir.z * 40);
}

// ------------------------------------------------------------------ minigames
const hud = document.getElementById('mg-hud');
const hudTitle = hud.querySelector('.mg-title'), hudMain = hud.querySelector('.mg-main'), hudSub = hud.querySelector('.mg-sub');
function showHUD(title, main, sub = '', gold = false) {
  hud.classList.remove('hidden');
  if (hudTitle.textContent !== title) hudTitle.textContent = title;
  if (hudMain.textContent !== main) hudMain.textContent = main;
  if (hudSub.textContent !== sub) hudSub.textContent = sub;
  hudMain.classList.toggle('gold', gold);
}
const hideHUD = () => hud.classList.add('hidden');
const fmtTime = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
G.fmtTime = fmtTime;

const blob = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), new THREE.MeshBasicMaterial({ color: 0x0a1030, transparent: true, opacity: 0.4, depthWrite: false, alphaMap: softDot() }));
blob.rotation.x = -Math.PI / 2; blob.renderOrder = 2;
scene.add(blob);
blob.visible = false;
const contact = new ContactShadows(96);
scene.add(contact.mesh);
G.contact = contact;
function updateContactShadows() {
  contact.begin();
  for (let i = -1; i < npcs.length; i++) {
    const e = i < 0 ? player : npcs[i];
    if (e.far || !e.P.root.parent) continue;
    const s = (e.def && e.def.scale) || 1;
    const gy = isFinite(e.supportY) ? e.supportY : e.y;
    contact.add(e.x, gy, e.z, 0.62 * s, Math.max(0, e.y - gy));
    if (e.puff !== 'none' && e.puffMesh && e.puffMesh.parent) { const pm = e.puffMesh.position; contact.add(pm.x, isFinite(e.petY) ? e.petY : pm.y, pm.z, 0.36, 0); }
  }
  const balls = current.balls;
  if (balls) for (const b of balls) if (b.mesh && b.mesh.parent) contact.add(b.mesh.position.x, b.mesh.position.y - (b.r || 0.4), b.mesh.position.z, (b.r || 0.4) * 1.15, 0);
  const kicks = G.quests && G.quests.kickables;
  if (kicks && G.currentId === 'world') for (const k of kicks) if (k.mesh.parent && k.mesh.visible) {
    const gy = groundAt(k.x, k.z);
    contact.add(k.x, gy, k.z, k.r * 1.3, Math.max(0, k.y - k.r - gy));
  }
  contact.end();
}
function updateBlob() {
  updateContactShadows();
  return;
  blob.position.set(player.x, player.supportY + 0.06, player.z);
  blob.scale.setScalar(THREE.MathUtils.clamp(1.1 - h * 0.08, 0.45, 1.1));
  blob.material.opacity = THREE.MathUtils.clamp(0.5 - h * 0.04, 0.15, 0.5);
}

// ---- Frosty Peaks time trial (Bronze / Silver / Gold)
export const MEDALS = [{ id: 'gold', label: 'Gold', icon: '🥇', t: 42 }, { id: 'silver', label: 'Silver', icon: '🥈', t: 58 }, { id: 'bronze', label: 'Bronze', icon: '🥉', t: 85 }];
const pk = { state: 'idle', t: 0, cp: -1, falls: 0, doneT: 0, rings: 0 };
G.pk = pk;
function nearCourse() { const c = current.parkour; return c && player.z < c.start.z + 9 && player.z > c.finish.z - 8 && Math.abs(player.x) < 16 && player.y > 2; }
function respawnFromFall() {
  let x, y, z;
  const c = current.parkour;
  if (c && pk.state === 'run') {
    const p = pk.cp >= 0 ? c.checkpoints[pk.cp] : null;
    if (p) { x = p.x; z = p.z + 0.8; y = p.y + 2; } else { x = c.start.x; z = c.start.z; y = c.start.y + 2; }
    pk.falls++;
  } else { x = lastSafe.x; z = lastSafe.z; y = lastSafe.y + 1.5; }
  player.x = x; player.z = z; player.vx = player.vz = 0; player.target = null; player.mode = 'walk'; player.gliding = false;
  placeOnSupport(player, y);
  player.puffPos.set(x + 0.8, player.y, z + 1.2); player.petY = player.y;
  snapCamera = true;
  Audio.sfx(player.y < -2 ? 'splash' : 'fall');
  emote(player, ['😵', '😅', '🙈', '❄️'][(pk.falls + 3) % 4]);
  bursts.emit(new THREE.Vector3(x, player.y + 1, z), { count: 24, colors: [0xffffff, 0x9fdcff], speed: 2.5, up: 2, life: 0.9, glow: true });
}
function restartParkour() {
  const c = current.parkour; if (!c) return;
  pk.state = 'idle'; pk.t = 0; pk.cp = -1; pk.falls = 0; pk.rings = 0;
  c.checkpoints.forEach(cp => cp.setLit(false));
  player.x = c.start.x; player.z = c.start.z; player.vx = player.vz = 0; player.target = null; player.mode = 'walk';
  placeOnSupport(player, c.start.y + 2); player.rotY = Math.PI; player.petY = player.y;
  player.puffPos.set(player.x + 0.8, player.y, player.z + 1.2);
  snapCamera = true; camYaw = 0;
  Audio.sfx('pop');
}
function medalFor(t) { return MEDALS.find(m => t <= m.t) || null; }
function updateParkour(dt) {
  const c = current.parkour;
  const best = save.parkourBest;
  const bestTxt = best ? `Best ${fmtTime(best)}` : 'No best time yet';
  const medalTxt = MEDALS.map(m => `${m.icon} ${m.t}s`).join('  ');
  if (pk.state === 'idle') {
    if (!nearCourse()) { if (pk.shown) { hideHUD(); pk.shown = false; } return; }
    pk.shown = true;
    showHUD('🏔️ Frosty Peaks Time Trial', 'Ready?', `Cross the start arch · ${medalTxt}`);
    if (player.z < c.startZ && player.z > c.startZ - 3 && Math.abs(player.x) < 3 && player.y > 4) {
      pk.state = 'run'; pk.t = 0; pk.cp = -1; pk.falls = 0; pk.rings = 0;
      Audio.sfx('go'); toast('🏁 Go! Space to jump, hold Space to glide');
    }
  } else if (pk.state === 'run') {
    pk.t += dt;
    c.checkpoints.forEach((cp, i) => {
      if (i === pk.cp + 1 && player.onGround && Math.hypot(player.x - cp.x, player.z - cp.z) < cp.r && Math.abs(player.y - cp.y) < 1) {
        pk.cp = i; cp.setLit(true);
        Audio.sfx('checkpoint'); toast(`🚩 Checkpoint ${i + 1}!`);
        bursts.emit(new THREE.Vector3(cp.x, cp.y + 2.5, cp.z), { count: 30, colors: [0x4dff9e, 0xffffff, 0xffd24a], speed: 3, up: 3, life: 1.2, glow: true });
      }
    });
    const m = medalFor(pk.t);
    showHUD('🏔️ Frosty Peaks', fmtTime(pk.t), `🚩 ${pk.cp + 1}/${c.checkpoints.length} · ${m ? m.icon + ' pace' : 'keep going!'} · ${bestTxt}${pk.falls ? ` · ${pk.falls} oops` : ''}`);
    const f = c.finish;
    if (player.onGround && pk.cp === c.checkpoints.length - 1 && Math.hypot(player.x - f.x, player.z - f.z) < f.r && Math.abs(player.y - f.y) < 1) {
      pk.state = 'done'; pk.doneT = 0;
      const newBest = !best || pk.t < best;
      if (newBest) { save.parkourBest = Math.round(pk.t * 10) / 10; }
      const medal = medalFor(pk.t);
      pk.medal = medal;
      const order = ['bronze', 'silver', 'gold'];
      if (medal && order.indexOf(medal.id) > order.indexOf(save.medals.peaks || '')) save.medals.peaks = medal.id;
      persist();
      const coins = 40 + (newBest ? 25 : 0) + (medal ? { gold: 60, silver: 30, bronze: 10 }[medal.id] : 0);
      addCoins(coins);
      Audio.sfx('fanfare'); act(player, 'cheer'); celebrate = 3;
      hitStop(new THREE.Vector3(f.x, f.y + 2, f.z), 0.25);
      toast(`🏆 Summit in ${fmtTime(pk.t)}! ${medal ? medal.icon + ' ' + medal.label + ' medal' : ''}${newBest ? ' · New best!' : ''} +${coins} coins`, true);
      if (medal && medal.id === 'gold' && !save.owned.includes('crown-summit')) {
        save.owned.push('crown-summit', 'aurora-trail'); persist();
        setTimeout(() => toast('👑 Gold! Unlocked the Summit Crown + Aurora Trail (see the Field Guide)', true), 1600);
      }
      f.ring();
      if (G.onParkourDone) G.onParkourDone(pk.t, medal);
    }
  } else if (pk.state === 'done') {
    pk.doneT += dt;
    const m = pk.medal;
    showHUD(m ? `${m.icon} ${m.label} medal!` : '🏆 You made it!', fmtTime(pk.t), `${bestTxt} · R to run again · or belly-slide the Summit Chute ▶`, true);
    if (pk.doneT > 12 || !nearCourse()) { pk.state = 'idle'; c.checkpoints.forEach(cp => cp.setLit(false)); }
  }
}

// ---- Snowball Blitz (Snow Forts)
const bz = { state: 'idle', t: 0, score: 0, spawnT: 0, needLeave: false, beep: 0, endT: 0 };
G.bz = bz;
function updateBlitz(dt) {
  const b = current.blitz;
  const pd = Math.hypot(player.x - b.pad.x, player.z - b.pad.z);
  const onPad = pd < 1.25 && Math.abs(player.y - b.pad.y) < 0.5;
  const bestTxt = `Best ${save.blitzBest || 0}`;
  if (bz.state === 'idle') {
    if (!onPad) bz.needLeave = false;
    else if (!bz.needLeave) {
      bz.state = 'count'; bz.t = 3.999; bz.beep = 5;
      player.target = null; player.rotY = Math.PI;
      camYaw = 0; camPitch = Math.max(camPitch, 0.42);
      toast('🎯 Snowball Blitz! Click the pop-up targets. Gold ones are worth 3!');
    }
    if (bz.endT > 0) { bz.endT -= dt; showHUD('🎯 Time!', `${bz.score} hits`, `+${bz.score * 2} coins · ${bestTxt}`, true); if (bz.endT <= 0) hideHUD(); }
    else if (pd < 7) { bz.shown = true; showHUD('🎯 Snowball Blitz', bz.needLeave ? 'Play again?' : 'Step on the ring!', bz.needLeave ? `Step off the ring and back on · ${bestTxt}` : `30 seconds of target practice · ${bestTxt}`); }
    else if (bz.shown) { bz.shown = false; hideHUD(); } // (also after a fast-travel jump straight past the edge band)
  } else if (bz.state === 'count') {
    bz.t -= dt;
    const n = Math.ceil(bz.t);
    if (n !== bz.beep) { bz.beep = n; Audio.sfx(n > 0 ? 'beep' : 'go'); }
    showHUD('🎯 Snowball Blitz', n > 0 ? String(n) : 'GO!', 'Click to throw', n <= 0);
    if (bz.t <= 0) { bz.state = 'run'; bz.t = 30; bz.score = 0; bz.spawnT = 0.2; }
  } else if (bz.state === 'run') {
    bz.t -= dt; bz.spawnT -= dt;
    if (pd > 40) bz.t = 0; // wandered off: end the round early
    const upCount = b.pops.filter(p => p.life > 0).length;
    if (bz.spawnT <= 0 && upCount < 4) {
      const down = b.pops.filter(p => p.life <= 0 && p.up < 0.1);
      if (down.length) {
        const p = down[Math.floor(Math.random() * down.length)];
        p.gold = Math.random() < 0.22;
        p.faces[0].visible = !p.gold; p.faces[1].visible = p.gold;
        p.life = p.gold ? 1.7 : 2.4 + Math.random() * 0.6;
        Audio.sfx('pop');
      }
      bz.spawnT = 0.45 + Math.random() * 0.45;
    }
    showHUD('🎯 Snowball Blitz', `${bz.score}`, `⏱ ${Math.ceil(bz.t)}s · ${bestTxt}`, true);
    if (bz.t <= 0) {
      bz.state = 'idle'; bz.needLeave = true; bz.endT = 4.5;
      b.pops.forEach(p => { p.life = 0; });
      const coins = bz.score * 2;
      const newBest = bz.score > (save.blitzBest || 0);
      if (newBest) { save.blitzBest = bz.score; persist(); }
      if (coins) addCoins(coins);
      Audio.sfx('fanfare');
      toast(`🎯 Time! ${bz.score} hits${newBest ? ' · New best!' : ''} +${coins} coins`, true);
      if (bz.score >= 15) { act(player, 'cheer'); celebrate = 2; }
      if (G.onBlitzEnd) G.onBlitzEnd(bz.score);
    }
  }
  b.pops.forEach(p => {
    if (p.life > 0) p.life -= dt;
    const goal = p.life > 0 ? 1 : 0;
    p.up += (goal - p.up) * Math.min(1, dt * (goal ? 10 : 7));
    const off = (p.up - 1) * 2.6;
    p.mesh.position.y = off + Math.sin(p.up * Math.PI) * 0.15;
    p.pos.y = p.baseY + off;
    p.wobble *= Math.pow(0.02, dt);
    p.mesh.rotation.x = Math.sin(performance.now() * 0.03) * p.wobble;
  });
}
function resetMinigames() {
  pk.state = 'idle'; pk.t = 0; pk.cp = -1; pk.falls = 0;
  if (current && current.parkour) current.parkour.checkpoints.forEach(c => c.setLit(false));
  bz.state = 'idle'; bz.needLeave = false; bz.endT = 0;
  if (current && current.blitz) current.blitz.pops.forEach(p => { p.life = 0; p.up = 0; });
  hideHUD();
}
function updateMinigames(dt) {
  if (!G.started || G.mode !== 'play') return;
  if (current.parkour) updateParkour(dt);
  if (current.blitz) updateBlitz(dt);
}

// ------------------------------------------------------------------ main loop
const clock = new THREE.Clock();
let elapsed = 0;
const systems = []; // { update(dt, t) } from other modules
G.systems = systems;
let fpsAcc = 0, fpsN = 0; G.fps = 0;
function frame() {
  requestAnimationFrame(frame);
  const real = clock.getDelta();
  fpsAcc += real; fpsN++; if (fpsAcc > 0.5) { G.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  step(Math.min(real, 0.05), true);
}
// one simulation tick (render optional) — also driven by penguinGame.advance() for automated tests
function step(raw, render) {
  let dt = raw;
  if (G.hitStop > 0) { G.hitStop -= raw; dt = 0; }
  elapsed += dt;
  const t = elapsed;
  if (!current) return;

  if (G.started) updatePlayer(dt);
  throwCooldown -= dt;
  // NPCs: full brains near the player, frozen far away (they're out of sight anyway)
  npcs.forEach(n => { n.far = Math.hypot(n.x - player.x, n.z - player.z) > 70; if (!n.far) updateNPC(n, dt); });
  updateSnowballs(dt);
  current.updaters.forEach(fn => fn(dt, t));
  systems.forEach(s => s.update(dt, t));
  updateMinigames(dt);
  if (current.berg) {
    let tilt = 0;
    for (let i = -1; i < npcs.length; i++) { const e = i < 0 ? player : npcs[i]; if (e.plat && e.plat.berg) tilt += (e.x - current.bergC.x) * (e.action === 'dance' ? 0.0025 : 0.0008); }
    current.berg.rotation.z += (-THREE.MathUtils.clamp(tilt, -0.05, 0.05) - current.berg.rotation.z) * Math.min(1, dt * 1.5);
  }
  player.far = false;
  for (let i = -1; i < npcs.length; i++) {
    const e = i < 0 ? player : npcs[i];
    if (!e.rigReady) prepRig(e);
    // full animation near the camera; beyond ~55 m just keep the penguin in place (no flipper/face/pet work)
    const cd2 = (e.x - camera.position.x) ** 2 + (e.z - camera.position.z) ** 2;
    if (!e.far && (e.isPlayer || cd2 < 55 * 55)) updateEntityVisual(e, dt, t);
    else { e.P.root.position.set(e.x, e.y, e.z); e.P.root.rotation.y = e.rotY; e.tag.style.display = 'none'; if (e.bubble) e.bubble.style.display = 'none'; }
  }
  giftObjs.forEach(g => { g.mesh.rotation.y = t * 1.2; g.mesh.position.y = g.y + 0.35 + Math.sin(t * 2.5 + g.ph) * 0.15; });
  pickups.forEach(c => { c.mesh.rotation.z = t * 3; c.mesh.position.y = c.y + 0.5 + Math.sin(t * 4) * 0.1; });
  updateBlob();
  if (clickRingT > 0) {
    clickRingT -= dt;
    clickRing.scale.setScalar(1 + (0.5 - clickRingT) * 2);
    clickRing.material.opacity = clickRingT * 2;
    if (clickRingT <= 0) scene.remove(clickRing);
  }
  if (celebrate > 0) {
    celebrate -= dt;
    if (Math.random() < dt * 6) bursts.emit(new THREE.Vector3(player.x + (Math.random() - 0.5) * 10, player.y + 4 + Math.random() * 3, player.z + (Math.random() - 0.5) * 10), { count: 30, colors: [0xffd24a, 0xff4d6d, 0x4dff9e, 0x4dd2ff], speed: 5, up: 3, life: 1.5, glow: true });
  }
  // tree lights pulse to the beat when anyone dances near the big tree
  let dance = 0;
  if (current.def.terrain) for (let i = -1; i < npcs.length; i++) { const e = i < 0 ? player : npcs[i]; if (e.action === 'dance' && Math.hypot(e.x, e.z + 6) < 10) dance = 1; }
  G.treeDance = THREE.MathUtils.lerp(G.treeDance || 0, dance, Math.min(1, dt * 3));
  twinkleBulbs(t);
  if (G.treeDance > 0.01) BULBS.forEach((m, i) => { m.emissiveIntensity = m.emissiveIntensity * (1 - G.treeDance) + G.treeDance * (1.5 + Math.pow(Math.max(0, Math.sin(t * 8.4 + i * 0.6)), 4) * 7); });
  bursts.update(dt);
  for (const k in G.decals) G.decals[k].uniforms.time.value = t;
  windUniform.value = t;
  snowfall.material.uniforms.time.value = t;
  snowfall.material.uniforms.center.value.copy(camTarget);
  sky.uniforms.time.value = t;
  current.timed.forEach(m => { m.uniforms.time.value = t; });
  updateAtmosphere(raw);
  updateCamera(raw);
  tickBatch(current, raw);
  syncCrowd();
  watchdog(500);
  lodBatches(camera, G.lodDistance || 170);
  shadowRefreshT -= raw;
  if (shadowRefreshT <= 0) { shadowRefreshT = 3; G.shadowDirty = true; } // slow refresh for pop-up targets, flags…
  if (!render) return;
  draw(raw);
}
function draw(raw) {
  const refresh = G.shadowDirty && renderer.shadowMap.enabled;
  // cached shadows: re-render the map only when something changed; the static casters' shadow-only proxies are
  // switched on for just this frame (they write nothing to the screen)
  if (refresh) { renderer.shadowMap.needsUpdate = true; G.shadowDirty = false; G.perf.shadowRenders = (G.perf.shadowRenders || 0) + 1; showShadowProxies(true); }
  if (QUALITY[save.quality].composer) composer.render(raw);
  else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
  if (refresh) showShadowProxies(false);
}
// characters: their parts are drawn by the shared CrowdSkin (one skinned mesh per material type) and stay out of
// the cached shadow map (they get contact shadows instead)
function prepRig(e) {
  e.rigReady = true;
  const P = e.P;
  P.root.traverse(o => { o.castShadow = false; });
  if (e.puffMesh) e.puffMesh.traverse(o => { o.castShadow = false; });
  crowd.dirty = true;
}
// every penguin + Snowpuff in the room renders through one skinned mesh per material type
const crowd = new CrowdSkin(scene);
G.crowd = crowd;
const rigs = [];
function syncCrowd() {
  rigs.length = 0;
  for (let i = -1; i < npcs.length; i++) {
    const e = i < 0 ? player : npcs[i];
    if (!e.P.root.parent) continue;
    rigs.push(e.P.root);
    if (e.puffMesh && e.puffMesh.parent) rigs.push(e.puffMesh);
  }
  crowd.sync(rigs);
}
// draw a frame right now (photo mode reads the canvas in the same task, so no preserveDrawingBuffer needed)
G.renderNow = () => draw(0);

// ------------------------------------------------------------------ boot
const api = {
  save, persist, player, COLORS, ROOMS: ZONES, ZONE_INFO, TOTAL_GIFTS, ATMOS,
  get currentId() { return currentId; },
  start(name, colorIdx) {
    player.name = save.name = name || 'Penguin';
    player.tag.textContent = player.name;
    applyOutfit({ colorIdx });
    G.started = true;
    Audio.musicOn = save.music; Audio.sfxOn = save.sfx;
    Audio.init();
    if (Audio.setVolumes) Audio.setVolumes(save.musicVol, save.sfxVol);
    if (Audio.setZone) Audio.setZone(G.zone);
    setTimeout(() => { say(player, 'Hello, Snowdrift Valley! 🎄'); }, 600);
    setTimeout(() => toast(`🎁 ${TOTAL_GIFTS} golden gifts are hidden around the valley. Find them all!`), 1800);
    setTimeout(() => toast('⛷️ Shift = belly slide · hold Space in the air = glide · hold E = roll a snowball'), 4400);
    if (G.onStart) G.onStart();
  },
  applyOutfit,
  travel(id) { // Field Guide map: walk there yourself — this only points the way
    if (G.onMapPick) G.onMapPick(id);
  },
  chat(text) { say(player, text); npcHear(text); },
  emote(em) { emote(player, em); },
  action(a) { act(player, a); },
  toggleAim() { setAiming(!aiming); },
  setQuality(q) { save.quality = q; persist(); applyQuality(); },
  cycleAtmosphere, setAtmosphere,
  get atmos() { return atm.name; },
  toast
};
G.api = api;
function applyOutfit(changes) {
  Object.assign(save, changes); persist();
  const puffChanged = changes.puff !== undefined && changes.puff !== player.puff;
  Object.assign(player, { colorIdx: save.colorIdx, hat: save.hat, scarf: save.scarf, puff: save.puff });
  player.P.setOutfit(player);
  player.rigReady = false;
  if (puffChanged) refreshPuff(player);
  if (changes.puffAcc !== undefined && G.applyPuffAcc) G.applyPuffAcc(player);
  if (changes.name !== undefined) { player.name = save.name; player.tag.textContent = player.name; }
}
G.applyOutfit = applyOutfit;
G.refreshPuff = refreshPuff;
G.travel = travel;
G.respawn = respawnFromFall;
G.restartParkour = restartParkour;
G.setCam = (yaw, pitch, dist) => { if (yaw !== undefined) camYaw = yaw; if (pitch !== undefined) camPitch = pitch; if (dist !== undefined) camDist = dist; };
G.getCam = () => ({ yaw: camYaw, pitch: camPitch, dist: camDist, target: camTarget });

// handy for poking around in the browser console
window.penguinGame = {
  api, player, scene, camera, G,
  setCamera(yaw, pitch, dist) { camYaw = yaw; camPitch = pitch; camDist = dist; },
  focus(v) { focusOverride = v || null; },
  tp(x, z, y) { player.x = x; player.z = z; player.mode = 'walk'; placeOnSupport(player, y === undefined ? 200 : y); player.puffPos.set(x - 1, player.y, z + 1); player.petY = player.y; snapCamera = true; },
  enter(id) { enterRoom(id); },
  // run n fixed 60 Hz ticks synchronously (frame-rate independent testing), then draw once
  advance(n = 60, dt = 1 / 60) { for (let i = 0; i < n; i++) step(dt, i === n - 1); },
  get current() { return current; },
  // render stats for one frame: draw calls / triangles across every pass (shadow + main + post)
  stats() {
    renderer.info.autoReset = false; renderer.info.reset(); draw(0);
    const r = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs.length };
    renderer.info.autoReset = true;
    let lights = 0; scene.traverseVisible(o => { if (o.isLight) lights++; });
    return { ...r, lights, shadowMap: renderer.shadowMap.enabled ? sun.shadow.mapSize.x : 0, pixelRatio: renderer.getPixelRatio(), batching: { ...perfStats(), ...(current.batchState && current.batchState.result) }, lightBake: current.lightBake };
  },
  // frame-time benchmark: n back-to-back 60 Hz ticks (simulation + render). GPU time comes from timer queries
  // (sustained, so the GPU isn't measured at idle clocks); main-pass calls/triangles from one extra frame.
  async bench(n = 60) {
    const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const qs = [], cpu = [];
    for (let i = 0; i < n; i++) {
      const q = ext && gl.createQuery(); if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      const c0 = performance.now(); step(1 / 60, true); cpu.push(performance.now() - c0);
      if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); qs.push(q); }
      if (i % 5 === 4) await new Promise(r => setTimeout(r, 0));
    }
    for (let k = 0; k < 100 && qs.length && !gl.getQueryParameter(qs[qs.length - 1], gl.QUERY_RESULT_AVAILABLE); k++) await new Promise(r => setTimeout(r, 10));
    const med = a => { a = a.slice(Math.min(10, a.length >> 2)).sort((x, y) => x - y); return a.length ? +a[a.length >> 1].toFixed(2) : null; };
    const gpu = med(qs.map(q => gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6));
    qs.forEach(q => gl.deleteQuery(q));
    renderer.info.autoReset = false; renderer.info.reset(); draw(0);
    const calls = renderer.info.render.calls, triangles = renderer.info.render.triangles; renderer.info.autoReset = true;
    return { cpuMs: med(cpu), gpuMs: gpu, frameMs: Math.max(med(cpu), gpu || 0), calls, triangles, shadowRefreshes: G.perf.shadowRenders || 0, quality: save.quality, pixelRatio: renderer.getPixelRatio() };
  }
};

Object.assign(ui, initUI(api));
applyQuality();
setAtmosphere(atm.name, true);
enterRoom('world');
frame();
// gameplay modules hook into G after the world exists
const mods = await Promise.allSettled([import('./fishing.js'), import('./cafe.js'), import('./quests.js'), import('./shop.js'), import('./villagers.js')]);
mods.forEach(m => { if (m.status === 'rejected') console.error(m.reason); else if (m.value && m.value.init) { try { m.value.init(); } catch (err) { console.error(err); } } });
G.modsReady = true;
scheduleBatch(current);
ui.ready();
