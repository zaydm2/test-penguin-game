// Test Penguin Game — main entry: renderer, game loop, player, NPCs, camera and room switching.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { createPenguin, animatePenguin, createPuff, COLORS } from './penguin.js';
import { createSky, buildEnvironment } from './sky.js';
import { createSnowfall, Bursts } from './particles.js';
import { ROOMS } from './rooms.js';
import { twinkleBulbs, giftBox } from './props.js';
import { softDot } from './textures.js';
import { Audio } from './audio.js';
import { initUI } from './ui.js';

// ------------------------------------------------------------------ save data
const SAVE_KEY = 'test-penguin-game-save';
const save = Object.assign({
  name: '', colorIdx: 0, hat: 'santa', scarf: 'red', puff: 'blue',
  coins: 0, gifts: [], quality: 'high', music: true, sfx: true, parkourBest: 0, blitzBest: 0
}, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
const persist = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));
const TOTAL_GIFTS = Object.values(ROOMS).reduce((s, r) => s + r.gifts.length, 0);

// ------------------------------------------------------------------ renderer
const app = document.getElementById('app');
const labels = document.getElementById('labels');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
app.appendChild(renderer.domElement);
renderer.domElement.tabIndex = 0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 900);

const SUN_DUSK = new THREE.Vector3(0.62, 0.32, -0.55).normalize();
const SUN_NIGHT = new THREE.Vector3(-0.44, 0.45, -0.78).normalize();
const sky = createSky(SUN_DUSK);
scene.add(sky.mesh);

const hemi = new THREE.HemisphereLight(0xaec4ff, 0xdfe6ff, 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffc49a, 2.4);
sun.castShadow = true;
sun.shadow.camera.left = sun.shadow.camera.bottom = -24;
sun.shadow.camera.right = sun.shadow.camera.top = 24;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 120;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
sun.shadow.radius = 4;
scene.add(sun, sun.target);

const envs = { dusk: buildEnvironment(renderer, 'dusk'), night: buildEnvironment(renderer, 'night') };

const snowfall = createSnowfall();
scene.add(snowfall);
const bursts = new Bursts(500);
scene.add(bursts.mesh);

// post-processing: HDR target with MSAA -> bloom -> tone mapping
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.55, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function applyQuality() {
  const high = save.quality === 'high';
  const pr = high ? Math.min(devicePixelRatio, 2) : Math.min(devicePixelRatio, 1);
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
  bloom.enabled = high;
  const size = high ? 2048 : 1024;
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size, size);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  snowfall.geometry.setDrawRange(0, high ? 2200 : 900);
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

// ------------------------------------------------------------------ entities
const ui = {}; // filled by initUI
function makeEntity(def, isPlayer = false) {
  const e = {
    name: def.name, isPlayer, colorIdx: def.colorIdx, hat: def.hat, scarf: def.scarf, puff: def.puff,
    x: def.x, z: def.z, vx: 0, vz: 0, rotY: Math.random() * 6, target: null,
    isMoving: false, walkPhase: 0, action: null, actionTimer: 0, seed: Math.random() * 10,
    chat: '', chatT: 0, emote: '', emoteT: 0, stepT: 0,
    home: { x: def.x, z: def.z }, lines: def.lines || [], thrower: !!def.thrower, stay: !!def.stay,
    aiT: 1 + Math.random() * 3, throwT: 3 + Math.random() * 4,
    // vertical motion (jumping / platforms)
    y: 0, vy: 0, onGround: true, supportY: 0, lastGroundY: 0, plat: null, coyote: 0, petY: 0
  };
  e.P = createPenguin(e);
  e.puffMesh = createPuff(e.puff);
  e.puffPos = new THREE.Vector3(e.x - 1, 0, e.z + 1);
  e.puffHop = 0;
  e.tag = document.createElement('div');
  e.tag.className = 'name-tag' + (isPlayer ? ' me' : '');
  e.tag.textContent = e.name;
  return e;
}
function refreshPuff(e) {
  if (e.puffMesh.parent) e.puffMesh.parent.remove(e.puffMesh);
  e.puffMesh = createPuff(e.puff);
  if (current) current.group.add(e.puffMesh);
}

const player = makeEntity({ name: save.name || 'Penguin', colorIdx: save.colorIdx, hat: save.hat, scarf: save.scarf, puff: save.puff, x: 0, z: 7 }, true);
let npcs = [];

function say(e, text) {
  e.chat = text; e.chatT = 4 + text.length * 0.05; e.emoteT = 0;
  if (e.isPlayer) Audio.sfx('chat');
}
function emote(e, em) { e.emote = em; e.emoteT = 3; e.chatT = 0; }
function act(e, a, dur = 0) {
  e.action = e.action === a && a !== 'wave' && a !== 'cheer' ? null : a;
  e.actionTimer = dur || (a === 'wave' ? 2 : a === 'cheer' ? 2.2 : 999);
  if (a === 'sit' || a === 'dance') e.target = null;
}

// ------------------------------------------------------------------ rooms
const built = {};
let current = null;      // { id, def, group, colliders, updaters, exits, ... }
let currentId = null;
const giftObjs = [];

function buildRoom(id) {
  if (built[id]) return built[id];
  const def = ROOMS[id];
  const ctx = { id, def, group: new THREE.Group(), colliders: [], updaters: [], exits: [] };
  def.build(ctx);
  ctx.platforms = ctx.platforms || [];
  ctx.targets = ctx.targets || (ctx.target ? [ctx.target] : []);
  ctx.timed = [];
  ctx.group.traverse(o => { if (o.isPoints && o.material.uniforms && o.material.uniforms.time) ctx.timed.push(o.material); });
  built[id] = ctx;
  return ctx;
}

