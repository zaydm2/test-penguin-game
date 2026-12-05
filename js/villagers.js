// The villagers of Snowdrift Valley: a named cast with real activities (snowball catch, sketching,
// pier patrols, ice fishing, fort guard duty, barista work, cozy café regulars), daily schedules
// tied to the Atmosphere Sundial (afternoon → sunset → night), and reactions to the player
// (greetings that notice your outfit, head tracking, emote mirroring, snowball retaliation).
// Quest givers keep their quest behaviour: quests.js still owns talking + questHold.
import * as THREE from 'three';
import { G, hook } from './state.js';
import { Audio } from './audio.js';
import { Riser } from './particles.js';
import { softDot } from './textures.js';
import { MB } from './materials.js';
import { placeOnSupport } from './physics.js';
import { kick } from './player.js';
import { terrainHeight } from './world.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ------------------------------------------------------------------ places (world coordinates)
const TREE = { x: 0, z: -6 }, FIRE = { x: -6.5, z: 9.2 };
const SB = { Barnaby: { x: -4.6, z: 0.6 }, Pip: { x: 2.6, z: -0.4 } };
const MAYOR_LOOP = [[0.5, 3.5, 'tree'], [6.6, -1.2, 'lamp'], [6.2, -10.4, 'tree'], [-6.2, -10.4, 'lamp'], [-6.8, -1.2, 'tree']];
const STROLL = [[-8.5, 2], [0, 6.5], [8.5, 1.5], [9, -9], [0, -13.5], [-9, -9.5]];
const MINA = { x: -24, z: -4.4, look: { x: -24, z: -70 } };
const TOBY = { x: 9, z: -12 };
const PIER_A = { x: 13.7, z: 83.2 }, PIER_B = { x: 19.5, z: 87.1 }, SEA = { x: 8.3, z: 104 };
const FINN = { x: -7.6, z: 48.6, hole: { x: -9, y: -2.95, z: 49 } };
const GUARD = { 'Scout Kira': { x: -90.2, z: 1.0, out: [[-92.5, 1], [-94.5, 6], [-89, 8], [-72, 3]] }, 'Cadet Bruno': { x: -77.8, z: 1.0, out: [[-71, 1.5]] } };
const TRAIL_TO_TOWN = [[-68, 0.6], [-63, 1.2], [-58, 2.2], [-53.4, 0], [-37.6, 0], [-33, -0.6], [-27, -1.5], [-20, 1.5], [-14, 0]];
const HARBOR_TO_TOWN = [[-6, 44], [-2, 34], [-1, 22], [-4, 13]];
const BLITZ_BOARD = { x: -84, y: 6.2, z: -7.5 };
// café interior (local café coordinates)
const LODGE_DOOR = { x: -8, z: 5.0 };
// customers queue at the open end of the counter; Hazel works the front (the player's brewing spot is kept clear)
const ORDER_SPOTS = { Maple: { x: -9.4, z: 1.35 }, other: { x: -8.1, z: 1.45 } };
const HAZEL_STATIONS = [{ x: -7.95, z: -4.3 }, { x: -7.95, z: -0.8 }, { x: -7.95, z: -1.6 }];
const GUEST_SPOTS = [
  { type: 'warm', x: -1.5, z: -2.3 }, { type: 'warm', x: 1.5, z: -2.3 }, { type: 'warm', x: 0, z: -1.7 },
  { type: 'window', x: -4.5, z: 4.2 }, { type: 'window', x: 2.5, z: 4.6 }, { type: 'window', x: 5.6, z: 4.6 }
];

// ------------------------------------------------------------------ cast + schedules
// plan per atmosphere; 'indoors' = walk into the café and spend the evening there
const CAST = {
  'Barnaby': { afternoon: 'snowball', sunset: 'stroll', night: 'indoors', greet: ['Wanna join our snowball fight?', 'Pip still owes me a rematch!'] },
  'Pip': { afternoon: 'snowball', sunset: 'huddleTree', night: 'huddleTree', greet: ['Hi!! Did you see me dodge?!', 'Nyeh! Barnaby can\'t catch me!'] },
  'Mayor Waddles': { afternoon: 'patrol', sunset: 'patrol', night: 'indoors', greet: ['Good day, citizen! 🎩', 'Splendid weather for civic pride!'] },
  'Mina': { afternoon: 'sketch', sunset: 'huddleFire', night: 'indoors', greet: ['Watch out for ice on the bridge!', 'Hold still — you\'d make a lovely sketch 🎨'] },
  'Toby': { afternoon: 'play', sunset: 'play', night: 'huddleFire', greet: ['Watch me kick this pinecone!', 'Race you to the tree!'] },
  'Captain Barnacle': { afternoon: 'pace', sunset: 'pace', night: 'paceLantern', greet: ['Ahoy, matey! ⚓', 'Calm seas today. Good.'] },
  'Salty Finn': { afternoon: 'fishCrate', sunset: 'fishCrate', night: 'huddleFire', greet: ['Caught anything big yet? 🎣', 'Shh… you\'ll scare the cod.'] },
  'Scout Kira': { afternoon: 'guard', sunset: 'stroll', night: 'indoors', greet: ['Halt! …Oh, it\'s you. Hi!', 'Red fort is secure! ❄️'] },
  'Cadet Bruno': { afternoon: 'guard', sunset: 'stroll', night: 'indoors', greet: ['Cadet Bruno, reporting!', 'Have you hit the gold target?'] },
  // café regulars (always indoors)
  'Barista Hazel': { all: 'barista', greet: ['Welcome in, dear! ☕', 'The cocoa\'s fresh!'] },
  'Grandpa Waddle': { all: 'cozy', greet: ['Pull up a chair, youngster.', 'Ho ho! Come warm up.'] },
  'Maple': { all: 'cozy', greet: ['Shh, it\'s getting to the good part 📖', 'Ooh, hello!'] }
};
const SNOWBALL_ANGRY = ['Hey! Cold! 😤', 'Oh, it\'s ON! ❄', 'Brrr! Right down my collar!', 'You\'re gonna get it!', 'Snowball fight!! ❄'];
const SNOWBALL_LAUGH = ['Haha! Nice shot!', 'Oof! Okay, okay! 😆', 'Gotcha back!'];
const SNOWBALL_BY = { 'Mayor Waddles': ['I say! How undignified! 🎩', 'Order! ORDER! ❄'], 'Captain Barnacle': ['Blimey! Man overboard!', 'Arr, that be cold!'], 'Barista Hazel': ['Not near the cocoa! 😤'], 'Grandpa Waddle': ['Back in MY day we aimed better!'] };
const ORDERS = ['One peppermint mocha, please!', 'Cocoa, extra marshmallows!', 'A chai for me, dear.', 'Hot apple cider, please!'];

const V = {};          // name -> villager record { name, e, plan, st, props }
let W = null, L = null; // world + café contexts
const PAIR = { turn: 'Barnaby', t: 2 };
let lastGreet = 0, clock = 0;

