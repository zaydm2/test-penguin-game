// The living world: NPC daily routines (fishing, warming flippers at the fire, watching Blitz,
// skating, dancing by the tree), four multi-step quests, sittable benches/chairs and kickable
// pinecones + snowballs in the Town Square.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, hook } from './state.js';
import { Audio } from './audio.js';
import { MB } from './materials.js';
import { groundAt, resolveCollisions } from './physics.js';

const TREE = { x: 0, z: -6 }, POND = { x: 11, z: 7, r: 3.2 }, BLITZ = { x: -84, z: 4.5 };
const rnd = (a, b) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ NPC routines
// (the main cast's activities + day/night schedules are in villagers.js)
const ROUTINES = {
  'Skipper': ['fish', 'fish', 'wander'],
  'Juniper': ['pondside']
};
const ROUTINE_LINES = {
  warm: ['Ahh, toasty flippers 🔥', 'Nothing beats a crackling fire.', 'Pull up a log!'],
  fish: ['Shh… they\'re biting 🎣', 'Caught one THIS big yesterday.', 'Patience is the best bait.'],
  watch: ['Go go go! ❄️', 'Ooh, nice throw!', 'Hit the gold ones!'],
  skate: ['Wheee! ⛸️', 'Watch me spin!'],
  tree: ['Dance with me by the tree! 💃', 'The lights dance when we do ✨'],
  sit: ['Lovely view from here.', '*happy sigh*']
};
const rodGeo = new THREE.LatheGeometry([new THREE.Vector2(0.03, 0), new THREE.Vector2(0.025, 0.3), new THREE.Vector2(0.008, 1.5), new THREE.Vector2(0, 1.52)], 6);
const rodMat = new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.6 });
function addRod(n) {
  if (n.rod) return;
  n.rod = new THREE.Group();
  const pole = new THREE.Mesh(rodGeo, rodMat); n.rod.add(pole);
  const ln = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.6, 3), new THREE.MeshBasicMaterial({ color: 0xf5f0e0 }));
  ln.position.set(0, 1.5, 0.4); ln.rotation.x = 0.9; n.rod.add(ln);
  n.rod.rotation.x = 1.0; n.rod.position.set(0.05, -0.45, 0.1);
  n.P.flippers[1].add(n.rod);
}
function removeRod(n) { if (n.rod) { n.rod.parent && n.rod.parent.remove(n.rod); n.rod = null; } }