const giftGlowMat = new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1.4, 1.05, 0.4), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
function spawnGifts(ctx) {
  giftObjs.forEach(g => g.mesh.parent && g.mesh.parent.remove(g.mesh));
  giftObjs.length = 0;
  ctx.def.gifts.forEach(([x, z, y = 0], i) => {
    const id = `${ctx.id}-${i}`;
    if (save.gifts.includes(id)) return;
    const m = new THREE.Group();
    const box = giftBox(0.6, '#ffcf3a', '#c8102e');
    m.add(box);
    const glow = new THREE.Sprite(giftGlowMat); glow.scale.setScalar(1.6); glow.position.y = 0.3; m.add(glow);
    m.position.set(x, y + 0.3, z);
    ctx.group.add(m);
    giftObjs.push({ id, mesh: m, x, y, z, ph: i * 2 });
  });
}

function applyRoomLook(def) {
  const outdoor = !def.interior;
  sky.mesh.visible = outdoor;
  snowfall.visible = outdoor;
  if (def.sky === 'night') {
    sky.apply('night'); sky.uniforms.sunDir.value.copy(SUN_NIGHT);
    scene.fog = new THREE.Fog(0x3b4a85, 60, 260);
    hemi.color.set(0x7d93e6); hemi.groundColor.set(0x334488); hemi.intensity = 1.1;
    sun.color.set(0xa9c0ff); sun.intensity = 1.1; sun.userData.dir = SUN_NIGHT;
    scene.environment = envs.night; scene.environmentIntensity = 0.6;
    renderer.toneMappingExposure = 1.0;
  } else if (def.sky === 'dusk') {
    sky.apply('dusk'); sky.uniforms.sunDir.value.copy(SUN_DUSK);
    scene.fog = new THREE.Fog(0xc8b8d8, 45, 150);
    hemi.color.set(0x9fb4f0); hemi.groundColor.set(0xb9b4d8); hemi.intensity = 0.75;
    sun.color.set(0xffb98a); sun.intensity = 2.1; sun.userData.dir = SUN_DUSK;
    scene.environment = envs.dusk; scene.environmentIntensity = 0.55;
    renderer.toneMappingExposure = 0.92;
  } else {
    scene.fog = null;
    scene.background = new THREE.Color(0x140c08);
    hemi.color.set(0xffd2a0); hemi.groundColor.set(0x3a2418); hemi.intensity = 0.55;
    sun.color.set(0xffe2c0); sun.intensity = 0.35; sun.userData.dir = new THREE.Vector3(0.3, 0.9, 0.4).normalize();
    scene.environment = envs.dusk; scene.environmentIntensity = 0.35;
    renderer.toneMappingExposure = 1.1;
  }
  if (outdoor) scene.background = null;
}