// ------------------------------------------------------------------ props
const propMat = {
  mug: new THREE.MeshPhysicalMaterial({ color: 0xc8102e, roughness: 0.3, clearcoat: 1 }),
  cocoa: new THREE.MeshStandardMaterial({ color: 0x6b3a1e, roughness: 0.2 }),
  cream: new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.8 }),
  paper: new THREE.MeshStandardMaterial({ color: 0xfff6e0, roughness: 0.9 }),
  bookR: new THREE.MeshPhysicalMaterial({ color: 0x2f5d8a, roughness: 0.6 }),
  rag: new THREE.MeshStandardMaterial({ color: 0x9fd0ff, roughness: 0.95 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x23262e, roughness: 0.5 }),
  line: new THREE.LineBasicMaterial({ color: 0xf5f0e0, transparent: true, opacity: 0.8 }),
  bobber: new THREE.MeshPhysicalMaterial({ color: 0xff3b3b, roughness: 0.3, clearcoat: 1 }),
  lamp: new THREE.MeshStandardMaterial({ color: 0x3a1a00, emissive: 0xffb257, emissiveIntensity: 5 })
};
const mugGeo = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.11, 0), new THREE.Vector2(0.12, 0.02), new THREE.Vector2(0.12, 0.2), new THREE.Vector2(0.105, 0.2), new THREE.Vector2(0.1, 0.03), new THREE.Vector2(0, 0.03)], 16);
function mugProp(steam = true) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mugGeo, propMat.mug));
  const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), propMat.cocoa); liquid.rotation.x = -Math.PI / 2; liquid.position.y = 0.17; g.add(liquid);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), propMat.cream); top.position.y = 0.17; g.add(top);
  if (steam) { const s = new Riser({ count: 8, origin: new THREE.Vector3(0, 0.25, 0), color: 0xffffff, size: 0.16, life: 1.2, rise: 0.4, spread: 0.05, opacity: 0.45, drift: 0.05 }); g.add(s.points); g.userData.steam = s; }
  g.position.set(0.05, -0.55, 0.22);
  return g;
}
function bookProp() {
  const g = new THREE.Group();
  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.3), propMat.bookR); g.add(cover);
  const pages = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.27), propMat.paper); pages.position.y = 0.02; g.add(pages);
  g.position.set(-0.2, -0.55, 0.3); g.rotation.set(-0.9, 0, 0);
  return g;
}
function spyglassProp() {
  const g = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.035, 0), new THREE.Vector2(0.04, 0.02), new THREE.Vector2(0.04, 0.22), new THREE.Vector2(0.05, 0.24), new THREE.Vector2(0.05, 0.46), new THREE.Vector2(0.06, 0.5), new THREE.Vector2(0.045, 0.5)], 14), MB.brass);
  g.add(tube);
  g.position.set(0.17, 0.05, 0.34); g.rotation.x = Math.PI / 2; // held to the right eye
  return g;
}
function lanternProp() {
  const g = new THREE.Group();
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.26, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.4, metalness: 0.7, wireframe: true }));
  g.add(cage);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.1, 8), MB.iron); cap.position.y = 0.18; g.add(cap);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), propMat.lamp); g.add(core);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1.8, 1.2, 0.5), transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.setScalar(1.3); g.add(glow);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.01, 6, 12, Math.PI), MB.iron); handle.position.y = 0.24; g.add(handle);
  g.position.set(0.0, -0.62, 0.08);
  return g;
}
function brushProp() {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.34, 6), MB.cedar); g.add(stick);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.07, 6), new THREE.MeshStandardMaterial({ color: 0x4a78b8 })); tip.position.y = 0.2; g.add(tip);
  g.position.set(0.04, -0.52, 0.12); g.rotation.x = 1.2;
  return g;
}
function ragProp() { const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.16), propMat.rag); m.position.set(0, -0.56, 0.12); return m; }
function rodProp() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.03, 0), new THREE.Vector2(0.025, 0.3), new THREE.Vector2(0.008, 1.5), new THREE.Vector2(0, 1.52)], 6), new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.6 }));
  g.add(pole);
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12), MB.brass); reel.rotation.z = Math.PI / 2; reel.position.y = 0.25; g.add(reel);
  const tip = new THREE.Object3D(); tip.position.y = 1.52; g.add(tip);
  g.userData.tip = tip;
  g.position.set(0.05, -0.45, 0.1); g.rotation.x = 1.0;
  return g;
}
const FISH_COLORS = [0x6fa8dc, 0xf4a261, 0xc0c8d8, 0xe76f51, 0x8bd3c7];
function fishProp() {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({ color: pick(FISH_COLORS), roughness: 0.25, clearcoat: 1 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), mat); body.scale.set(0.55, 0.8, 1.6); g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.18, 4), mat); tail.rotation.x = -Math.PI / 2; tail.position.z = -0.3; tail.scale.x = 0.3; g.add(tail);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), propMat.dark); eye.position.set(0.07, 0.04, 0.18); g.add(eye);
  return g;
}
// an easel with a half-finished painting of the Frosty Peaks
function easelProp() {
  const g = new THREE.Group();
  const leg = (x, z, rx, rz) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.9, 6), MB.cedar); m.position.set(x, 0.92, z); m.rotation.set(rx, 0, rz); g.add(m); };
  leg(-0.35, 0, 0.12, 0.16); leg(0.35, 0, 0.12, -0.16); leg(0, -0.35, -0.3, 0);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.04, 0.1), MB.cedar); shelf.position.set(0, 0.78, 0.1); g.add(shelf);
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 200;
  const c = cv.getContext('2d');
  const sky = c.createLinearGradient(0, 0, 0, 200); sky.addColorStop(0, '#8fb6ff'); sky.addColorStop(0.65, '#f7d6c4'); sky.addColorStop(1, '#ffffff');
  c.fillStyle = '#fbf6ea'; c.fillRect(0, 0, 256, 200);
  c.fillStyle = sky; c.fillRect(0, 0, 180, 200); // only partly painted…
  c.fillStyle = '#e9effa'; c.beginPath(); c.moveTo(-10, 150); c.lineTo(60, 55); c.lineTo(100, 100); c.lineTo(140, 40); c.lineTo(200, 130); c.lineTo(210, 150); c.closePath(); c.fill();
  c.fillStyle = '#9fb3d9'; c.beginPath(); c.moveTo(60, 55); c.lineTo(75, 150); c.lineTo(-10, 150); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(140, 40); c.lineTo(150, 150); c.lineTo(100, 100); c.closePath(); c.fill();
  c.strokeStyle = '#5c3a21'; c.lineWidth = 2; c.beginPath(); c.moveTo(180, 150); c.lineTo(214, 96); c.lineTo(250, 150); c.stroke(); // sketch lines
  c.fillStyle = '#2d6b45'; [[20, 175], [45, 168], [160, 172]].forEach(([x, y]) => { c.beginPath(); c.moveTo(x, y - 30); c.lineTo(x - 11, y); c.lineTo(x + 11, y); c.closePath(); c.fill(); });
  c.fillStyle = '#ffd24a'; c.beginPath(); c.arc(40, 38, 12, 0, 7); c.fill();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const canvas = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.75, 0.03), [MB.cedar, MB.cedar, MB.cedar, MB.cedar, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), MB.cedar]);
  canvas.position.set(0, 1.2, 0.08); canvas.rotation.x = -0.12; g.add(canvas);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function crateProp() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.52), MB.cedar); box.position.y = 0.21; g.add(box);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.56), MB.cedarDark); lid.position.y = 0.44; g.add(lid);
  const bucket = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.17, 0), new THREE.Vector2(0.21, 0.32), new THREE.Vector2(0.2, 0.33)], 14), MB.iron);
  bucket.material.side = THREE.DoubleSide; bucket.position.set(0.75, 0, 0.1); g.add(bucket);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.18, 14), new THREE.MeshPhysicalMaterial({ color: 0x1b4f8a, roughness: 0.05, clearcoat: 1 })); water.rotation.x = -Math.PI / 2; water.position.set(0.75, 0.27, 0.1); g.add(water);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
const sbGeo = new THREE.IcosahedronGeometry(1, 3);
const _tip = new THREE.Vector3(), _bob = new THREE.Vector3();

function attach(rec, key, obj, flipper = 1) { if (rec.props[key]) return rec.props[key]; (flipper.isObject3D ? flipper : rec.e.P.flippers[flipper]).add(obj); rec.props[key] = obj; return obj; }
function detach(rec, key) { const o = rec.props[key]; if (o) { o.parent && o.parent.remove(o); delete rec.props[key]; } }
function detachAll(rec) { Object.keys(rec.props).forEach(k => detach(rec, k)); }