function pickSpot(n, kind, ctx) {
  const k = (n.seed * 7) % 6.28;
  if (kind === 'warm' && ctx.firePits && ctx.firePits.length) {
    const f = ctx.firePits[0].pos; const a = k;
    return { x: f.x + Math.cos(a) * 1.9, z: f.z + Math.sin(a) * 1.9, face: { x: f.x, z: f.z } };
  }
  if (kind === 'sit' && ctx.benches && ctx.benches.length) {
    const b = ctx.benches[Math.floor(n.seed) % ctx.benches.length];
    if (G.npcs.some(o => o !== n && o.routine && o.routine.spot && o.routine.spot.bench === b)) return null;
    return { x: b.x + Math.sin(b.ry) * 0.35, z: b.z + Math.cos(b.ry) * 0.35, rot: b.ry, bench: b };
  }
  if (kind === 'fish' && ctx.fishSpots) {
    const sp = n.name === 'Drift' ? ctx.fishSpots[3] : ctx.fishSpots[0];
    if (!sp) return null;
    const dx = sp.at.x - sp.water.x, dz = sp.at.z - sp.water.z, d = Math.hypot(dx, dz) || 1;
    const off = n.name === 'Drift' ? 0.2 : 1.35;
    return { x: sp.water.x + dx / d * (d > 0.5 ? d : off) + (n.name === 'Drift' ? 0.8 : 0), z: sp.water.z + dz / d * (d > 0.5 ? d : off), face: { x: sp.water.x, z: sp.water.z } };
  }
  if (kind === 'watch') { const a = 1.2 + k * 0.3; return { x: BLITZ.x + Math.cos(a) * 7.5, z: BLITZ.z + Math.sin(a) * 7.5, face: BLITZ }; }
  if (kind === 'tree') { const a = k; return { x: TREE.x + Math.cos(a) * 6.5, z: TREE.z + Math.sin(a) * 6.5, face: TREE }; }
  if (kind === 'skate' || kind === 'pondside') return { x: POND.x + 3.8, z: POND.z + 3.2, face: POND };
  return null;
}
function nextActivity(n, ctx) {
  const r = n.routine;
  removeRod(n); n.pose = null; n.speed = null;
  if (n.action === 'sit' || n.action === 'dance') n.action = null;
  r.i = (r.i + 1) % r.list.length;
  r.kind = r.list[r.i];
  r.t = rnd(35, 70); r.phase = 'go'; r.goT = 0;
  r.spot = r.kind === 'wander' ? null : pickSpot(n, r.kind, ctx);
}
function brain(n, dt) {
  const r = n.routine;
  if (!r || n.questHold > 0) { if (n.questHold > 0) { n.questHold -= dt; n.target = null; return true; } return false; }
  r.t -= dt;
  if (r.t <= 0) nextActivity(n, G.current);
  if (!r.spot) return false; // plain wandering (main.js default brain)
  if (r.phase === 'go') {
    r.goT += dt;
    if (r.kind === 'skate') { r.phase = 'do'; return true; }
    n.target = { x: r.spot.x, z: r.spot.z };
    if (Math.hypot(n.x - r.spot.x, n.z - r.spot.z) < 0.5) {
      r.phase = 'do'; n.target = null; r.lineT = rnd(4, 12);
      if (r.kind === 'sit') { G.act(n, 'sit'); n.actionTimer = 999; n.rotY = r.spot.rot; }
      if (r.kind === 'fish') addRod(n);
      if (r.kind === 'warm') n.pose = 'warm';
      if (r.kind === 'tree') { G.act(n, 'dance'); n.actionTimer = 999; }
    } else if (r.goT > 30) { r.spot = null; } // stuck: wander instead
    return true;
  }
  // doing it
  if (r.spot.face) { const tr = Math.atan2(r.spot.face.x - n.x, r.spot.face.z - n.z); n.rotY += Math.atan2(Math.sin(tr - n.rotY), Math.cos(tr - n.rotY)) * Math.min(1, dt * 4); }
  r.lineT -= dt;
  const nearPlayer = Math.hypot(n.x - G.player.x, n.z - G.player.z) < 18;
  if (r.lineT <= 0) {
    r.lineT = rnd(9, 18);
    const lines = ROUTINE_LINES[r.kind];
    if (lines && nearPlayer && Math.random() < 0.6) G.say(n, lines[Math.floor(Math.random() * lines.length)]);
    if (r.kind === 'fish' && Math.random() < 0.5) { G.emote(n, ['🐟', '🦀', '🥾', '🐠'][Math.floor(Math.random() * 4)]); G.act(n, 'cheer'); }
    if (r.kind === 'watch' && G.bz && G.bz.state === 'run') G.act(n, 'cheer');
  }
  if (r.kind === 'skate') { // loop around the pond, sliding on the ice
    n.speed = 3.6;
    const a = Math.atan2(n.z - POND.z, n.x - POND.x) + 0.6;
    n.target = { x: POND.x + Math.cos(a) * POND.r, z: POND.z + Math.sin(a) * POND.r };
  }
  if (r.kind === 'tree' && n.action !== 'dance') { G.act(n, 'dance'); n.actionTimer = 999; }
  return true;
}
// NPC + player poses that animatePenguin doesn't know about
function pose(e, dt, t) {
  if (e.pose === 'warm') { // flippers held out toward the fire, rubbing
    e.P.flippers.forEach((f, i) => { f.rotation.x = -1.15 + Math.sin(t * 9 + i * 3) * 0.08; f.rotation.z = (i ? -1 : 1) * (0.55 + Math.sin(t * 9 + i) * 0.06); });
  }
  if (e.isPlayer && e.rocking) {
    if (e.action !== 'sit') e.rocking = false;
    else e.P.bodyPivot.rotation.x = Math.sin(t * 1.4) * 0.06 - 0.05;
  }
  if (e.rod && !e.isPlayer) e.rod.rotation.x = 1.0 + Math.sin(t * 1.3 + e.seed) * 0.05;
}