function enterRoom(id, spawn) {
  if (current) {
    scene.remove(current.group);
    [player, ...npcs].forEach(e => { e.tag.remove(); clearBubble(e); });
    // rooms are cached, so take the old NPCs out of the room before leaving
    npcs.forEach(n => { current.group.remove(n.P.root); current.group.remove(n.puffMesh); });
  }
  const ctx = buildRoom(id);
  current = ctx; currentId = id;
  scene.add(ctx.group);
  applyRoomLook(ctx.def);
  snowballs.forEach(s => s.mesh.parent && s.mesh.parent.remove(s.mesh));
  snowballs.length = 0;

  const sp = spawn || ctx.def.spawn;
  player.x = sp[0]; player.z = sp[1]; player.vx = player.vz = 0; player.target = null; player.action = null;
  placeOnSupport(player);
  player.rotY = ctx.def.void ? Math.PI : Math.atan2(-player.x, -player.z - 2);
  ctx.group.add(player.P.root, player.puffMesh);
  player.puffPos.set(player.x - 1, 0, player.z + 1);
  player.petY = player.y;
  resetMinigames();
  labels.appendChild(player.tag);

  npcs = ctx.def.npcs.map(d => makeEntity(d));
  npcs.forEach(n => { placeOnSupport(n); n.petY = n.y; ctx.group.add(n.P.root, n.puffMesh); labels.appendChild(n.tag); n.puffPos.set(n.x - 1, 0, n.z + 1); });

  spawnGifts(ctx);
  // point the camera roughly from the spawn toward the room center
  camYaw = Math.atan2(player.x - (ctx.def.bounds.x || 0), player.z - (ctx.def.bounds.z || 0));
  if (ctx.def.interior || ctx.def.void) camYaw = 0;
  camFollowY = player.y;
  camDist = ctx.def.interior ? 12 : 13;
  snapCamera = true;
  ui.setRoom && ui.setRoom(id);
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
const sbGeo = new THREE.SphereGeometry(0.18, 16, 12);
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
  Audio.sfx('whoosh');
}
function updateSnowballs(dt) {
  for (let i = snowballs.length - 1; i >= 0; i--) {
    const s = snowballs[i];
    s.t += dt / s.dur;
    const k = Math.min(1, s.t);
    s.mesh.position.set(
      THREE.MathUtils.lerp(s.sx, s.tx, k),
      THREE.MathUtils.lerp(s.sy, s.ty, k) + Math.sin(k * Math.PI) * s.arc,
      THREE.MathUtils.lerp(s.sz, s.tz, k));
    // targets (the board in the forts + Snowball Blitz pop-ups)
    const tg = current.targets.find(o => targetLive(o) && s.mesh.position.distanceTo(o.pos) < o.r);
    if (k >= 1 || tg) {
      const p = s.mesh.position;
      bursts.emit(p, { count: 18, color: 0xffffff, speed: 2.2, up: 2.5, life: 0.8 });
      Audio.sfx('splat');
      if (tg) onTargetHit(tg, s.owner, p);
      [player, ...npcs].forEach(e => {
        if (e === s.owner) return;
        if (Math.hypot(e.x - p.x, e.z - p.z) < 0.9 && p.y - e.y < 2.6 && p.y - e.y > -0.6) {
          emote(e, ['😵', '😆', '❄️', '😤'][Math.floor(Math.random() * 4)]);
          if (!e.isPlayer && s.owner === player) {
            setTimeout(() => { if (npcs.includes(e)) { say(e, ['Hey! ❄️', 'Oh it\'s ON!', 'Snowball fight!!', 'Haha, got me!'][Math.floor(Math.random() * 4)]); throwSnowball(e, player.x, 0.8, player.z); } }, 500);
          }
        }
      });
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
  } else if (tg.kind !== 'pop') {
    addCoins(5); sparkle(); toast('🎯 Bullseye! +5 coins');
  }
}
// little "+1" numbers that float up from a hit
function floatText(p, text, gold) {
  const d = document.createElement('div');
  d.className = 'bubble emote';
  d.style.cssText = `animation:none;transform:translate(-50%,-100%);font-size:20px;padding:2px 10px;border-radius:12px;background:${gold ? '#ffd55a' : '#fff'};transition:transform .9s ease-out, opacity .9s;`;
  d.textContent = text;
  const s = toScreen(p.x, p.y, p.z);
  d.style.left = s.x + 'px'; d.style.top = s.y + 'px';
  labels.appendChild(d);
  requestAnimationFrame(() => { d.style.transform = 'translate(-50%, -160%)'; d.style.opacity = '0'; });
  setTimeout(() => d.remove(), 950);
}

// ------------------------------------------------------------------ coins / gifts / toasts
function toast(text, gold = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (gold ? ' gold' : '');
  t.textContent = text;
  document.getElementById('toasts').appendChild(t);
  setTimeout(() => t.remove(), 3300);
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
  const p = g.mesh.position.clone(); p.y = 0.8;
  bursts.emit(p, { count: 40, colors: [0xffd24a, 0xff4d6d, 0x4dff9e, 0x4dd2ff, 0xffffff], speed: 4, up: 6, life: 1.6, glow: true });
  Audio.sfx('gift');
  addCoins(25);
  emote(player, '🎁');
  toast(`🎁 Gift found! ${save.gifts.length}/${TOTAL_GIFTS}  (+25 coins)`, true);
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

// ------------------------------------------------------------------ input
const keys = {};
let camYaw = 0, camPitch = 0.5, camDist = 13, snapCamera = true;
let aiming = false;
const mouse = new THREE.Vector2(0, 0);
let drag = null;
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let jumpBuffer = 0, throwCooldown = 0;

function uiFocused() { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); }
addEventListener('keydown', e => {
  if (!started) return;
  if (e.key === 'Enter') {
    const input = document.getElementById('chat-input');
    if (document.activeElement !== input) { input.focus(); e.preventDefault(); }
    return;
  }
  if (e.key === 'Escape') { ui.closeAll && ui.closeAll(); document.activeElement.blur(); return; }
  if (uiFocused()) return;
  keys[e.code] = true;
  if (e.code === 'Space') {
    e.preventDefault();
    if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
    if (!e.repeat) jumpBuffer = 0.15;
  }
  if (e.code === 'KeyR' && current && current.parkour) restartParkour();
  if (e.code === 'KeyT') throwAtMouse();
  if (e.code === 'Digit1') act(player, 'wave');
  if (e.code === 'Digit2') act(player, 'dance');
  if (e.code === 'Digit3') act(player, 'sit');
  if (e.code === 'Digit4') act(player, 'cheer');
  if (e.code === 'KeyM') ui.toggleModal && ui.toggleModal('map-modal');
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

const canvas = renderer.domElement;
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  Audio.init();
  ui.closePopovers && ui.closePopovers();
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
    camPitch = THREE.MathUtils.clamp(drag.pitch + dy * 0.004, 0.18, 1.15);
  }
});
canvas.addEventListener('pointerup', e => {
  canvas.classList.remove('dragging');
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
canvas.addEventListener('wheel', e => { camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.01, 5, current && current.def.interior ? 16 : 24); }, { passive: true });

function pickGround() {
  groundPlane.constant = -player.lastGroundY;
  raycaster.setFromCamera(mouse, camera);
  const p = new THREE.Vector3();
  return raycaster.ray.intersectPlane(groundPlane, p) ? p : null;
}
function throwAtMouse() {
  if (!current) return;
  raycaster.setFromCamera(mouse, camera);
  if (throwCooldown > 0) return;
  throwCooldown = 0.22;
  let tx, ty = player.lastGroundY + 0.1, tz;
  const live = current.targets.filter(targetLive).map(o => o.mesh);
  if (live.length) {
    const hits = raycaster.intersectObjects(live, true);
    if (hits.length) { tx = hits[0].point.x; ty = hits[0].point.y; tz = hits[0].point.z; }
  }
  if (tx === undefined) {
    const p = pickGround();
    if (!p) return;
    tx = p.x; tz = p.z;
  }
  // limit range
  const dx = tx - player.x, dz = tz - player.z, d = Math.hypot(dx, dz);
  const R = bz.state === 'run' ? 19 : 16;
  if (d > R) { tx = player.x + dx / d * R; tz = player.z + dz / d * R; ty = player.lastGroundY + 0.1; }
  throwSnowball(player, tx, ty, tz);
}
function setAiming(on) {
  aiming = on;
  canvas.classList.toggle('aiming', on);
  document.getElementById('btn-snowball').classList.toggle('active', on);
}

// little ring where you click
const clickRing = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.45, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2.2, 2.6), transparent: true, depthWrite: false }));
clickRing.rotation.x = -Math.PI / 2;
let clickRingT = 0;
function spawnClickRing(p) { clickRing.position.set(p.x, 0.06, p.z); clickRingT = 0.5; scene.add(clickRing); }