// ------------------------------------------------------------------ movement helpers
function goTo(rec, x, z, speed = 2.3) {
  const e = rec.e;
  rec.st.goT = (rec.st.goT || 0) + rec.dt;
  if (Math.hypot(e.x - x, e.z - z) < 0.45) { e.target = null; rec.st.goT = 0; return true; }
  e.target = { x, z }; e.speed = speed; e.busy = false;
  // stuck for ages (and nobody watching)? just get there
  if (rec.st.goT > 22 && Math.hypot(e.x - G.player.x, e.z - G.player.z) > 16) { e.x = x; e.z = z; placeOnSupport(e, e.y + 3); rec.st.goT = 0; }
  return false;
}
function followPath(rec, pts, speed) {
  const st = rec.st;
  if (st.pi === undefined) {
    // start from the nearest waypoint ahead
    let best = 0, bd = 1e9; pts.forEach(([x, z], i) => { const d = Math.hypot(rec.e.x - x, rec.e.z - z); if (d < bd) { bd = d; best = i; } });
    st.pi = best;
  }
  if (st.pi >= pts.length) return true;
  const [x, z] = pts[st.pi];
  if (goTo(rec, x, z, speed) || Math.hypot(rec.e.x - x, rec.e.z - z) < 1.1) st.pi++;
  return st.pi >= pts.length;
}
function face(e, x, z, dt, k = 5) { const tr = Math.atan2(x - e.x, z - e.z); e.rotY += wrap(tr - e.rotY) * Math.min(1, dt * k); }
function sit(e) { if (e.action !== 'sit') { e.action = 'sit'; e.actionTimer = 999; } }
function stand(e) { if (e.action === 'sit') e.action = null; }
const near = (e, r) => Math.hypot(e.x - G.player.x, e.z - G.player.z) < r;
function talk(e, lines, chance = 1, r = 18) { if (near(e, r) && Math.random() < chance && !(e.chatT > 0)) G.say(e, pick(lines)); }
function inRoom(ctx, e) { return ctx && ctx.npcs.includes(e); }
function ring(c, i, n, r) { const a = (i / n) * Math.PI * 2 + 0.4; return { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r }; }
const RING_IDX = { 'Toby': 0, 'Salty Finn': 1, 'Mina': 2, 'Pip': 0 };

// ------------------------------------------------------------------ activities
const ACTS = {};

// Barnaby & Pip: snowball catch by the big tree (ducking, laughing, ♪ ! ❄)
ACTS.snowball = {
  update(rec, dt) {
    const e = rec.e, st = rec.st, spot = SB[rec.name];
    if (!st.there) { if (goTo(rec, spot.x, spot.z, 2.6)) st.there = true; return; }
    e.busy = true;
    const other = V[rec.name === 'Barnaby' ? 'Pip' : 'Barnaby'];
    const o = other && other.e;
    const ready = o && inRoom(W, o) && other.plan === 'snowball' && other.st.there && !(o.reactT > 0) && !(o.mirrorT > 0);
    if (o) face(e, o.x, o.z, dt);
    if (!ready || PAIR.turn !== rec.name) return;
    PAIR.t -= dt;
    if (PAIR.t > 0) return;
    PAIR.turn = other.name; PAIR.t = rnd(2.2, 3.6);
    const ux = (o.x - e.x), uz = (o.z - e.z), d = Math.hypot(ux, uz) || 1;
    const dodge = Math.random() < 0.45;
    const off = dodge ? 1.3 : rnd(-0.2, 0.2);
    G.throwSnowball(e, o.x + ux / d * off + rnd(-0.3, 0.3), o.y + (dodge ? 0.1 : 1.0), o.z + uz / d * off + rnd(-0.3, 0.3));
    if (dodge) { o.duckDelay = 0.22; G.emote(o, '!'); o.laterEmote = { t: 1.0, em: '♪' }; }
    if (Math.random() < 0.25) talk(e, ['Heads up!', 'Catch!', 'Incoming! ❄', 'Hehe!'], 1, 20);
  },
  exit(rec) { rec.e.busy = false; }
};

// Mayor Waddles: stately rounds of the tree + lanterns, waving at passers-by
ACTS.patrol = {
  update(rec, dt, t) {
    const e = rec.e, st = rec.st;
    if (st.i === undefined) { st.i = 0; st.waved = {}; }
    if (st.waveStop > 0) { st.waveStop -= dt; e.target = null; face(e, st.waveAt.x, st.waveAt.z, dt); return; }
    if (st.wait > 0) {
      st.wait -= dt; e.target = null; e.busy = true;
      const kind = MAYOR_LOOP[st.i][2];
      if (kind === 'tree') { face(e, TREE.x, TREE.z, dt); e.hpT = -0.38; }
      else { const [x, z] = MAYOR_LOOP[st.i]; face(e, x * 1.6, z * 1.6 - 3, dt); e.hpT = -0.18; }
      if (st.wait <= 0) { st.i = (st.i + 1) % MAYOR_LOOP.length; e.hpT = 0; }
      return;
    }
    // wave at anyone who passes close by (players get a proper greeting from the greeter)
    for (let oi = -1; oi < G.npcs.length; oi++) {
      const o = oi < 0 ? G.player : G.npcs[oi];
      if (o === e || dist(o, e) > 4 || (st.waved[o.name] || -99) > t - 20) continue;
      st.waved[o.name] = t; st.waveStop = 1.5; st.waveAt = { x: o.x, z: o.z }; e.waveT = 1.4;
      if (!o.isPlayer) { setTimeout(() => { o.waveT = 1.2; }, 400); if (Math.random() < 0.5) talk(e, [`Good day, ${o.name}!`, 'Carry on, carry on!'], 1, 20); }
      return;
    }
    const [x, z] = MAYOR_LOOP[st.i];
    if (goTo(rec, x, z, 1.7)) {
      st.wait = rnd(2.6, 4.2);
      const sunset = G.atmos === 'sunset';
      talk(e, MAYOR_LOOP[st.i][2] === 'tree' ? ['Hmm, star still straight. Excellent!', 'Not a bauble out of place.', 'A splendid tree, if I say so myself!']
        : sunset ? ['Lanterns, on! Right on schedule ✨', 'Lovely glow this evening.'] : ['This lantern is spotless. Good.', 'Ahem. Polished to perfection.'], 0.35);
    }
  },
  exit(rec) { rec.e.hpT = 0; rec.e.busy = false; }
};

// Mina: sketching the Frosty Peaks at her easel, looking up now and then
ACTS.sketch = {
  update(rec, dt, t) {
    const e = rec.e, st = rec.st;
    if (!st.there) { if (goTo(rec, MINA.x, MINA.z, 2.2)) { st.there = true; st.lookT = rnd(2, 4); } return; }
    e.busy = true; face(e, MINA.look.x, MINA.look.z, dt);
    attach(rec, 'brush', brushProp());
    e.vpose = 'sketch';
    st.lookT -= dt;
    if (st.lookT <= 0) { st.up = !st.up; st.lookT = st.up ? rnd(1.2, 2.2) : rnd(3, 6); if (st.up && Math.random() < 0.25) G.emote(e, pick(['🎨', '✨', '🤔'])); }
    e.hpT = st.up ? -0.3 : 0.22; e.drawing = !st.up;
  },
  exit(rec) { detach(rec, 'brush'); rec.e.vpose = null; rec.e.hpT = 0; rec.e.busy = false; rec.e.drawing = false; }
};

// Toby: rolling little snowballs, kicking pinecones, hopping about
ACTS.play = {
  update(rec, dt, t) {
    const e = rec.e, st = rec.st;
    if (!st.sub) { st.sub = pick(['roll', 'kick', 'kick', 'hop', 'wander']); st.t = 0; st.pt = null; }
    st.t += dt;
    if (st.sub === 'wander') {
      if (!st.pt) st.pt = { x: TOBY.x + rnd(-5, 5), z: TOBY.z + rnd(-4, 4) };
      if (goTo(rec, st.pt.x, st.pt.z, 3) || st.t > 8) st.sub = null;
    } else if (st.sub === 'hop') {
      e.target = null;
      if (e.onGround && st.t > 0.3 && (st.hops || 0) < 3) { e.vy = 5.5; e.onGround = false; st.hops = (st.hops || 0) + 1; st.t = 0; kick(e, 0.25); if (st.hops === 1) G.emote(e, '♪'); }
      if ((st.hops || 0) >= 3 && st.t > 0.8) { st.hops = 0; st.sub = null; }
    } else if (st.sub === 'roll') {
      if (!st.pt) {
        st.pt = { x: TOBY.x + rnd(-5, 5), z: TOBY.z + rnd(-4, 4) };
        const m = new THREE.Mesh(sbGeo, MB.snow); m.castShadow = true; m.scale.setScalar(0.14); W.group.add(m);
        st.ball = m; st.r = 0.14;
        rec.balls = rec.balls || [];
        rec.balls.push(m);
        if (rec.balls.length > 3) { const old = rec.balls.shift(); old.parent && old.parent.remove(old); }
      }
      const done = goTo(rec, st.pt.x, st.pt.z, 1.6) || st.t > 9;
      st.r = Math.min(0.45, st.r + dt * 0.05);
      const s = Math.sin(e.rotY), c = Math.cos(e.rotY);
      st.ball.position.set(e.x + s * (0.45 + st.r), e.y + st.r, e.z + c * (0.45 + st.r));
      st.ball.scale.setScalar(st.r); st.ball.rotation.x += dt * 4;
      e.P.flippers.forEach(f => { f.rotation.x = -1.0; });
      if (done) { G.emote(e, '⛄'); talk(e, ['Look how big it got!', 'Snowball #' + (rec.balls.length + 3) + '!'], 0.5); st.sub = null; }
    } else if (st.sub === 'kick') {
      if (!st.k) {
        const ks = (G.quests && G.quests.kickables) || [];
        st.k = ks.filter(k => Math.hypot(k.x - TOBY.x, k.z - TOBY.z) < 11).sort(() => Math.random() - 0.5)[0];
        if (!st.k) { st.sub = null; return; }
        const a = Math.random() * Math.PI * 2; st.dir = { x: Math.cos(a), z: Math.sin(a) }; st.phase = 0;
      }
      const k = st.k;
      if (st.phase === 0) { if (goTo(rec, k.x - st.dir.x * 1.4, k.z - st.dir.z * 1.4, 3) || st.t > 10) { st.phase = 1; st.t = 0; } }
      else { goTo(rec, k.x + st.dir.x * 1.2, k.z + st.dir.z * 1.2, 4.2); if (Math.hypot(k.vx, k.vz) > 0.5 || st.t > 2.5) { if (Math.hypot(k.vx, k.vz) > 0.5) { G.emote(e, '!'); talk(e, ['GOOOAL! ⚽', 'Did you see that?!', 'Pinecone power!'], 0.6); } st.k = null; st.sub = null; e.target = null; } }
    }
  },
  exit(rec) { rec.e.busy = false; }
};