// ------------------------------------------------------------------ quests
export const QUESTS = [
  {
    id: 'keeper', name: 'Cocoa for the Keeper', giver: 'Captain Barnacle', icon: '☕', reward: 60,
    blurb: 'The Lighthouse Keeper\'s cocoa went cold hours ago.',
    steps: [
      { talk: 'Captain Barnacle', text: 'Talk to Captain Barnacle, the Lighthouse Keeper, on the pier', lines: ['Ahoy there, little one.', 'My cocoa froze solid while I trimmed the lamp…', 'Could you fetch me a Hot Cocoa with marshmallows from the café? Hurry, before it cools!'] },
      { text: 'Brew a 🍫 Hot Cocoa + ☁️ Marshmallows to go at the Cocoa Café', check: () => G.carry && G.carry.kind === 'cocoa' && G.carry.recipe.tops.includes('marsh') },
      { talk: 'Captain Barnacle', text: 'Deliver it to the Keeper while it\'s still hot!', need: () => G.carry && G.carry.kind === 'cocoa' && G.carry.recipe.tops.includes('marsh'), failLine: 'Hmm, no cocoa? Brew one with marshmallows at the café, quick as you can!', regress: 1, lines: ['*sip* … Oh, that\'s the stuff! ☕', 'Warm as a lighthouse lamp. Thank you, friend!'], onDone: () => G.dropCarry && G.dropCarry() }
    ]
  },
  {
    id: 'skate', name: 'The Lost Ice-Skate', giver: 'Juniper', icon: '⛸️', reward: 45,
    blurb: 'Juniper lost a skate somewhere out on the harbor ice.',
    steps: [
      { talk: 'Juniper', text: 'Talk to Juniper by the frozen pond', lines: ['*sniff* I lost one of my ice-skates! 😢', 'I was skating out on the harbor ice and it flew off…', 'Your Snowpuff has a good nose — maybe it can sniff it out?'] },
      { text: 'Find Juniper\'s skate on the Iceberg Harbor ice (your Snowpuff will point!)', flag: 'skateFound' },
      { talk: 'Juniper', text: 'Bring the skate back to Juniper', lines: ['MY SKATE!! You found it! ⛸️', 'Watch me twirl! Wheee!'], onDone: () => { const j = G.npcs.find(n => n.name === 'Juniper'); if (j && j.routine) { j.routine.list = ['skate']; j.routine.t = 0; } } }
    ]
  },
  {
    id: 'fishtales', name: 'Fish Tales', giver: 'Skipper', icon: '🎣', reward: 80,
    blurb: 'Skipper doesn\'t believe your fishing stories.',
    steps: [
      { talk: 'Skipper', text: 'Talk to Skipper on the iceberg', lines: ['You? A fisher? Hah!', 'Show me a LARGE fish — no, a Trophy! — and a relic from the deep water off the lighthouse pier.'] },
      { text: 'Catch a Large or Trophy-sized fish', ev: 'bigCatch' },
      { text: 'Haul up a relic off the Lighthouse Pier', ev: 'relic' },
      { talk: 'Skipper', text: 'Show your catches to Skipper', lines: ['Well I\'ll be… that IS a whopper! 🐟', 'You\'ve got the touch, kid.'] }
    ]
  },
  {
    id: 'snowman', name: 'Snowman Showdown', giver: 'Pip', icon: '⛄', reward: 50,
    blurb: 'Pip is judging the Town Square snowman contest.',
    steps: [
      { talk: 'Pip', text: 'Talk to Pip in Town Square', lines: ['It\'s the GREAT SNOWMAN SHOWDOWN! ⛄', 'Hold E to roll a big ball, a medium one and a small one — then push them onto each other!', 'Build it near the tree so I can judge it!'] },
      { text: 'Roll three snowballs and stack a snowman in Town Square', ev: 'snowman' },
      { talk: 'Pip', text: 'Ask Pip to judge your snowman', lines: ['*judges very seriously*', '10 out of 10! Best snowman EVER! 🏆'] }
    ]
  }
];
function qs(id) { return G.save.quests[id] || (G.save.quests[id] = { step: 0, done: false }); }
function curStep(q) { const s = qs(q.id); return s.done ? null : q.steps[s.step]; }
function advance(q) {
  const s = qs(q.id);
  const st = q.steps[s.step];
  if (st && st.onDone) st.onDone();
  s.step++;
  if (s.step >= q.steps.length) {
    s.done = true;
    G.addCoins(q.reward);
    Audio.sfx('quest');
    G.toast(`${q.icon} Quest complete: ${q.name}! +${q.reward} coins`, true);
    G.bursts.emit(new THREE.Vector3(G.player.x, G.player.y + 2.5, G.player.z), { count: 40, colors: [0xffd24a, 0xc8102e, 0xffffff], speed: 4, up: 4, life: 1.4, glow: true });
    G.act(G.player, 'cheer');
  } else {
    Audio.sfx('checkpoint');
    if (s.step > 0) G.toast(`${q.icon} ${q.steps[s.step].text}`);
  }
  G.persist();
  refreshTracker();
  if (G.ui.refreshGuide) G.ui.refreshGuide();
}
function questEvent(ev) {
  QUESTS.forEach(q => { const st = curStep(q); if (st && st.ev === ev && qs(q.id).step > 0) advance(q); });
}
function talkTo(n, q) {
  if (q.busy) return; // mid-conversation: don't double-advance
  const s = qs(q.id), st = q.steps[s.step];
  n.questHold = 6; n.target = null;
  n.rotY = Math.atan2(G.player.x - n.x, G.player.z - n.z);
  G.player.rotY = Math.atan2(n.x - G.player.x, n.z - G.player.z);
  G.act(n, 'wave');
  if (st.need && !st.need()) {
    G.say(n, st.failLine || 'Come back when you have it!');
    if (st.regress !== undefined) { s.step = st.regress; G.persist(); refreshTracker(); }
    return;
  }
  const lines = st.lines || ['…'];
  lines.forEach((l, i) => setTimeout(() => { G.say(n, l); if (i === 0) Audio.sfx('chat'); }, i * 2600));
  n.questHold = lines.length * 2.6 + 1;
  q.busy = true;
  setTimeout(() => { q.busy = false; advance(q); }, Math.max(0, lines.length - 1) * 2600 + 600);
}