// ------------------------------------------------------------------ movement & collisions
function pushOut(e, c, r) {
  if (c.type === 'box') {
    const cos = Math.cos(c.rot || 0), sin = Math.sin(c.rot || 0);
    let lx = (e.x - c.x) * cos - (e.z - c.z) * sin;
    let lz = (e.x - c.x) * sin + (e.z - c.z) * cos;
    if (Math.abs(lx) < c.hw + r && Math.abs(lz) < c.hd + r) {
      const px = c.hw + r - Math.abs(lx), pz = c.hd + r - Math.abs(lz);
      if (px < pz) lx = Math.sign(lx) * (c.hw + r); else lz = Math.sign(lz) * (c.hd + r);
      e.x = c.x + lx * cos + lz * sin;
      e.z = c.z - lx * sin + lz * cos;
    }
  } else {
    const dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz), min = c.r + r;
    if (d < min && d > 0.0001) { e.x = c.x + dx / d * min; e.z = c.z + dz / d * min; }
  }
}
function resolveCollisions(e) {
  for (const c of current.colliders) pushOut(e, c, 0.55);
  // the sides of platforms that are taller than a small step act as walls
  for (const p of current.platforms) {
    if (p.top > e.y + STEP && p.bottom < e.y + 1.4) pushOut(e, p, 0.38);
  }
  const b = current.def.bounds;
  if (b.type === 'circle') {
    const dx = e.x - b.x, dz = e.z - b.z, d = Math.hypot(dx, dz);
    if (d > b.r) { e.x = b.x + dx / d * b.r; e.z = b.z + dz / d * b.r; }
  } else {
    e.x = THREE.MathUtils.clamp(e.x, b.minX, b.maxX);
    e.z = THREE.MathUtils.clamp(e.z, b.minZ, b.maxZ);
  }
}

// ------------------------------------------------------------------ platforms & jumping
const GRAVITY = 24, JUMP_V = 8.4, STEP = 0.35, EDGE_GRACE = 0.22;
function inPlat(p, x, z, pad) {
  if (p.type === 'cyl') return Math.hypot(x - p.x, z - p.z) < p.r + pad;
  const cos = Math.cos(p.rot || 0), sin = Math.sin(p.rot || 0);
  const lx = (x - p.x) * cos - (z - p.z) * sin, lz = (x - p.x) * sin + (z - p.z) * cos;
  return Math.abs(lx) < p.hw + pad && Math.abs(lz) < p.hd + pad;
}
// highest surface under (x, z) that an entity at height fromY can stand on
function supportAt(x, z, fromY) {
  let y = current.def.void ? -Infinity : 0, plat = null;
  for (const p of current.platforms) {
    if (p.top <= fromY + STEP && p.top > y && inPlat(p, x, z, EDGE_GRACE)) { y = p.top; plat = p; }
  }
  return { y, plat };
}
function placeOnSupport(e, y = 100) {
  const s = supportAt(e.x, e.z, y);
  e.y = isFinite(s.y) ? s.y : 0; e.vy = 0; e.onGround = true; e.plat = s.plat;
  e.supportY = e.lastGroundY = e.y;
}
function updateVertical(e, dt) {
  // ride along with moving platforms
  if (e.onGround && e.plat && e.plat.dx !== undefined) { e.x += e.plat.dx; e.z += e.plat.dz; resolveCollisions(e); }
  if (e.onGround) e.coyote = 0.12; else e.coyote -= dt;
  jumpBuffer -= dt;
  if (jumpBuffer > 0 && e.coyote > 0 && e.vy <= 0.5) {
    e.vy = JUMP_V; e.onGround = false; e.coyote = 0; jumpBuffer = 0; e.plat = null;
    if (e.action !== 'throw') e.action = null;
    Audio.sfx('jump');
  }
  const prevY = e.y;
  e.vy = Math.max(e.vy - GRAVITY * dt, -30);
  e.y += e.vy * dt;
  const s = supportAt(e.x, e.z, prevY);
  e.supportY = s.y;
  if (e.y <= s.y) {
    e.y = s.y;
    if (s.plat && s.plat.bounce) {
      e.vy = s.plat.bounce; e.onGround = false; e.plat = null; e.coyote = 0;
      s.plat.squish = 1;
      Audio.sfx('boing');
      bursts.emit(new THREE.Vector3(e.x, s.y + 0.2, e.z), { count: 14, colors: [0xff7ab8, 0xffffff, 0xffd24a], speed: 2.5, up: 2, life: 0.7, glow: true });
    } else {
      if (!e.onGround && e.vy < -6) {
        Audio.sfx('land');
        bursts.emit(new THREE.Vector3(e.x, s.y + 0.1, e.z), { count: 10, color: 0xffffff, speed: 1.6, up: 1.2, life: 0.6 });
      }
      e.vy = 0; e.onGround = true; e.plat = s.plat; e.lastGroundY = s.y;
    }
  } else if (e.y > s.y + 0.04) {
    e.onGround = false; e.plat = null;
  }
}

function onIce(e) {
  return currentId === 'town' && e.y < 0.1 && Math.hypot(e.x - 11, e.z - 7) < 3.8;
}

function moveEntity(e, dt, wantX, wantZ, speed) {
  const len = Math.hypot(wantX, wantZ);
  const ice = onIce(e);
  const accel = ice && e.onGround ? 1.6 : e.onGround ? 14 : 7;
  const tvx = len > 0 ? wantX / len * speed : 0, tvz = len > 0 ? wantZ / len * speed : 0;
  e.vx += (tvx - e.vx) * Math.min(1, accel * dt);
  e.vz += (tvz - e.vz) * Math.min(1, accel * dt);
  const ox = e.x, oz = e.z;
  e.x += e.vx * dt; e.z += e.vz * dt;
  resolveCollisions(e);
  // velocity follows real motion so we don't keep pushing into walls
  if (dt > 0) { e.vx = (e.x - ox) / dt; e.vz = (e.z - oz) / dt; }
  const sp = Math.hypot(e.vx, e.vz);
  e.isMoving = len > 0 && sp > 0.4;
  e.sliding = ice && sp > 0.8;
  if (len > 0) {
    const tr = Math.atan2(wantX, wantZ);
    let d = tr - e.rotY;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    e.rotY += d * Math.min(1, dt * 12);
  }
  if (e.isMoving) {
    e.walkPhase += dt * 13 * Math.min(1.2, sp / 5);
    if (e.action && e.action !== 'throw') e.action = null;
    if (e.isPlayer && !e.sliding && e.onGround) {
      e.stepT -= dt;
      if (e.stepT <= 0) { Audio.sfx('step'); e.stepT = 0.24; }
    }
  }
}