// Captain Barnacle: paces the pier with a brass spyglass (lantern at night)
ACTS.pace = {
  update(rec, dt, t) {
    const e = rec.e, st = rec.st;
    e.lanternOn = rec.plan === 'paceLantern';
    if (e.lanternOn) attach(rec, 'lantern', lanternProp(), 0); else detach(rec, 'lantern');
    if (st.wait > 0) {
      st.wait -= dt; e.target = null; e.busy = true; face(e, SEA.x, SEA.z, dt, 3);
      if (st.wait < st.spyEnd) { attach(rec, 'spy', spyglassProp(), e.P.head); e.vpose = 'spyglass'; e.hpT = -0.08; } else { detach(rec, 'spy'); e.vpose = null; e.hpT = 0; }
      if (st.wait <= 0) { detach(rec, 'spy'); e.vpose = null; e.hpT = 0; st.leg = !st.leg; }
      return;
    }
    const to = st.leg ? PIER_B : PIER_A;
    if (goTo(rec, to.x, to.z, 1.6)) {
      st.wait = rnd(4.5, 7); st.spyEnd = st.wait - 0.8;
      talk(e, G.atmos === 'night' ? ['The aurora\'s dancing tonight.', 'Lamp\'s lit. All\'s well.', 'Stars as far as the eye can see ✨'] : ['Ships ahoy… no, just a seagull.', 'Calm waters. Good.', 'I see… more ice. Lovely.'], 0.4);
    }
  },
  exit(rec) { detach(rec, 'spy'); detach(rec, 'lantern'); rec.e.vpose = null; rec.e.lanternOn = false; rec.e.busy = false; }
};
ACTS.paceLantern = ACTS.pace;

// Salty Finn: sits on a crate at the ice hole, yanking up flopping fish
ACTS.fishCrate = {
  update(rec, dt, t) {
    const e = rec.e, st = rec.st, h = FINN.hole;
    if (!st.there) { e.crateSit = false; if (goTo(rec, FINN.x, FINN.z, 2.2)) { st.there = true; st.biteT = rnd(5, 10); } return; }
    e.busy = true; e.target = null; face(e, h.x, h.z, dt);
    if (!(e.reactT > 0) && !(e.mirrorT > 0) && st.fish === undefined) sit(e);
    e.crateSit = e.action === 'sit';
    const rod = attach(rec, 'rod', rodProp());
    e.vpose = 'fish';
    if (!st.line) {
      st.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), propMat.line);
      st.bob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), propMat.bobber);
      W.group.add(st.line, st.bob);
    }
    st.biteT -= dt;
    let bobY = h.y + 0.04 + Math.sin(t * 2.3) * 0.015;
    if (st.biteT < 0.9 && st.biteT > 0) bobY -= 0.08 + Math.sin(t * 30) * 0.05; // nibble!
    if (st.biteT <= 0 && st.fish === undefined) {
      // YANK
      e.yankT = 0.5; st.fish = fishProp(); W.group.add(st.fish); st.ft = 0;
      const side = { x: Math.cos(e.rotY), z: -Math.sin(e.rotY) };
      st.land = { x: e.x + side.x * 1.1, z: e.z + side.z * 1.1 };
      if (near(e, 30)) { G.bursts.emit(new THREE.Vector3(h.x, h.y + 0.2, h.z), { count: 26, colors: [0xffffff, 0x9fdcff], speed: 3, up: 4, life: 0.9 }); Audio.sfx('splash'); }
    }
    if (st.fish) {
      st.ft += dt;
      const k = Math.min(1, st.ft / 0.7);
      const gy = -3;
      if (k < 1) st.fish.position.set(lerp(h.x, st.land.x, k), lerp(h.y, gy, k) + Math.sin(k * Math.PI) * 2.2, lerp(h.z, st.land.z, k));
      else {
        // flop flop flop
        const f = st.ft - 0.7;
        st.fish.position.set(st.land.x, gy + 0.12 + Math.abs(Math.sin(f * 9)) * 0.25, st.land.z);
        st.fish.rotation.set(0, f * 2, Math.PI / 2 + Math.sin(f * 14) * 0.6);
        if (!st.cheered) { st.cheered = true; stand(e); e.crateSit = false; G.act(e, 'cheer'); G.emote(e, pick(['🐟', '🎉', '!'])); talk(e, ['WHOPPER! 🐟', 'Into the bucket you go!', 'Hah! Another one!'], 0.8, 24); if (near(e, 25)) Audio.sfx('plop'); }
      }
      st.fish.rotation.x += k < 1 ? dt * 12 : 0;
      if (st.ft > 3.4) {
        if (near(e, 30)) G.bursts.emit(st.fish.position.clone(), { count: 10, colors: [0x9fdcff, 0xffffff], speed: 1.5, up: 2, life: 0.6 });
        st.fish.parent && st.fish.parent.remove(st.fish); st.fish = undefined; st.cheered = false; st.biteT = rnd(9, 16);
      }
    }
    // fishing line from the rod tip to the bobber
    const tip = rod.userData.tip.getWorldPosition(_tip);
    const bob = st.fish && st.ft < 0.5 ? st.fish.position : _bob.set(h.x + 0.15, bobY, h.z);
    st.bob.position.copy(bob);
    const pos = st.line.geometry.attributes.position; pos.setXYZ(0, tip.x, tip.y, tip.z); pos.setXYZ(1, bob.x, bob.y, bob.z); pos.needsUpdate = true;
    st.line.geometry.computeBoundingSphere();
  },
  exit(rec) {
    const st = rec.st, e = rec.e;
    [st.line, st.bob, st.fish].forEach(o => o && o.parent && o.parent.remove(o));
    detach(rec, 'rod'); stand(e); e.crateSit = false; e.vpose = null; e.busy = false;
  }
};