// quest markers ("!" new quest, "…" waiting, "?" ready to turn in) over giver heads
const marks = new Map();
function updateMarkers() {
  const want = new Map();
  QUESTS.forEach(q => {
    const s = qs(q.id); if (s.done) return;
    const st = q.steps[s.step];
    const who = st.talk || q.giver;
    const n = G.npcs.find(x => x.name === who); if (!n) return;
    want.set(n, st.talk ? (s.step === 0 ? '!' : '?') : '…');
  });
  marks.forEach((el, n) => { if (!want.has(n)) { el.remove(); marks.delete(n); } });
  want.forEach((sym, n) => {
    let el = marks.get(n);
    if (!el) { el = document.createElement('div'); el.className = 'quest-mark'; G.labels.appendChild(el); marks.set(n, el); }
    el.textContent = sym; el.classList.toggle('wait', sym === '…');
    const sc = (n.def && n.def.scale) || 1;
    const p = G.toScreen(n.x, n.y + 3.35 * sc, n.z);
    const d = Math.hypot(n.x - G.camera.position.x, n.z - G.camera.position.z);
    el.style.display = p.vis && d < 60 && G.mode === 'play' && !(n.chatT > 0) ? '' : 'none';
    el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
  });
}
let tracker = null;
function refreshTracker() {
  if (!tracker) { tracker = document.createElement('div'); tracker.id = 'quest-tracker'; document.body.appendChild(tracker); }
  const active = QUESTS.filter(q => qs(q.id).step > 0 && !qs(q.id).done);
  tracker.innerHTML = active.length ? `<div class="qt-head">📜 Quests</div>` + active.map(q => `<div class="qt-row"><span>${q.icon}</span><div><b>${q.name}</b><small>${q.steps[qs(q.id).step].text}${q.id === 'keeper' && G.carry ? ` · 🌡️ ${Math.max(0, Math.round(G.carry.temp))}°` : ''}</small></div></div>`).join('') : '';
  tracker.classList.toggle('empty', !active.length);
}