function updatePlayer(dt) {
  let mx = 0, mz = 0;
  if (!uiFocused()) {
    if (keys.KeyW || keys.ArrowUp) mz -= 1;
    if (keys.KeyS || keys.ArrowDown) mz += 1;
    if (keys.KeyA || keys.ArrowLeft) mx -= 1;
    if (keys.KeyD || keys.ArrowRight) mx += 1;
    if (keys.KeyQ) camYaw += dt * 1.8;
    if (keys.KeyE) camYaw -= dt * 1.8;
  }
  let wx = 0, wz = 0;
  if (mx || mz) {
    player.target = null;
    // camera-relative
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    wx = mx * c + mz * s;
    wz = -mx * s + mz * c;
  } else if (player.target) {
    wx = player.target.x - player.x; wz = player.target.z - player.z;
    if (Math.hypot(wx, wz) < 0.25) { player.target = null; wx = wz = 0; }
  }
  moveEntity(player, dt, wx, wz, 5.6);
  updateVertical(player, dt);
  if (current.def.void && player.y < -14) respawnFromFall();

  // exits
  if (!travelling) {
    for (const ex of current.exits) {
      if (Math.hypot(player.x - ex.x, player.z - ex.z) < 1.1 && Math.abs(player.y - (ex.y || 0)) < 1) {
        let spawn = ex.spawn;
        if (!spawn && ex.target === 'town') { const d = built.town ? built.town.cafeDoor : null; spawn = d ? [d.x + 0.6, d.z + 1.4] : null; }
        travel(ex.target, spawn);
        break;
      }
    }
  }
  // gifts
  for (let i = giftObjs.length - 1; i >= 0; i--) {
    const g = giftObjs[i];
    if (Math.hypot(player.x - g.x, player.z - g.z) < 1.2 && Math.abs(player.y - g.y) < 1.6) collectGift(g, i);
  }
}

// ------------------------------------------------------------------ NPC brains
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
  n.aiT -= dt;
  if (n.aiT <= 0) {
    n.aiT = 2.5 + Math.random() * 4;
    const r = Math.random();
    if (r < 0.4 && !n.stay) {
      const a = Math.random() * Math.PI * 2, d = Math.random() * 4.5;
      n.target = { x: n.home.x + Math.cos(a) * d, z: n.home.z + Math.sin(a) * d };
      if (n.action === 'sit' || n.action === 'dance') n.action = null;
    } else if (r < 0.62 && n.lines.length) {
      say(n, n.lines[Math.floor(Math.random() * n.lines.length)]);
    } else if (r < 0.75) {
      emote(n, ['😊', '🎄', '❄️', '☕', '🎁', '⛄', '✨', '❤️'][Math.floor(Math.random() * 8)]);
    } else if (r < 0.88) {
      act(n, Math.random() < 0.5 ? 'dance' : 'wave');
      if (n.action === 'dance') n.actionTimer = 3 + Math.random() * 3;
    } else if (n.stay) {
      act(n, 'sit'); n.actionTimer = 8;
    }
  }
  if (n.thrower) {
    n.throwT -= dt;
    if (n.throwT <= 0 && !n.isMoving) {
      n.throwT = 3 + Math.random() * 5;
      const tg = current.target && Math.random() < 0.5 ? current.target.pos : null;
      if (tg) throwSnowball(n, tg.x + (Math.random() - 0.5) * 2, tg.y, tg.z);
      else { const o = npcs.filter(o => o !== n)[0] || player; throwSnowball(n, o.x + (Math.random() - 0.5) * 2, 0.1, o.z + (Math.random() - 0.5) * 2); }
    }
  }
  let wx = 0, wz = 0;
  if (n.target) {
    wx = n.target.x - n.x; wz = n.target.z - n.z;
    if (Math.hypot(wx, wz) < 0.3) { n.target = null; wx = wz = 0; }
  }
  moveEntity(n, dt, wx, wz, 2.6);
  // face the player when they come close and we're idle
  const pd = Math.hypot(player.x - n.x, player.z - n.z);
  if (!n.target && pd < 3.5 && !n.action) {
    const tr = Math.atan2(player.x - n.x, player.z - n.z);
    let d = Math.atan2(Math.sin(tr - n.rotY), Math.cos(tr - n.rotY));
    n.rotY += d * Math.min(1, dt * 4);
  }
}

// ------------------------------------------------------------------ per-entity visuals & labels
const tmpV = new THREE.Vector3();
function toScreen(x, y, z) {
  tmpV.set(x, y, z).project(camera);
  return { x: (tmpV.x * 0.5 + 0.5) * innerWidth, y: (-tmpV.y * 0.5 + 0.5) * innerHeight, vis: tmpV.z < 1 && tmpV.z > -1 };
}
function clearBubble(e) { if (e.bubble) { e.bubble.remove(); e.bubble = null; e.bubbleKind = null; } }