// Scout Kira & Cadet Bruno: guard the ramparts, practice on the Blitz targets between rounds
ACTS.guard = {
  update(rec, dt, t) {
    const e = rec.e, st = rec.st, g = GUARD[rec.name];
    if (!st.there) { if (goTo(rec, g.x, g.z, 2.4)) { st.there = true; st.shotT = rnd(2, 5); } return; }
    e.busy = true; e.target = null;
    const bz = G.bz || {};
    if (bz.state === 'run' || bz.state === 'count') {
      // a player round is on: watch and cheer
      const pad = W.blitz && W.blitz.pad; if (pad) face(e, pad.x, pad.z, dt);
      st.cheerT = (st.cheerT || rnd(2, 5)) - dt;
      if (st.cheerT <= 0) { st.cheerT = rnd(3, 6); G.act(e, 'cheer'); if (Math.random() < 0.4) talk(e, ['Go go go! ❄️', 'Nice arm!', 'Hit the gold ones!'], 1, 30); }
      return;
    }
    // scan the horizon, then take a practice shot
    face(e, BLITZ_BOARD.x, BLITZ_BOARD.z, dt, 2);
    e.hyScan = Math.sin(t * 0.7 + e.seed) * 0.6;
    st.shotT -= dt;
    if (st.shotT <= 0 && !(e.reactT > 0)) {
      st.shotT = rnd(3.5, 6.5);
      const pops = (W.targets || []).filter(o => o.kind === 'pop');
      const aim = Math.random() < 0.6 || !pops.length ? BLITZ_BOARD : pick(pops).pos;
      G.throwSnowball(e, aim.x + rnd(-0.8, 0.8), (aim === BLITZ_BOARD ? aim.y : 5.3) + rnd(-0.3, 0.4), aim.z + rnd(-0.6, 0.6));
      if (Math.random() < 0.3) setTimeout(() => talk(e, ['Bullseye! 🎯', 'Missed by a whisker!', 'Practice, practice…', 'Did you see that one?'], 1, 30), 900);
    }
  },
  exit(rec) { rec.e.busy = false; rec.e.hyScan = 0; }
};

// sunset stroll around the plaza as the lanterns flick on (fort guards walk the trail into town first)
ACTS.stroll = {
  update(rec, dt, t) {
    const e = rec.e, st = rec.st;
    if (e.x < -16 && !st.inTown) { const path = e.x < -66 ? [...GUARD[rec.name] ? GUARD[rec.name].out : [], ...TRAIL_TO_TOWN] : TRAIL_TO_TOWN; if (followPath(rec, path, 2.6)) st.inTown = true; return; }
    st.inTown = true;
    if (st.i === undefined) { st.i = Math.floor(Math.random() * STROLL.length); st.wait = 0; }
    if (st.wait > 0) { st.wait -= dt; e.target = null; e.hpT = st.look ? -0.4 : 0; return; }
    const [x, z] = STROLL[st.i];
    if (goTo(rec, x, z, 1.9)) {
      st.wait = rnd(2, 4); st.look = Math.random() < 0.5; st.i = (st.i + (rec.name.length % 2 ? 1 : STROLL.length - 1)) % STROLL.length;
      talk(e, ['The lanterns are coming on ✨', 'What a sunset… 🌅', 'Smell that cocoa from the café?', 'Pink snow! I love sunsets.'], 0.3);
    }
  },
  exit(rec) { rec.e.hpT = 0; }
};

// huddles: around the town fire pit (warming flippers, shivering) or under the big tree admiring the aurora
function huddle(center, r, warm) {
  return {
    update(rec, dt, t) {
      const e = rec.e, st = rec.st;
      if (!st.spot) st.spot = ring(center, RING_IDX[rec.name] ?? 3, 5, r);
      if (!st.there) {
        const path = e.z > 30 && !st.pathDone ? HARBOR_TO_TOWN : (e.x < -16 && !st.pathDone ? TRAIL_TO_TOWN : null);
        if (path) { if (followPath(rec, path, 2.6)) { st.pathDone = true; delete st.pi; } return; }
        if (goTo(rec, st.spot.x, st.spot.z, 2.4)) st.there = true; return;
      }
      e.busy = true; e.target = null; face(e, center.x, center.z, dt);
      const night = G.atmos === 'night';
      st.lookT = (st.lookT ?? rnd(3, 8)) - dt;
      if (st.lookT <= 0) { st.up = !st.up; st.lookT = st.up ? rnd(2, 4) : rnd(4, 9); if (st.up && night) talk(e, ['Look at the aurora! ✨', 'So many stars tonight…', 'Ooooh, green ribbons!'], 0.4); }
      e.hpT = st.up && night ? -0.55 : 0;
      e.pose = warm && !st.up ? 'warm' : null;
      e.shiver = !warm && night;
      if (!warm && st.up && night && Math.random() < dt * 0.15) G.emote(e, '✨');
    },
    exit(rec) { rec.e.pose = null; rec.e.shiver = false; rec.e.hpT = 0; rec.e.busy = false; }
  };
}
ACTS.huddleFire = huddle(FIRE, 1.9, true);
ACTS.huddleTree = huddle(TREE, 6.2, false);

// walking into the café for the evening
ACTS.indoors = {
  update(rec, dt) {
    const e = rec.e, st = rec.st, d = W.cafeDoor;
    if (!st.path) {
      st.path = [];
      if (e.x < -66) st.path.push(...(GUARD[rec.name] ? GUARD[rec.name].out : []));
      if (e.x < -16) st.path.push(...TRAIL_TO_TOWN);
      st.path.push([d.x + 0.9, d.z + 1.4], [d.x + 0.2, d.z + 0.3]);
    }
    if (followPath(rec, st.path, 2.5)) {
      if (near(e, 22)) Audio.sfx('door');
      G.removeNPC(W, e); toLodge(rec, false);
    }
  },
  exit() {}
};

// in the café: find a spot (chair, hearth, counter, window), sip cocoa, chat
ACTS.guest = {
  update(rec, dt, t) {
    const e = rec.e, st = rec.st;
    if (!st.spot) st.spot = claimSpot(rec);
    const s = st.spot;
    if (!st.there) { stand(e); if (goTo(rec, s.x, s.z, 2.1)) st.there = true; return; }
    e.busy = true; e.target = null;
    if (s.type === 'chair') { e.rotY = s.ref.ry; e.x = s.x; e.z = s.z; e.vx = e.vz = 0; if (!(e.reactT > 0) && !(e.mirrorT > 0)) sit(e); e.seatRef = s.ref; }
    else face(e, s.type === 'warm' ? L.hearth.x : s.x, s.type === 'warm' ? L.hearth.z : s.z + 3, dt);
    e.pose = s.type === 'warm' && !st.sipping ? 'warm' : null;
    sipCycle(rec, dt);
    st.chatT = (st.chatT ?? rnd(6, 14)) - dt;
    if (st.chatT <= 0) { st.chatT = rnd(12, 24); talk(e, ['Cheers! ☕', 'Nothing beats this fire.', 'What a day!', 'Mmm, marshmallows…', 'Did you see the aurora?'], 0.5, 14); }
  },
  exit(rec) { releaseSpot(rec); detach(rec, 'mug'); rec.e.pose = null; rec.e.vpose = null; stand(rec.e); rec.e.busy = false; }
};
// leaving the café again
ACTS.leave = {
  update(rec) {
    const e = rec.e; stand(e);
    if (goTo(rec, LODGE_DOOR.x, LODGE_DOOR.z, 2.4)) { if (near(e, 12)) Audio.sfx('door'); G.removeNPC(L, e); toWorld(rec); }
  },
  exit() {}
};

// sip from a mug every few seconds (shared by guests + regulars)
function sipCycle(rec, dt) {
  const e = rec.e, st = rec.st;
  attach(rec, 'mug', mugProp());
  e.vpose = 'sip';
  st.sipT = (st.sipT ?? rnd(2, 5)) - dt;
  if (st.sipT <= 0) { st.sipping = !st.sipping; st.sipT = st.sipping ? 1.3 : rnd(3, 7); }
  e.sipK = lerp(e.sipK || 0, st.sipping ? 1 : 0, Math.min(1, dt * 5));
  const m = rec.props.mug; if (m && m.userData.steam && near(e, 18)) m.userData.steam.update(dt, clock);
}