// the lost skate, glinting on the harbor ice
let skate = null;
function makeSkate(ctx) {
  const g = new THREE.Group();
  const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.22, 6, 12), new THREE.MeshPhysicalMaterial({ color: 0xf4f4f4, roughness: 0.5, sheen: 1 }));
  boot.rotation.z = Math.PI / 2; boot.position.y = 0.22; g.add(boot);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.22, 16), boot.material); cuff.position.set(-0.12, 0.38, 0); g.add(cuff);
  const lace = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 12), new THREE.MeshStandardMaterial({ color: 0xe9559a })); lace.position.set(0.02, 0.38, 0.12); g.add(lace);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.03), MB.iron); blade.position.y = 0.04; g.add(blade);
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({ color: new THREE.Color(2, 2, 2.4), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  glint.scale.setScalar(0.5); glint.position.set(0.2, 0.1, 0); g.add(glint);
  g.rotation.set(0, 0.8, 0.35);
  const x = -14.2, z = 47.5, y = groundAt(x, z);
  g.position.set(x, y, z);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  ctx.group.add(g);
  return { mesh: g, glint, x, y, z, id: 'skate' };
}

// ------------------------------------------------------------------ kickable pinecones + snowballs
const kickables = [];
// The 42 scales and the core are baked into one shared geometry: one draw call per pinecone instead of 43.
let coneBody = null;
const coneMat = new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.8 });
function pineconeBody() {
  if (coneBody) return coneBody;
  const parts = [], o = new THREE.Object3D();
  for (let r = 0; r < 6; r++) for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2 + r * 0.45, y = r * 0.07 - 0.17, rad = Math.sin((r + 0.6) / 6.6 * Math.PI) * 0.12;
    o.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad); o.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2); o.scale.set(1, 1, 1);
    o.updateMatrix(); parts.push(new THREE.ConeGeometry(0.045, 0.09, 4).applyMatrix4(o.matrix));
  }
  parts.push(new THREE.SphereGeometry(0.1, 10, 8).scale(1, 1.9, 1));
  coneBody = mergeGeometries(parts);
  parts.forEach(p => p.dispose());
  return coneBody;
}
function pineconeGeo() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(pineconeBody(), coneMat));
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6), MB.snow); cap.position.y = 0.21; cap.scale.y = 0.5; g.add(cap);
  return g;
}
function addKickables(ctx) {
  const spots = [[-7, -12], [6.5, -13], [-11, -2], [10.5, -4], [-3, 8.5], [4, 10], [-13, 7], [13, 2.5], [-9, -8], [8.5, -9], [2, 5.5], [-5, 5]];
  spots.forEach(([x, z], i) => {
    const cone = i % 3 !== 2;
    const mesh = cone ? pineconeGeo() : new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 3), MB.snow);
    // they get kicked around, so: never merged into static batches, and a contact blob instead of a
    // (cached) shadow-map shadow that would be left behind
    mesh.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    mesh.userData.noBatch = true;
    const r = cone ? 0.22 : 0.32;
    const y = groundAt(x, z) + r;
    mesh.position.set(x, y, z);
    if (cone) mesh.rotation.z = Math.PI / 2;
    ctx.group.add(mesh);
    kickables.push({ mesh, x, y, z, vx: 0, vy: 0, vz: 0, r, cone, q: new THREE.Quaternion().copy(mesh.quaternion) });
  });
}
function updateKickables(dt) {
  if (G.currentId !== 'world') return;
  const ents = [G.player, ...G.npcs.filter(n => !n.far && Math.hypot(n.x, n.z) < 30)];
  for (const k of kickables) {
    if (Math.hypot(k.x - G.player.x, k.z - G.player.z) > 40 && !k.vx && !k.vz) continue;
    for (const e of ents) {
      const dx = k.x - e.x, dz = k.z - e.z, d = Math.hypot(dx, dz);
      const sp = Math.hypot(e.vx || 0, e.vz || 0);
      if (d < k.r + 0.42 && d > 1e-3 && Math.abs(e.y - (k.y - k.r)) < 1) {
        const push = Math.max(2.5, sp * (e.mode === 'slide' ? 1.5 : 1.25));
        k.vx = dx / d * push + (e.vx || 0) * 0.4; k.vz = dz / d * push + (e.vz || 0) * 0.4; k.vy = 2 + sp * 0.25;
        k.x = e.x + dx / d * (k.r + 0.43); k.z = e.z + dz / d * (k.r + 0.43);
        if (e.isPlayer) { Audio.sfx('kick'); G.bursts.emit(new THREE.Vector3(k.x, k.y, k.z), { count: 8, color: 0xffffff, speed: 1.5, up: 1.5, life: 0.5 }); }
      }
    }
    const moving = Math.abs(k.vx) + Math.abs(k.vz) + Math.abs(k.vy) > 0.02 || k.y > groundAt(k.x, k.z) + k.r + 0.01;
    if (!moving) continue;
    k.vy -= 24 * dt;
    const ox = k.x, oz = k.z;
    k.x += k.vx * dt; k.z += k.vz * dt; k.y += k.vy * dt;
    const tmp = { x: k.x, z: k.z, y: k.y };
    resolveCollisions(tmp, k.r);
    if (tmp.x !== k.x || tmp.z !== k.z) { k.vx *= -0.5; k.vz *= -0.5; k.x = tmp.x; k.z = tmp.z; }
    const g = groundAt(k.x, k.z) + k.r;
    if (k.y < g) { k.y = g; if (k.vy < -2) { k.vy *= -0.35; } else k.vy = 0; const f = Math.pow(k.cone ? 0.15 : 0.3, dt); k.vx *= f; k.vz *= f; }
    if (Math.abs(k.vx) + Math.abs(k.vz) < 0.05 && k.vy === 0) { k.vx = k.vz = 0; }
    // roll
    const mx = k.x - ox, mz = k.z - oz, md = Math.hypot(mx, mz);
    if (md > 1e-5) k.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(mz / md, 0, -mx / md), md / k.r));
    k.mesh.position.set(k.x, k.y, k.z);
  }
}