function updateEntityVisual(e, dt, t) {
  if (e.actionTimer > 0) { e.actionTimer -= dt; if (e.actionTimer <= 0) e.action = null; }
  e.chatT -= dt; e.emoteT -= dt;
  const tiltY = currentId === 'iceberg' && current.berg ? -(e.x * current.berg.rotation.z) : 0;
  const groundY = tiltY + e.y;
  e.P.root.position.set(e.x, groundY, e.z);
  e.P.root.rotation.y = e.rotY;
  // sliding pose on ice: lean forward, flippers out
  animatePenguin(e.P, e, dt, t);
  if (e.sliding) { e.P.bodyPivot.rotation.x = 0.35; e.P.flippers[0].rotation.z = -1.2; e.P.flippers[1].rotation.z = 1.2; }
  // airborne pose: flippers flung out, a little stretch going up and tuck coming down
  if (!e.onGround) {
    const up = THREE.MathUtils.clamp(e.vy / 9, -1, 1);
    e.P.flippers[0].rotation.z = -1.25 - up * 0.35; e.P.flippers[1].rotation.z = 1.25 + up * 0.35;
    e.P.bodyPivot.rotation.x = 0.12 - up * 0.1;
    e.P.bodyPivot.scale.set(1 - up * 0.05, 1 + up * 0.08, 1 - up * 0.05);
  } else e.P.bodyPivot.scale.set(1, 1, 1);
  e.petY += (e.y - e.petY) * Math.min(1, dt * (e.onGround ? 6 : 3));

  // pet follows with springy hops
  if (e.puff !== 'none') {
    const tx = e.x - Math.sin(e.rotY) * 1.3 + Math.cos(e.rotY) * 0.6;
    const tz = e.z - Math.cos(e.rotY) * 1.3 - Math.sin(e.rotY) * 0.6;
    const dx = tx - e.puffPos.x, dz = tz - e.puffPos.z, d = Math.hypot(dx, dz);
    e.puffPos.x += dx * Math.min(1, dt * 4); e.puffPos.z += dz * Math.min(1, dt * 4);
    e.puffHop = d > 0.2 ? e.puffHop + dt * 11 : e.puffHop * 0.9;
    const hop = Math.abs(Math.sin(e.puffHop)) * 0.35;
    e.puffMesh.position.set(e.puffPos.x, tiltY + e.petY + hop + (e.action === 'dance' ? Math.abs(Math.sin(t * 8)) * 0.3 : 0), e.puffPos.z);
    const look = Math.atan2(e.x - e.puffPos.x, e.z - e.puffPos.z);
    e.puffMesh.rotation.y = look;
    const squash = 1 - Math.max(0, 0.08 - hop) * 0.8;
    e.puffMesh.scale.set(2 - squash, squash, 2 - squash);
  }

  // labels
  const nameP = toScreen(e.x, groundY - 0.1, e.z);
  const far = !e.isPlayer && camera.position.distanceTo(e.P.root.position) > 40;
  e.tag.style.display = nameP.vis && !far ? '' : 'none';
  e.tag.style.transform = `translate(${nameP.x}px, ${nameP.y + 6}px) translate(-50%, 0)`;
  e.tag.style.left = '0'; e.tag.style.top = '0';
  let kind = e.chatT > 0 ? 'chat' : e.emoteT > 0 ? 'emote' : null;
  if (!kind) clearBubble(e);
  else {
    if (e.bubbleKind !== kind || (kind === 'chat' && e.bubble.textContent !== e.chat) || (kind === 'emote' && e.bubble.textContent !== e.emote)) {
      clearBubble(e);
      e.bubble = document.createElement('div');
      e.bubble.className = 'bubble' + (kind === 'emote' ? ' emote' : '');
      e.bubble.textContent = kind === 'chat' ? e.chat : e.emote;
      labels.appendChild(e.bubble);
      e.bubbleKind = kind;
    }
    const hatH = e.hat === 'elf' || e.hat === 'antlers' ? 3.0 : 2.75;
    const bp = toScreen(e.x, groundY + hatH, e.z);
    e.bubble.style.left = bp.x + 'px'; e.bubble.style.top = bp.y + 'px';
    e.bubble.style.display = bp.vis && !far ? '' : 'none';
  }
}

// ------------------------------------------------------------------ camera
const camTarget = new THREE.Vector3();
let camFollowY = 0, focusOverride = null;
function updateCamera(dt) {
  const def = current.def;
  if (def.interior) camYaw = THREE.MathUtils.clamp(camYaw, -0.95, 0.95);
  const pitch = def.interior ? Math.max(camPitch, 0.45) : camPitch;
  // follow height softly so jumps don't shake the view, but keep up with long falls / climbs
  const fy = player.onGround ? player.y : THREE.MathUtils.clamp(camFollowY, player.y - 2.5, player.y + 1);
  camFollowY += (fy - camFollowY) * Math.min(1, dt * (player.onGround ? 5 : 2));
  if (snapCamera) camFollowY = player.y;
  const goal = focusOverride ? focusOverride.clone() : new THREE.Vector3(player.x, 1.3 + camFollowY, player.z);
  if (snapCamera) camTarget.copy(goal); else camTarget.lerp(goal, Math.min(1, dt * 6));
  const pos = new THREE.Vector3(
    camTarget.x + Math.sin(camYaw) * Math.cos(pitch) * camDist,
    camTarget.y + Math.sin(pitch) * camDist,
    camTarget.z + Math.cos(camYaw) * Math.cos(pitch) * camDist);
  if (def.interior) { pos.x = THREE.MathUtils.clamp(pos.x, -11, 11); pos.y = Math.min(pos.y, 12); }
  if (snapCamera) camera.position.copy(pos); else camera.position.lerp(pos, Math.min(1, dt * 8));
  camera.lookAt(camTarget);
  snapCamera = false;

  // keep the sun's shadow box centred on the player
  const dir = sun.userData.dir || SUN_DUSK;
  sun.target.position.set(player.x, camFollowY, player.z);
  sun.position.set(player.x + dir.x * 50, camFollowY + dir.y * 50, player.z + dir.z * 50);
  if (def.interior) sun.position.set(player.x + dir.x * 30, 30, player.z + dir.z * 30);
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

// soft round shadow under the player while in the air, so landings are easy to judge
const blob = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), new THREE.MeshBasicMaterial({ color: 0x0a1030, transparent: true, opacity: 0.4, depthWrite: false, alphaMap: softDot() }));
blob.rotation.x = -Math.PI / 2; blob.renderOrder = 2;
scene.add(blob);
function updateBlob() {
  const h = player.y - player.supportY;
  blob.visible = !player.onGround && isFinite(player.supportY) && h > 0.15 && !current.def.interior;
  if (!blob.visible) return;
  blob.position.set(player.x, player.supportY + 0.05, player.z);
  blob.scale.setScalar(THREE.MathUtils.clamp(1.1 - h * 0.08, 0.45, 1.1));
  blob.material.opacity = THREE.MathUtils.clamp(0.5 - h * 0.04, 0.15, 0.5);
}