// Barista Hazel: wiping mugs, steaming milk, chatting with customers
ACTS.barista = {
  update(rec, dt, t) {
    const e = rec.e, st = rec.st;
    if (st.i === undefined) { st.i = 1; st.task = 'wipe'; st.t = rnd(4, 7); }
    if (st.serving) {
      st.serving.t -= dt; e.target = null; face(e, st.serving.who.x, st.serving.who.z, dt);
      if (!st.serving.said && st.serving.t < 2.4) { st.serving.said = true; G.say(e, pick(['Coming right up!', 'One moment, dear!', 'Extra marshmallows? You got it.'])); }
      if (st.serving.t <= 0) { st.serving.done = true; st.serving = null; }
      return;
    }
    const sp = HAZEL_STATIONS[st.i];
    if (!goTo(rec, sp.x, sp.z, 1.6)) { detach(rec, 'rag'); return; }
    e.busy = true; face(e, sp.x - 3, sp.z, dt);
    st.t -= dt;
    if (st.task === 'wipe') { attach(rec, 'mug', mugProp(false)); attach(rec, 'rag', ragProp(), 0); e.vpose = 'wipe'; }
    else { detach(rec, 'rag'); e.vpose = 'sip'; e.sipK = 0.4; }
    if (st.task === 'steam') {
      if (!st.steam) { st.steam = new Riser({ count: 24, origin: new THREE.Vector3(sp.x - 1.0, 1.3, sp.z), color: 0xffffff, size: 0.3, life: 1.4, rise: 0.8, spread: 0.12, opacity: 0.55, drift: 0.1 }); L.group.add(st.steam.points); }
      st.steam.points.position.set(0, 0, 0); st.steam.update(dt, clock); st.steam.points.visible = true;
      if (Math.random() < dt * 1.5 && G.currentId === 'lodge') Audio.sfx('sizzle');
    } else if (st.steam) st.steam.points.visible = false;
    if (st.t <= 0) {
      st.task = pick(['wipe', 'wipe', 'steam', 'idle']); st.t = rnd(4, 8); st.i = Math.floor(Math.random() * HAZEL_STATIONS.length);
      if (st.steam) { st.steam.points.parent && st.steam.points.parent.remove(st.steam.points); st.steam = null; }
      if (Math.random() < 0.3) talk(e, ['*hums a carol*', 'Who wants cocoa? ☕', 'Fresh batch of marshmallows!'], 1, 14);
    }
  },
  exit(rec) { detach(rec, 'mug'); detach(rec, 'rag'); }
};
function hazelServe(who) { const h = V['Barista Hazel']; if (!h || !h.e || !inRoom(L, h.e)) return null; const s = { who, t: 3.4, said: false, done: false }; h.st.serving = s; return s; }

// café regulars: sit (sip / read), sometimes walk up to the counter to order, then pick a seat
ACTS.cozy = {
  update(rec, dt, t) {
    const e = rec.e, st = rec.st;
    if (!st.phase) { st.phase = 'seat'; st.orderT = rnd(35, 70); st.read = rec.name === 'Maple'; }
    if (st.phase === 'seat') {
      if (!st.spot) st.spot = claimSpot(rec, true);
      const s = st.spot;
      if (!st.there) { stand(e); detach(rec, 'book'); if (goTo(rec, s.x, s.z, 1.8)) st.there = true; return; }
      e.busy = true; e.target = null;
      if (s.type === 'chair') { e.rotY = s.ref.ry; e.x = s.x; e.z = s.z; e.vx = e.vz = 0; e.seatRef = s.ref; if (!(e.reactT > 0) && !(e.mirrorT > 0)) sit(e); }
      st.swapT = (st.swapT ?? rnd(14, 26)) - dt;
      if (st.swapT <= 0) { st.swapT = rnd(14, 26); st.read = !st.read; }
      if (st.read) { detach(rec, 'mug'); attach(rec, 'book', bookProp()); e.vpose = 'read'; e.hpT = 0.3; if (Math.random() < dt * 0.05) G.emote(e, pick(['📖', '😮', '😊'])); }
      else { detach(rec, 'book'); e.hpT = 0; sipCycle(rec, dt); }
      st.orderT -= dt;
      if (st.orderT <= 0) { st.phase = 'order'; releaseSpot(rec); stand(e); detach(rec, 'book'); detach(rec, 'mug'); e.vpose = null; e.hpT = 0; st.there = false; }
    } else if (st.phase === 'order') {
      const os = ORDER_SPOTS[rec.name] || ORDER_SPOTS.other;
      if (!goTo(rec, os.x, os.z, 1.8)) return;
      face(e, e.x - 0.4, e.z - 3, dt);
      if (!st.serve) { G.say(e, pick(ORDERS)); st.serve = hazelServe(e) || { done: false, t: 3, solo: true }; }
      if (st.serve.solo) { st.serve.t -= dt; if (st.serve.t <= 0) st.serve.done = true; }
      if (st.serve.done) { st.serve = null; st.phase = 'seat'; st.spot = null; st.there = false; st.read = false; st.orderT = rnd(45, 80); attach(rec, 'mug', mugProp()); if (Math.random() < 0.5) G.emote(e, '😋'); }
    }
  },
  exit(rec) { releaseSpot(rec); detachAll(rec); rec.e.vpose = null; stand(rec.e); }
};

// café spots: free chairs first (unless the player is sitting there), then hearth / counter / window
function chairSpots() { return (L.chairs || []).map(c => ({ type: 'chair', x: c.x, z: c.z, ref: c })); }
function spotFree(s, rec) {
  const same = p => p && p.x === s.x && p.z === s.z;
  const taken = Object.values(V).some(o => o !== rec && ((o.st && same(o.st.spot)) || same(o.pendingSpot)));
  const playerThere = G.currentId === 'lodge' && Math.hypot(G.player.x - s.x, G.player.z - s.z) < 1.3;
  return !taken && !playerThere;
}
function claimSpot(rec, chairsFirst) {
  const all = [...chairSpots(), ...GUEST_SPOTS];
  const prefer = chairsFirst ? all.filter(s => s.type === 'chair' && (!rec.lastSpot || s.x !== rec.lastSpot.x)) : [];
  const free = [...prefer, ...all].filter(s => spotFree(s, rec));
  const s = (chairsFirst ? free[0] : pick(free.slice(0, 6))) || { type: 'window', x: rnd(-3, 5), z: rnd(2, 5) };
  rec.lastSpot = s;
  return s;
}
function releaseSpot(rec) { if (rec.st) rec.st.spot = null; rec.e.seatRef = null; }

// ------------------------------------------------------------------ moving between the valley and the café
function anchorFor(rec, plan) {
  const n = rec.name;
  switch (plan) {
    case 'snowball': return SB[n];
    case 'patrol': return { x: MAYOR_LOOP[0][0], z: MAYOR_LOOP[0][1] };
    case 'sketch': return MINA;
    case 'play': return TOBY;
    case 'pace': case 'paceLantern': return PIER_A;
    case 'fishCrate': return FINN;
    case 'guard': return GUARD[n];
    case 'stroll': return { x: STROLL[0][0], z: STROLL[0][1] };
    case 'huddleFire': return ring(FIRE, RING_IDX[n] ?? 3, 5, 1.9);
    case 'huddleTree': return ring(TREE, RING_IDX[n] ?? 3, 5, 6.2);
  }
  return null;
}
function toLodge(rec, walkIn) {
  const e = rec.e;
  setPlan(rec, null);
  if (!L) { rec.limbo = true; return; } // café not built yet: they'll be there when it is
  rec.limbo = false;
  if (walkIn) { e.x = LODGE_DOOR.x; e.z = LODGE_DOOR.z; }
  else { const s = claimSpot(rec); e.x = s.x; e.z = s.z; rec.pendingSpot = s; }
  e.y = 0; e.vx = e.vz = 0; e.target = null; G.addNPC(L, e);
  addLodgeTalk(e);
}
function toWorld(rec, instant) {
  const e = rec.e;
  setPlan(rec, null);
  const want = planFor(rec, true);
  if (G.currentId === 'world' && !instant) { const d = W.cafeDoor; e.x = d.x + 0.4; e.z = d.z + 0.9; }
  else { const a = anchorFor(rec, want) || { x: 0, z: 4 }; e.x = a.x; e.z = a.z; }
  e.y = 20; e.vx = e.vz = 0; e.target = null; G.addNPC(W, e);
}
function addLodgeTalk(e) {
  if (e.lodgeTalk || !L) return;
  e.lodgeTalk = true;
  L.interactables.push({
    get x() { return e.x; }, get z() { return e.z; }, get y() { return e.y; }, r: 2.3, h: 2.9 * ((e.def && e.def.scale) || 1),
    label: `Chat with ${e.name}`, when: () => G.currentId === 'lodge' && G.npcs.includes(e),
    fn: () => { e.questHold = 2.5; e.waveT = 1.4; G.say(e, pick([...(CAST[e.name].greet || []), 'Cozy in here, isn\'t it?', 'Have you tried the chai?'])); }
  });
}