// ------------------------------------------------------------------ seating
function sitAt(seat, rocking) {
  const p = G.player;
  p.x = seat.x; p.z = seat.z; p.target = null; p.vx = p.vz = 0;
  p.rotY = seat.ry;
  G.act(p, 'sit');
  p.rocking = !!rocking;
  Audio.sfx('pop');
}
function addSeats(ctx) {
  if (ctx.seatsAdded) return;
  ctx.seatsAdded = true;
  if (ctx.id === 'world') {
    (ctx.benches || []).forEach(b => {
      const seat = { x: b.x + Math.sin(b.ry) * 0.3, z: b.z + Math.cos(b.ry) * 0.3, ry: b.ry };
      ctx.interactables.push({ x: b.x, z: b.z, r: 1.8, label: 'Sit on the bench', fn: () => sitAt(seat), when: () => G.player.action !== 'sit' });
    });
    (ctx.lookouts || []).forEach(lo => {
      ctx.interactables.push({ x: lo.vfPos ? lo.vfPos.x : lo.x, y: lo.y, z: lo.vfPos ? lo.vfPos.z : lo.z, r: 2.2, label: `Look through the viewfinder · ${lo.name}`, fn: () => { G.startVista(lo); if (G.onLookout) G.onLookout(lo); } });
    });
  }
  if (ctx.id === 'lodge') {
    (ctx.chairs || []).forEach(c => {
      const seat = { x: c.x, z: c.z, ry: c.ry };
      ctx.interactables.push({ x: c.x, z: c.z, r: 1.6, label: c.rocking ? 'Rock in the rocking chair' : 'Sink into the armchair', fn: () => sitAt(seat, c.rocking), when: () => G.player.action !== 'sit' && !G.npcs.some(n => n.seatRef === c && n.action === 'sit') });
    });
  }
  // quest givers / NPC chats
  const npcTalk = n => {
    ctx.interactables.push({
      get x() { return n.x; }, get z() { return n.z; }, get y() { return n.y; }, r: 2.3, h: 2.9 * ((n.def && n.def.scale) || 1),
      when: () => G.npcs.includes(n), // villagers who went indoors can't be talked to outside
      get label() { const q = questFor(n); return q ? `Talk to ${n.name}` : `Chat with ${n.name}`; },
      fn: () => { const q = questFor(n); if (q) talkTo(n, q); else { n.questHold = 3; n.rotY = Math.atan2(G.player.x - n.x, G.player.z - n.z); G.act(n, 'wave'); G.say(n, n.lines.length ? n.lines[Math.floor(Math.random() * n.lines.length)] : 'Hi there!'); } }
    });
  };
  (ctx.npcs || []).forEach(npcTalk);
}
function questFor(n) {
  return QUESTS.find(q => { const st = curStep(q); return st && st.talk === n.name; });
}