// ---- Frosty Peaks parkour ----
const pk = { state: 'idle', t: 0, cp: -1, falls: 0, doneT: 0 };
function respawnPoint() {
  const c = current.parkour;
  if (c && pk.state === 'run' && pk.cp >= 0) { const p = c.checkpoints[pk.cp]; return [p.x, p.z + 0.8]; }
  return current.def.spawn;
}
function respawnFromFall() {
  const [x, z] = respawnPoint();
  player.x = x; player.z = z; player.vx = player.vz = 0; player.target = null;
  placeOnSupport(player);
  player.rotY = Math.PI;
  player.puffPos.set(x + 0.8, 0, z + 1.2); player.petY = player.y;
  snapCamera = true; camYaw = 0;
  pk.falls++;
  Audio.sfx('fall');
  emote(player, ['😵', '😅', '🙈', '❄️'][pk.falls % 4]);
  bursts.emit(new THREE.Vector3(x, player.y + 1, z), { count: 24, colors: [0xffffff, 0x9fdcff], speed: 2.5, up: 2, life: 0.9, glow: true });
}
function restartParkour() {
  pk.state = 'idle'; pk.t = 0; pk.cp = -1; pk.falls = 0;
  if (current.parkour) current.parkour.checkpoints.forEach(c => c.setLit(false));
  const [x, z] = current.def.spawn;
  player.x = x; player.z = z; player.vx = player.vz = 0; player.target = null;
  placeOnSupport(player); player.rotY = Math.PI; player.petY = player.y;
  player.puffPos.set(x + 0.8, 0, z + 1.2);
  snapCamera = true; camYaw = 0;
  Audio.sfx('pop');
}
function updateParkour(dt) {
  const c = current.parkour;
  const best = save.parkourBest;
  const bestTxt = best ? `Best ${fmtTime(best)}` : 'No best time yet';
  if (pk.state === 'idle') {
    showHUD('🏔️ Frosty Peaks', 'Ready?', `Cross the start line to begin · ${bestTxt}`);
    if (player.z < c.startZ) {
      pk.state = 'run'; pk.t = 0; pk.cp = -1; pk.falls = 0;
      Audio.sfx('go'); toast('🏁 Go go go! Space to jump');
    }
  } else if (pk.state === 'run') {
    pk.t += dt;
    c.checkpoints.forEach((cp, i) => {
      if (i > pk.cp && player.onGround && Math.hypot(player.x - cp.x, player.z - cp.z) < cp.r && Math.abs(player.y - cp.y) < 1) {
        pk.cp = i; cp.setLit(true);
        Audio.sfx('checkpoint'); toast(`🚩 Checkpoint ${i + 1}!`);
        bursts.emit(new THREE.Vector3(cp.x, cp.y + 2.5, cp.z), { count: 30, colors: [0x4dff9e, 0xffffff, 0xffd24a], speed: 3, up: 3, life: 1.2, glow: true });
      }
    });
    showHUD('🏔️ Frosty Peaks', fmtTime(pk.t), `🚩 ${pk.cp + 1}/${c.checkpoints.length} · ${bestTxt}${pk.falls ? ` · ${pk.falls} oops` : ''}`);
    const f = c.finish;
    if (player.onGround && Math.hypot(player.x - f.x, player.z - f.z) < f.r && Math.abs(player.y - f.y) < 1) {
      pk.state = 'done'; pk.doneT = 0;
      const newBest = !best || pk.t < best;
      if (newBest) { save.parkourBest = Math.round(pk.t * 10) / 10; persist(); }
      const coins = 40 + (newBest ? 25 : 0);
      addCoins(coins);
      Audio.sfx('fanfare'); act(player, 'cheer'); celebrate = 3;
      toast(`🏆 Summit reached in ${fmtTime(pk.t)}!${newBest ? ' New best!' : ''} +${coins} coins`, true);
      f.ring();
    }
  } else if (pk.state === 'done') {
    pk.doneT += dt;
    const nb = save.parkourBest && Math.abs(save.parkourBest - Math.round(pk.t * 10) / 10) < 0.01;
    showHUD('🏆 You made it!', fmtTime(pk.t), nb ? '⭐ New best time! · Press R to run again' : `${bestTxt} · Press R to run again`, true);
  }
}