// what should this villager be doing right now?
function planFor(rec, outside) {
  const c = CAST[rec.name];
  if (c.all) return c.all;
  const want = c[G.atmos] || c.afternoon;
  if (!outside && inRoom(L, rec.e)) return want === 'indoors' ? 'guest' : 'leave';
  return want;
}
function setPlan(rec, plan) {
  if (rec.plan === plan) return;
  const old = ACTS[rec.plan];
  if (old && old.exit) old.exit(rec);
  if (rec.e) { rec.e.target = null; rec.e.busy = false; }
  rec.plan = plan; rec.st = {};
  if (plan === 'guest' && rec.pendingSpot) { rec.st.spot = rec.pendingSpot; rec.pendingSpot = null; }
}

// keep every villager in the right room + snap far-away (unseen) ones to where they should be
function syncCast(instant) {
  if (!W) return;
  const curW = G.currentId === 'world', curL = G.currentId === 'lodge';
  for (const rec of Object.values(V)) {
    const e = rec.e, c = CAST[rec.name];
    if (!e || c.all) continue;
    const wantIn = (c[G.atmos] || c.afternoon) === 'indoors';
    const inW = inRoom(W, e), inL = inRoom(L, e);
    if (wantIn) {
      if (inW && (!curW || e.far)) { G.removeNPC(W, e); toLodge(rec, curL && !instant); }
      else if (!inW && !inL && L) toLodge(rec, curL && !instant);
    } else {
      if (inL && !curL) { G.removeNPC(L, e); toWorld(rec, instant); }
      else if (!inL && !inW) toWorld(rec, instant);
      // unseen villagers just appear where their schedule says (cheap distance culling)
      if (inRoom(W, e) && (!curW || e.far)) {
        const a = anchorFor(rec, planFor(rec, true));
        if (a && Math.hypot(e.x - a.x, e.z - a.z) > 4) { setPlan(rec, null); e.x = a.x; e.z = a.z; if (curW) placeOnSupport(e, 60); else e.placed = false; }
      }
    }
  }
}

// ------------------------------------------------------------------ the brain (called by main.js for simulated NPCs)
function villagerBrain(n, dt) {
  const rec = V[n.name];
  if (!rec || rec.e !== n) return false;
  if (n.questHold > 0) return false; // quests.js handles talking pauses
  rec.dt = dt;
  if (n.reactT > 0) { n.reactT -= dt; n.target = null; return true; }
  if (n.mirrorT > 0) { n.mirrorT -= dt; n.target = null; if (n.mirrorT <= 0 && n.action === 'dance') n.action = null; return true; }
  const plan = planFor(rec);
  setPlan(rec, plan);
  const a = ACTS[plan];
  if (a) a.update(rec, dt, clock);
  return true;
}

// ------------------------------------------------------------------ player reactivity
function questGreeting(n) {
  const q = (G.QUESTS || []).find(q => { const s = G.questState(q.id); const st = !s.done && q.steps[s.step]; return st && st.talk === n.name; });
  if (!q) return null;
  const s = G.questState(q.id);
  return s.step === 0 ? pick(['Psst! Got a minute? Press F!', 'Oh! Could you help me with something?']) : 'Any luck? Come talk to me!';
}
function greetLine(n) {
  const p = G.player, s = G.save;
  const q = questGreeting(n); if (q) return q;
  const outfit = [];
  if (s.hat === 'summit') outfit.push('Is that the Summit Crown?! 👑', 'Nice crown, champ!');
  else if (s.hat === 'crown') outfit.push('Nice crown! Very royal 👑');
  else if (s.hat === 'propeller') outfit.push('Does that propeller actually work?');
  if (s.scarf === 'longtail') outfit.push('Ooh, love that golden scarf!');
  if (s.scarf === 'aurora') outfit.push('Your scarf glows like the aurora!');
  if (s.trail) outfit.push('Whoa, your trail sparkles! ✨');
  if (G.carry) outfit.push(G.carry.temp > 40 ? 'Is that cocoa? Lucky! ☕' : 'Drink up before that cools!');
  if (p.ball) outfit.push('That\'s a mighty snowball!');
  if (G.warmth > 0) outfit.push('You look toasty! 🔥');
  if (p.mode === 'slide') outfit.push('Wheee! Nice belly slide!');
  if (outfit.length && Math.random() < 0.7) return pick(outfit);
  const pool = [...(CAST[n.name] ? CAST[n.name].greet : n.lines || [])];
  const z = G.zone;
  if (z === 'trail') pool.push('Watch out for ice on the bridge!');
  if (z === 'harbor') { const c = Object.entries(s.catches || {}).filter(([, v]) => v.total > 0); pool.push(c.length ? `Heard you caught a ${((G.FISH || []).find(f => f.id === c[0][0]) || { name: 'fish' }).name}!` : 'Caught anything big yet? 🎣'); }
  if (z === 'forts') pool.push('Hit the gold targets — 3 points each!');
  if (z === 'lodge') pool.push('Mmm, smell that cocoa!');
  if (G.atmos === 'night' && z !== 'lodge') pool.push('Lovely aurora tonight, isn\'t it?');
  if (G.atmos === 'sunset' && z !== 'lodge') pool.push('What a pretty sunset 🌅');
  pool.push(`Hi, ${p.name}! 👋`);
  return pick(pool);
}
function greeter(t) {
  if (G.mode !== 'play' || !G.started) return;
  const p = G.player;
  for (const n of G.npcs) {
    if (n.far) continue;
    const d = Math.hypot(n.x - p.x, n.z - p.z);
    if (d > 6) n.gNear = false;
    n.greetCD = (n.greetCD || 0) - (t - (n.gLast || t)); n.gLast = t;
    if (d < 5 && !n.gNear) {
      n.gNear = true;
      if (n.greetCD > 0 || n.questHold > 0 || n.chatT > 0 || t - lastGreet < 1.4) continue;
      lastGreet = t; n.greetCD = 28;
      n.waveT = 1.5;
      G.say(n, greetLine(n));
    }
  }
}
function mirror(action) {
  if (!action || !['dance', 'wave', 'cheer'].includes(action)) return;
  const p = G.player;
  G.npcs.filter(n => !n.far && Math.hypot(n.x - p.x, n.z - p.z) < 8 && !(n.questHold > 0)).forEach((n, i) => {
    if ((n.mirrorCD || 0) > clock) return;
    n.mirrorCD = clock + 2;
    setTimeout(() => {
      if (!G.npcs.includes(n)) return;
      n.rotY = Math.atan2(p.x - n.x, p.z - n.z) * 0.6 + n.rotY * 0.4;
      if (action === 'wave') { n.waveT = 1.6; if (Math.random() < 0.5) G.emote(n, '👋'); return; }
      if (n.action === 'sit' || n.crateSit) { n.clapT = 3.2; G.emote(n, '👏'); return; }
      n.mirrorT = action === 'dance' ? 4.2 : 2.2; n.target = null;
      n.action = action; n.actionTimer = n.mirrorT;
      if (i === 0) G.emote(n, action === 'dance' ? '♪' : '🎉');
    }, 200 + i * 260 + Math.random() * 300);
  });
}
function onHit(e, owner, p) {
  if (e.isPlayer) return false;
  kick(e, -0.2);
  if (owner && !owner.isPlayer) {
    // villager vs villager (Barnaby & Pip's game): giggles
    G.emote(e, pick(['❄', '♪', '😆']));
    if (Math.random() < 0.3) setTimeout(() => talk(e, ['Haha! Got me!', 'Lucky shot!', 'Ack! ❄'], 1, 20), 300);
    return true;
  }
  // the player got them: startled hop, shake off the snow, comic bubble… and throw one back
  e.reactT = 1.7; e.target = null;
  if (e.action === 'sit' || e.crateSit) { stand(e); e.crateSit = false; }
  e.vy = 5.2; e.onGround = false;
  setTimeout(() => {
    e.shakeT = 0.7;
    if (G.npcs.includes(e)) G.bursts.emit(new THREE.Vector3(e.x, e.y + 1.5, e.z), { count: 22, colors: [0xffffff, 0xdfefff], speed: 2.6, up: 1.5, life: 0.8 });
  }, 420);
  e.hits = (e.hits || []).filter(h => clock - h < 10); e.hits.push(clock);
  const angry = SNOWBALL_BY[e.name] || (Math.random() < 0.6 ? SNOWBALL_ANGRY : SNOWBALL_LAUGH);
  G.say(e, e.hits.length >= 3 ? 'That\'s it! ❄❄❄' : pick(angry));
  const volley = e.hits.length >= 3 ? 3 : 1;
  for (let k = 0; k < volley; k++) setTimeout(() => {
    if (!G.npcs.includes(e) || !G.started) return;
    const pl = G.player;
    G.throwSnowball(e, pl.x + pl.vx * 0.45 + rnd(-0.3, 0.3), pl.y + 0.9, pl.z + pl.vz * 0.45 + rnd(-0.3, 0.3));
  }, 950 + k * 420);
  return true;
}