export function init() {
  G.QUESTS = QUESTS;
  G.questState = qs;
  const setup = (ctx) => {
    if (!ctx) return;
    addSeats(ctx);
    if (ctx.id === 'world' && !ctx.questWorld) {
      ctx.questWorld = true;
      addKickables(ctx);
      const sq = qs('skate');
      if (!(sq.done || sq.step > 1)) skate = makeSkate(ctx);
    }
    (ctx.npcs || []).forEach(n => {
      const list = ROUTINES[n.name];
      if (list && !n.routine) { n.routine = { list, i: -1, t: rnd(0, 8), kind: null, spot: null, phase: 'go' }; }
    });
  };
  setup(G.current);
  hook('onRoomBuilt', setup);
  G.npcBrain = brain; // routines take over from the default wander/chat brain
  hook('poseHook', pose);
  // pet sniffs out the skate like a gift
  const nearest = G.nearestGift;
  G.nearestGift = (x, z, r) => {
    const g = nearest(x, z, r);
    if (skate && qs('skate').step === 1 && G.currentId === 'world') {
      const d = Math.hypot(skate.x - x, skate.z - z);
      if (d < r * 1.6 && (!g || d < Math.hypot(g.x - x, g.z - z))) return skate;
    }
    return g;
  };
  hook('onCatch', (f, w, size) => { if (size >= 3) questEvent('bigCatch'); if (f.relic && G.fishing && G.fishing.S.spot && G.fishing.S.spot.where === 'deep') questEvent('relic'); });
  hook('onSnowman', (base) => { if (Math.hypot(base.x - TREE.x, base.z - TREE.z) < 34) questEvent('snowman'); });
  hook('onBlitzHit', () => { G.npcs.forEach(n => { if (n.routine && n.routine.kind === 'watch' && n.routine.phase === 'do' && Math.random() < 0.5) { G.act(n, 'cheer'); if (Math.random() < 0.3) G.say(n, ROUTINE_LINES.watch[Math.floor(Math.random() * 3)]); } }); });
  G.systems.push({
    update(dt, t) {
      // step checks (carry a drink etc.)
      QUESTS.forEach(q => {
        const s = qs(q.id), st = curStep(q);
        if (!st || s.step === 0) return;
        if (st.check && st.check()) advance(q);
        else if (st.need && st.regress !== undefined && !st.need()) { s.step = st.regress; G.persist(); refreshTracker(); G.toast(`${q.icon} ${q.steps[s.step].text}`); }
      });
      // the skate
      if (skate && qs('skate').step === 1 && G.currentId === 'world') {
        skate.glint.material.opacity = 0.5 + Math.sin(t * 6) * 0.4;
        if (Math.hypot(G.player.x - skate.x, G.player.z - skate.z) < 1.3) {
          skate.mesh.parent && skate.mesh.parent.remove(skate.mesh); skate = null;
          Audio.sfx('gift'); G.emote(G.player, '⛸️'); G.toast('⛸️ Found Juniper\'s skate! Bring it back to the pond.', true);
          advance(QUESTS[1]);
        }
      }
      updateKickables(dt);
      updateMarkers();
      if (G.carry) refreshTracker();
    }
  });
  refreshTracker();
  G.quests = { advance, questEvent, refreshTracker, QUESTS, kickables };
}