// ---- Snowball Blitz (Snow Forts) ----
const bz = { state: 'idle', t: 0, score: 0, spawnT: 0, needLeave: false, beep: 0, endT: 0 };
function updateBlitz(dt) {
  const b = current.blitz;
  const pd = Math.hypot(player.x - b.pad.x, player.z - b.pad.z);
  const onPad = pd < 1.25 && player.y < 0.5;
  const bestTxt = `Best ${save.blitzBest || 0}`;
  if (bz.state === 'idle') {
    if (!onPad) bz.needLeave = false;
    else if (!bz.needLeave) {
      bz.state = 'count'; bz.t = 3.999; bz.beep = 5;
      player.target = null; player.rotY = Math.PI;
      camYaw = 0; camPitch = Math.max(camPitch, 0.42);
      toast('🎯 Snowball Blitz! Click the pop-up targets. Gold ones are worth 3!');
    }
    if (bz.endT > 0) { bz.endT -= dt; showHUD('🎯 Time!', `${bz.score} hits`, `+${bz.score * 2} coins · ${bestTxt}`, true); }
    else if (pd < 6) showHUD('🎯 Snowball Blitz', bz.needLeave ? 'Play again?' : 'Step on the ring!', bz.needLeave ? `Step off the ring and back on · ${bestTxt}` : `30 seconds of target practice · ${bestTxt}`);
    else hideHUD();
  } else if (bz.state === 'count') {
    bz.t -= dt;
    const n = Math.ceil(bz.t);
    if (n !== bz.beep) { bz.beep = n; Audio.sfx(n > 0 ? 'beep' : 'go'); }
    showHUD('🎯 Snowball Blitz', n > 0 ? String(n) : 'GO!', 'Click to throw', n <= 0);
    if (bz.t <= 0) { bz.state = 'run'; bz.t = 30; bz.score = 0; bz.spawnT = 0.2; }
  } else if (bz.state === 'run') {
    bz.t -= dt; bz.spawnT -= dt;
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
    }
  }
  // pop-up target motion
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
  if (!started) return;
  if (current.parkour) updateParkour(dt);
  else if (current.blitz) updateBlitz(dt);
}

// ------------------------------------------------------------------ main loop
const clock = new THREE.Clock();
let started = false;
let elapsed = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  const t = elapsed;
  if (!current) return;

  if (started) updatePlayer(dt);
  throwCooldown -= dt;
  npcs.forEach(n => updateNPC(n, dt));
  updateSnowballs(dt);
  current.updaters.forEach(fn => fn(dt, t));
  updateMinigames(dt);

  // iceberg tilts toward dancing penguins
  if (current.berg) {
    let tilt = 0;
    [player, ...npcs].forEach(e => { tilt += e.x * (e.action === 'dance' ? 0.0025 : 0.0008); });
    current.berg.rotation.z += (-THREE.MathUtils.clamp(tilt, -0.05, 0.05) - current.berg.rotation.z) * Math.min(1, dt * 1.5);
  }

  [player, ...npcs].forEach(e => updateEntityVisual(e, dt, t));
  giftObjs.forEach(g => { g.mesh.rotation.y = t * 1.2; g.mesh.position.y = g.y + 0.35 + Math.sin(t * 2.5 + g.ph) * 0.15; });
  updateBlob();

  if (clickRingT > 0) {
    clickRingT -= dt;
    clickRing.scale.setScalar(1 + (0.5 - clickRingT) * 2);
    clickRing.material.opacity = clickRingT * 2;
    if (clickRingT <= 0) scene.remove(clickRing);
  }
  if (celebrate > 0) {
    celebrate -= dt;
    if (Math.random() < dt * 6) bursts.emit(new THREE.Vector3(player.x + (Math.random() - 0.5) * 10, 4 + Math.random() * 3, player.z + (Math.random() - 0.5) * 10), { count: 30, colors: [0xffd24a, 0xff4d6d, 0x4dff9e, 0x4dd2ff], speed: 5, up: 3, life: 1.5, glow: true });
  }

  twinkleBulbs(t);
  bursts.update(dt);
  snowfall.material.uniforms.time.value = t;
  snowfall.material.uniforms.center.value.copy(camTarget);
  sky.uniforms.time.value = t;
  current.timed.forEach(m => { m.uniforms.time.value = t; });

  updateCamera(dt);
  if (save.quality === 'high') composer.render(dt);
  else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
}

// ------------------------------------------------------------------ boot
const api = {
  save, persist, player, COLORS, ROOMS, TOTAL_GIFTS,
  get currentId() { return currentId; },
  start(name, colorIdx) {
    player.name = save.name = name || 'Penguin';
    player.tag.textContent = player.name;
    applyOutfit({ colorIdx });
    started = true;
    Audio.musicOn = save.music; Audio.sfxOn = save.sfx;
    Audio.init();
    setTimeout(() => { say(player, 'Hello, Snowdrift Island! 🎄'); }, 600);
    setTimeout(() => toast(`🎁 ${TOTAL_GIFTS} golden gifts are hidden around the island. Find them all!`), 1800);
    setTimeout(() => toast('🏔️ New: jump with Space and try the Frosty Peaks parkour!'), 4200);
  },
  applyOutfit,
  travel(id) { if (id !== currentId) travel(id); },
  chat(text) { say(player, text); npcHear(text); },
  emote(em) { emote(player, em); },
  action(a) { act(player, a); },
  toggleAim() { setAiming(!aiming); },
  setQuality(q) { save.quality = q; persist(); applyQuality(); },
  toast
};
function applyOutfit(changes) {
  Object.assign(save, changes); persist();
  const puffChanged = changes.puff !== undefined && changes.puff !== player.puff;
  Object.assign(player, { colorIdx: save.colorIdx, hat: save.hat, scarf: save.scarf, puff: save.puff });
  player.P.setOutfit(player);
  if (puffChanged) refreshPuff(player);
  if (changes.name !== undefined) { player.name = save.name; player.tag.textContent = player.name; }
}

// handy for poking around in the browser console
window.penguinGame = {
  api, player, scene, camera,
  setCamera(yaw, pitch, dist) { camYaw = yaw; camPitch = pitch; camDist = dist; },
  focus(v) { focusOverride = v || null; },               // e.g. penguinGame.focus(penguinGame.player.puffMesh.position)
  tp(x, z, y) { player.x = x; player.z = z; placeOnSupport(player, y === undefined ? 100 : y); snapCamera = true; },
  get current() { return current; }
};

Object.assign(ui, initUI(api));
applyQuality();
enterRoom('town');
frame();
ui.ready();