// ------------------------------------------------------------------ poses (props, overlays, head look)
function pose(e, dt, t) {
  if (e.isPlayer) return;
  const P = e.P, R = P.flippers[1], Lf = P.flippers[0];
  R.rotation.y = Lf.rotation.y = 0;
  if (e.laterEmote) { e.laterEmote.t -= dt; if (e.laterEmote.t <= 0) { G.emote(e, e.laterEmote.em); e.laterEmote = null; } }
  if (e.duckDelay > 0) { e.duckDelay -= dt; if (e.duckDelay <= 0) e.duckT = 0.7; }
  switch (e.vpose) {
    case 'sketch': R.rotation.x = -1.3 + (e.drawing ? Math.sin(t * 7) * 0.12 : 0); R.rotation.z = -0.3 + (e.drawing ? Math.sin(t * 4.3) * 0.12 : 0); break;
    case 'spyglass': R.rotation.set(0, 1.2, 4.0); break;
    case 'sip': { const s = e.sipK || 0; R.rotation.x = -0.75 - s * 0.85; R.rotation.z = -0.35 - s * 0.45; break; }
    case 'read': R.rotation.x = Lf.rotation.x = -1.05; R.rotation.z = -0.55; Lf.rotation.z = 0.55; break;
    case 'wipe': R.rotation.x = -0.95; R.rotation.z = -0.4; Lf.rotation.x = -1.05 + Math.sin(t * 7) * 0.15; Lf.rotation.z = 0.45 + Math.cos(t * 7) * 0.18; break;
    case 'fish': {
      if (e.yankT > 0) e.yankT -= dt;
      const y = e.yankT > 0 ? Math.sin((0.5 - e.yankT) / 0.5 * Math.PI) : 0;
      R.rotation.x = -0.55 - y * 1.4; R.rotation.z = -0.25; break;
    }
  }
  if (e.lanternOn) { Lf.rotation.x = -0.45; Lf.rotation.z = 0.25; }
  // overlays
  if (e.waveT > 0) { e.waveT -= dt; R.rotation.z = 2.4 + Math.sin(t * 13) * 0.35; R.rotation.x = 0; }
  if (e.clapT > 0) { e.clapT -= dt; const c = Math.abs(Math.sin(t * 10)); R.rotation.x = Lf.rotation.x = -1.25; R.rotation.z = -0.15 - c * 0.5; Lf.rotation.z = 0.15 + c * 0.5; }
  if (e.duckT > 0) { e.duckT -= dt; const k = Math.sin(Math.min(1, e.duckT / 0.7) * Math.PI); P.bodyPivot.scale.y *= 1 - k * 0.32; P.bodyPivot.scale.x *= 1 + k * 0.12; P.bodyPivot.scale.z *= 1 + k * 0.12; }
  if (e.shakeT > 0) { e.shakeT -= dt; const k = Math.min(1, e.shakeT * 2); P.bodyPivot.rotation.z += Math.sin(t * 40) * 0.2 * k; P.bodyPivot.rotation.y += Math.sin(t * 33) * 0.15 * k; }
  if (e.shiver) P.bodyPivot.rotation.z += Math.sin(t * 47) * 0.025;
  if (e.crateSit && e.action === 'sit') P.bodyPivot.position.y += 0.42;
  if (e.seatRef && e.seatRef.rocking && e.action === 'sit') P.bodyPivot.rotation.x = Math.sin(t * 1.4) * 0.06 - 0.05;
  // head: pitch (look up at the tree / aurora, down at a book) + turn toward a nearby player
  e.hp = lerp(e.hp || 0, (e.hpT || 0) - (e.vpose === 'sip' ? (e.sipK || 0) * 0.25 : 0), Math.min(1, dt * 3));
  P.head.rotation.x = e.hp;
  const pl = G.player, d = Math.hypot(pl.x - e.x, pl.z - e.z);
  e.lookK = lerp(e.lookK || 0, d < 6 && G.mode === 'play' && e.vpose !== 'spyglass' ? 1 : 0, Math.min(1, dt * 4));
  if (e.lookK > 0.01) {
    const rel = clamp(wrap(Math.atan2(pl.x - e.x, pl.z - e.z) - e.rotY), -1.1, 1.1);
    P.head.rotation.y = lerp(P.head.rotation.y, rel, e.lookK);
  } else if (e.hyScan) P.head.rotation.y = e.hyScan;
}

// ------------------------------------------------------------------ init
export function init() {
  const setup = ctx => {
    if (!ctx) return;
    if (ctx.id === 'world' && !W) {
      W = ctx;
      ctx.npcs.forEach(n => { if (CAST[n.name]) V[n.name] = { name: n.name, e: n, plan: null, st: {}, props: {} }; });
      // set pieces: Mina's easel, Finn's crate + bucket
      const easel = easelProp();
      easel.position.set(MINA.x, terrainHeight(MINA.x, MINA.z - 1.1), MINA.z - 1.1); ctx.group.add(easel);
      ctx.colliders.push({ x: MINA.x, z: MINA.z - 1.1, r: 0.45 });
      const crate = crateProp(); const ang = Math.atan2(FINN.x - FINN.hole.x, FINN.z - FINN.hole.z);
      crate.position.set(FINN.x + Math.sin(ang) * 0.18, -3, FINN.z + Math.cos(ang) * 0.18); crate.rotation.y = ang; ctx.group.add(crate);
      // packed-snow rampart steps inside each fort so the guards can see over the wall
      Object.values(GUARD).forEach(g => {
        const gy = terrainHeight(g.x, g.z), top = gy + 0.34;
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 3.0), MB.snow);
        step.position.set(g.x, top - 0.25, g.z); step.castShadow = step.receiveShadow = true; ctx.group.add(step);
        ctx.platforms.push({ x: g.x, z: g.z, hw: 0.75, hd: 1.5, rot: 0, top, bottom: gy - 0.3 });
      });
      W.cafeDoor = W.cafeDoor || { x: -11, z: -9.7 };
    }
    if (ctx.id === 'lodge' && !L) {
      L = ctx;
      ctx.npcs.forEach(n => { if (CAST[n.name]) V[n.name] = { name: n.name, e: n, plan: null, st: {}, props: {} }; });
      // villagers who went inside before the café was ever opened
      Object.values(V).forEach(rec => { if (rec.limbo) toLodge(rec, false); });
    }
  };
  setup(G.current);
  hook('onRoomBuilt', setup);
  hook('onEnterRoom', () => { syncCast(true); });
  // villagers take over from the routine brain (quest NPCs + Skipper/Juniper keep theirs)
  const prev = G.npcBrain;
  G.npcBrain = (n, dt) => villagerBrain(n, dt) || (prev ? prev(n, dt) : false);
  hook('poseHook', pose);
  hook('onSnowballHit', onHit);
  hook('onPlayerAct', a => { mirror(a); return false; });
  hook('onAtmos', name => {
    // a villager or two remarks on the change
    const near = G.npcs.filter(n => !n.far && Math.hypot(n.x - G.player.x, n.z - G.player.z) < 22);
    if (near.length) setTimeout(() => { const n = pick(near); if (G.npcs.includes(n)) G.say(n, name === 'sunset' ? pick(['Oh! The lanterns are on ✨', 'Sunset already? Cocoa time!']) : name === 'night' ? pick(['Look — the aurora! ✨', 'Brr, off to the café!']) : pick(['Good afternoon, everyone!', 'Back to work!'])); }, 700);
    return false;
  });
  G.systems.push({
    update(dt, t) {
      clock = t;
      syncCast();
      greeter(t);
    }
  });
  G.villagers = { V, CAST, planFor, syncCast };
}
