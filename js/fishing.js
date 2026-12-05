// Iceberg fishing: cast → ripples → bite → tension-bar reel → catch card + Stamp Book entry.
import * as THREE from 'three';
import { G, hook } from './state.js';
import { Audio } from './audio.js';
import { MB } from './materials.js';

// where: harbor (shelf holes) · berg · deep (pier end) · any.  when: any · night · sunset
export const FISH = [
  { id: 'snow-cod', name: 'Snow Cod', icon: '🐟', rarity: 'common', w: [0.6, 3.2], value: 6, where: 'any', when: 'any', color: 0xbfd0e6, desc: 'Plump, pale and very polite.' },
  { id: 'puffin-minnow', name: 'Puffin Minnow', icon: '🐟', rarity: 'common', w: [0.05, 0.3], value: 4, where: 'harbor', when: 'any', color: 0xff9a5c, desc: 'Tiny, orange-nosed and always hungry.' },
  { id: 'bluefin-sprat', name: 'Bluefin Sprat', icon: '🐟', rarity: 'common', w: [0.1, 0.5], value: 5, where: 'any', when: 'any', color: 0x3b7fd6, desc: 'Travels in sparkly schools.' },
  { id: 'pebble-clam', name: 'Pebble Clam', icon: '🦪', rarity: 'common', w: [0.1, 0.6], value: 5, where: 'harbor', when: 'any', color: 0xc9b8a0, desc: 'Sometimes has a pearl. Usually not.', shell: true },
  { id: 'rusty-anchor', name: 'Rusty Anchor', icon: '⚓', rarity: 'common', w: [4, 12], value: 8, where: 'deep', when: 'any', color: 0x8a5a3a, desc: 'From a ship that got very, very lost.', relic: true },
  { id: 'king-salmon', name: 'King Salmon', icon: '🐠', rarity: 'uncommon', w: [3, 14], value: 14, where: 'berg', when: 'any', color: 0xf07a6a, desc: 'Wears its crown on the inside.' },
  { id: 'frost-crab', name: 'Frost Crab', icon: '🦀', rarity: 'uncommon', w: [0.4, 2.4], value: 12, where: 'harbor', when: 'any', color: 0x9fd8f0, desc: 'Pinches only out of affection.', shell: true },
  { id: 'arctic-char', name: 'Arctic Char', icon: '🐟', rarity: 'uncommon', w: [1, 6], value: 11, where: 'berg', when: 'any', color: 0xe0705a, desc: 'Speckled like a winter sunset.' },
  { id: 'ice-urchin', name: 'Ice Urchin', icon: '🦔', rarity: 'uncommon', w: [0.2, 1], value: 12, where: 'deep', when: 'any', color: 0x8a63f0, desc: 'Spiky outside, squishy inside.', shell: true },
  { id: 'moon-jelly', name: 'Moon Jelly', icon: '🪼', rarity: 'uncommon', w: [0.2, 1.2], value: 13, where: 'any', when: 'sunset', color: 0xf3c8ff, desc: 'Glows softly when the sun goes down.' },
  { id: 'bottle-note', name: 'Message in a Bottle', icon: '🍾', rarity: 'uncommon', w: [0.4, 0.8], value: 15, where: 'deep', when: 'any', color: 0x6fd0a8, desc: '“If found, please send cocoa.”', relic: true },
  { id: 'glacier-koi', name: 'Glacier Koi', icon: '🎏', rarity: 'rare', w: [1.5, 7], value: 30, where: 'berg', when: 'any', color: 0xffffff, desc: 'Marbled like the ice it sleeps under.' },
  { id: 'lanternfish', name: 'Lanternfish', icon: '🏮', rarity: 'rare', w: [0.3, 1.6], value: 32, where: 'any', when: 'night', color: 0x2a3a6a, desc: 'Carries its own little lamp. Only out at night.' },
  { id: 'sunken-compass', name: 'Sunken Compass', icon: '🧭', rarity: 'rare', w: [0.3, 0.6], value: 35, where: 'deep', when: 'any', color: 0xc8a050, desc: 'Still points toward the café.', relic: true },
  { id: 'aurora-eel', name: 'Aurora Eel', icon: '🌈', rarity: 'legendary', w: [2, 9], value: 80, where: 'berg', when: 'night', color: 0x47e0b0, desc: 'Swims in the reflection of the northern lights.' },
  { id: 'golden-sardine', name: 'Golden Sardine', icon: '✨', rarity: 'legendary', w: [0.1, 0.4], value: 90, where: 'any', when: 'any', color: 0xffc843, desc: 'Legends say it grants one cozy wish.' }
];
const RARITY = { common: { w: 60, diff: 0.25, label: 'Common' }, uncommon: { w: 26, diff: 0.45, label: 'Uncommon' }, rare: { w: 10, diff: 0.65, label: 'Rare' }, legendary: { w: 2.5, diff: 0.85, label: 'Legendary' } };
export const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Trophy'];
function sizeOf(k) { return k < 0.18 ? 0 : k < 0.45 ? 1 : k < 0.72 ? 2 : k < 0.92 ? 3 : 4; }

function roll(spot) {
  const atm = G.api.atmos;
  const pool = FISH.filter(f => (f.where === 'any' || f.where === spot.where) && (f.when === 'any' || f.when === atm || (f.when === 'sunset' && atm === 'night')));
  // deep water and night tilt the odds toward rarer things
  const boost = (spot.where === 'deep' ? 1.6 : 1) * (atm === 'night' ? 1.3 : 1);
  const weights = pool.map(f => RARITY[f.rarity].w * (f.rarity === 'common' ? 1 : boost));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { r -= weights[i]; if (r <= 0) return pool[i]; }
  return pool[0];
}

// ------------------------------------------------------------------ rod, line, bobber, ripples
const rodMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.6 });
function makeRod() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.035, 0), new THREE.Vector2(0.03, 0.4), new THREE.Vector2(0.012, 1.7), new THREE.Vector2(0.006, 1.75), new THREE.Vector2(0, 1.76)], 8), rodMat);
  g.add(pole);
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16), MB.brass); reel.rotation.z = Math.PI / 2; reel.position.set(0.05, 0.3, 0); g.add(reel);
  g.userData.reel = reel;
  g.userData.tip = new THREE.Object3D(); g.userData.tip.position.y = 1.75; g.add(g.userData.tip);
  g.rotation.x = 0.9;
  g.position.set(0.05, -0.45, 0.12);
  return g;
}
function makeBobber() {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xe0283c, roughness: 0.3, clearcoat: 1 }));
  const bot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, clearcoat: 1 }));
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), new THREE.MeshStandardMaterial({ color: 0xffd24a })); stick.position.y = 0.14;
  g.add(top, bot, stick);
  return g;
}
const lineGeo = new THREE.BufferGeometry().setFromPoints(new Array(16).fill(0).map(() => new THREE.Vector3()));
const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf5f0e0, transparent: true, opacity: 0.8 }));
line.frustumCulled = false;
const ripples = [];
const rippleGeo = new THREE.RingGeometry(0.85, 1, 40);
function ripple(p, size = 1, strength = 0.7) {
  const m = new THREE.Mesh(rippleGeo, new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: strength, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(p.x, p.y + 0.03, p.z); m.scale.setScalar(0.1);
  G.current.group.add(m);
  ripples.push({ m, t: 0, size });
}
function fishMesh(f, scale) {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({ color: f.color, roughness: 0.25, clearcoat: 1, metalness: f.id === 'golden-sardine' ? 0.8 : 0.1, sheen: 0.4 });
  if (f.relic || f.shell) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), mat); m.scale.set(1, 0.7, 1); g.add(m);
  } else {
    const prof = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push(new THREE.Vector2(Math.sin(t * Math.PI) * 0.22 * (1 - t * 0.35), t - 0.5)); }
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 16), mat);
    body.rotation.z = Math.PI / 2; body.scale.set(1, 1, 0.6); g.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.28, 3), mat); tail.rotation.z = -Math.PI / 2; tail.position.x = -0.6; tail.scale.z = 0.3; g.add(tail);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 })); eye.position.set(0.34, 0.05, 0.1); g.add(eye);
  }
  g.scale.setScalar(scale);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ------------------------------------------------------------------ the fishing session
const S = { state: 'off', t: 0, spot: null, fish: null, bob: null, rod: null, waitT: 0, biteT: 0, m: 0.3, mv: 0, zone: 0.4, zv: 0, prog: 0.25, snapT: 0, holding: false, castFrom: new THREE.Vector3(), castTo: new THREE.Vector3(), trophy: null };
let ui = null;
function buildUI() {
  ui = document.createElement('div'); ui.id = 'fish-ui'; ui.className = 'hidden';
  ui.innerHTML = `<div class="fish-panel"><div class="fish-title">🎣 <span class="ft">Fishing</span></div>
    <div class="fish-meter"><div class="fish-zone"></div><div class="fish-hook"></div></div>
    <div class="fish-prog"><div class="fish-prog-fill"></div></div>
    <div class="fish-hint"></div></div>`;
  document.body.appendChild(ui);
  ui.q = s => ui.querySelector(s);
  const card = document.createElement('div'); card.id = 'catch-card'; card.className = 'hidden'; document.body.appendChild(card);
  ui.card = card;
}
function hint(text) { ui.q('.fish-hint').innerHTML = text; }
function showUI(meter) { ui.classList.remove('hidden'); ui.classList.toggle('reeling', !!meter); }

function start(spot) {
  if (G.mode !== 'play' || G.player.mode !== 'walk') return;
  G.mode = 'fishing';
  const p = G.player;
  S.spot = spot; S.state = 'cast'; S.t = 0;
  p.target = null; p.vx = p.vz = 0; p.action = null;
  p.rotY = Math.atan2(spot.water.x - p.x, spot.water.z - p.z);
  S.rod = makeRod(); p.P.flippers[1].add(S.rod);
  S.bob = makeBobber(); G.current.group.add(S.bob);
  G.current.group.add(line);
  S.castTo.copy(spot.water).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6));
  Audio.sfx('cast');
  showUI(false); ui.q('.ft').textContent = spot.name; hint('Casting…');
}
function stop(msg) {
  const p = G.player;
  if (S.rod) S.rod.parent.remove(S.rod);
  if (S.bob) S.bob.parent && S.bob.parent.remove(S.bob);
  line.parent && line.parent.remove(line);
  S.rod = S.bob = null; S.state = 'off'; G.mode = 'play';
  ui.classList.add('hidden');
  p.action = null;
  if (msg) G.toast(msg);
}
function press() { // Space / click edge
  if (S.state === 'bite') { beginReel(); return; }
  if (S.state === 'wait') { G.emote(G.player, '😶'); S.waitT += 1.2; hint('Too early! Wait for the bobber to <b>dip</b>…'); Audio.sfx('plop'); return; }
  if (S.state === 'done') { S.state = 'idle'; nextCast(); }
}
function nextCast() { const sp = S.spot; stopQuiet(); start(sp); }
function stopQuiet() { const sp = S.spot; stop(); S.spot = sp; }
function beginReel() {
  S.state = 'reel'; S.t = 0;
  const d = RARITY[S.fish.rarity].diff;
  S.m = 0.3; S.mv = 0; S.zone = 0.35; S.zv = 0; S.prog = 0.28; S.snapT = 0;
  S.zoneW = 0.36 - d * 0.18; S.zoneSpeed = 0.35 + d * 1.1;
  ui.q('.fish-zone').style.height = (S.zoneW * 100) + '%';
  showUI(true);
  hint('<b>Hold Space</b> (or mouse) to reel — keep the hook in the <b>gold band</b>!');
  G.act(G.player, 'cheer', 0.3);
}

function update(dt, t) {
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i]; r.t += dt;
    r.m.scale.setScalar(0.15 + r.t * 1.3 * r.size); r.m.material.opacity = Math.max(0, 0.7 - r.t * 0.6);
    if (r.t > 1.2) { r.m.parent && r.m.parent.remove(r.m); r.m.material.dispose(); ripples.splice(i, 1); }
  }
  if (S.trophy) { // a caught fish held up overhead
    S.trophy.t += dt;
    const p = G.player, k = Math.min(1, S.trophy.t * 4);
    S.trophy.m.position.set(p.x, p.y + 2.2 + k * 0.9 + Math.sin(S.trophy.t * 5) * 0.05, p.z);
    S.trophy.m.rotation.y = S.trophy.t * 1.8;
    if (S.trophy.t > 2.6) { S.trophy.m.parent && S.trophy.m.parent.remove(S.trophy.m); S.trophy = null; }
  }
  if (S.state === 'off') return;
  const p = G.player;
  S.t += dt;
  const tip = new THREE.Vector3(); S.rod.userData.tip.getWorldPosition(tip);
  const water = S.spot.water;
  if (S.state === 'cast') {
    const k = Math.min(1, S.t / 0.7);
    S.bob.position.lerpVectors(tip, S.castTo, k); S.bob.position.y += Math.sin(k * Math.PI) * 2.2;
    S.rod.rotation.x = 0.9 - Math.sin(Math.min(1, S.t / 0.35) * Math.PI) * 1.1;
    if (k >= 1) {
      S.state = 'wait'; S.t = 0; S.bob.position.y = water.y;
      S.waitT = 2 + Math.random() * 4.5;
      S.fish = roll(S.spot);
      ripple(S.bob.position, 1.4); Audio.sfx('plop');
      hint('Waiting for a nibble… <b>Space</b> when the bobber dips · <b>Esc</b> to stop');
    }
  } else if (S.state === 'wait') {
    S.bob.position.y = water.y + Math.sin(S.t * 2.2) * 0.03;
    if (Math.random() < dt * 0.8) ripple(S.bob.position, 0.5, 0.35);
    if (S.t > S.waitT - 0.8 && Math.random() < dt * 6) { S.bob.position.y -= 0.05; Audio.sfx('plop'); } // nibbles
    if (S.t > S.waitT) {
      S.state = 'bite'; S.t = 0; S.biteT = 0.75 + (1 - RARITY[S.fish.rarity].diff) * 0.35;
      G.emote(p, '❗'); Audio.sfx('bite'); ripple(S.bob.position, 1.2, 0.9);
      hint('<b>BITE! Press Space!</b>');
      ui.classList.add('bite');
    }
  } else if (S.state === 'bite') {
    S.bob.position.y = water.y - 0.16 + Math.sin(S.t * 30) * 0.04;
    if (S.t > S.biteT) { ui.classList.remove('bite'); S.state = 'wait'; S.t = 0; S.waitT = 2 + Math.random() * 3; S.fish = roll(S.spot); hint('It got away… wait for the next bite.'); G.emote(p, '💨'); }
  } else if (S.state === 'reel') {
    ui.classList.remove('bite');
    const hold = S.holding || !!G.keys.Space;
    // hook marker: reeling pulls it up, slack lets it sink
    S.mv += (hold ? 2.6 : -2.2) * dt; S.mv *= Math.pow(0.08, dt);
    S.m = THREE.MathUtils.clamp(S.m + S.mv * dt, 0, 1);
    if (S.m <= 0 || S.m >= 1) S.mv *= -0.3;
    // the fish darts around
    S.zv += (Math.random() - 0.5) * S.zoneSpeed * 9 * dt + Math.sin(S.t * (1.3 + S.zoneSpeed)) * S.zoneSpeed * dt * 1.5;
    S.zv *= Math.pow(0.3, dt);
    S.zone = THREE.MathUtils.clamp(S.zone + S.zv * dt, 0, 1 - S.zoneW);
    if (S.zone <= 0 || S.zone >= 1 - S.zoneW) S.zv *= -0.6;
    const inZone = S.m >= S.zone && S.m <= S.zone + S.zoneW;
    S.prog += (inZone ? 0.24 : -0.14) * dt;
    // too much tension at the top of the meter snaps the line
    S.snapT = S.m > 0.97 && hold ? S.snapT + dt : Math.max(0, S.snapT - dt);
    ui.q('.fish-hook').style.bottom = (S.m * 100) + '%';
    ui.q('.fish-zone').style.bottom = (S.zone * 100) + '%';
    ui.q('.fish-prog-fill').style.width = (THREE.MathUtils.clamp(S.prog, 0, 1) * 100) + '%';
    ui.classList.toggle('in-zone', inZone); ui.classList.toggle('strain', S.snapT > 0.1);
    S.bob.position.set(water.x + Math.sin(S.t * 7) * 0.4 * (1 - S.prog), water.y - 0.1, water.z + Math.cos(S.t * 5) * 0.4 * (1 - S.prog));
    if (Math.random() < dt * 5) ripple(S.bob.position, 0.6, 0.6);
    if (hold && Math.random() < dt * 14) Audio.sfx('reel');
    S.rod.rotation.x = 0.9 - (hold ? 0.5 : 0.2) - Math.sin(t * 20) * 0.04 * (inZone ? 0 : 1);
    if (S.rod.userData.reel) S.rod.userData.reel.rotation.x += hold ? dt * 20 : 0;
    if (S.prog >= 1) land();
    else if (S.snapT > 0.55) { Audio.sfx('snap'); G.emote(p, '😫'); finish(false, 'Snap! Too much tension — the line broke.'); }
    else if (S.prog <= 0) { G.emote(p, '😮‍💨'); finish(false, 'It wriggled free!'); }
  }
  // line from the rod tip to the bobber, with a little sag
  const pos = lineGeo.attributes.position;
  const sag = S.state === 'reel' ? 0.1 : 0.6;
  for (let i = 0; i < 16; i++) {
    const k = i / 15;
    pos.setXYZ(i, THREE.MathUtils.lerp(tip.x, S.bob.position.x, k), THREE.MathUtils.lerp(tip.y, S.bob.position.y + 0.1, k) - Math.sin(k * Math.PI) * sag, THREE.MathUtils.lerp(tip.z, S.bob.position.z, k));
  }
  pos.needsUpdate = true;
}
function finish(ok, msg) {
  ui.classList.remove('reeling', 'in-zone', 'strain');
  S.state = 'done'; S.t = 0;
  showUI(false); hint(`${msg} <b>Space</b> to cast again · <b>Esc</b> to stop`);
  S.bob.position.copy(S.spot.water);
}
function land() {
  const f = S.fish, p = G.player;
  const k = Math.pow(Math.random(), 1.35) * 0.98 + (f.rarity === 'legendary' ? 0.15 : 0);
  const kk = Math.min(1, k), weight = Math.round(THREE.MathUtils.lerp(f.w[0], f.w[1], kk) * 100) / 100;
  const size = sizeOf(kk);
  const coins = Math.round(f.value * [0.6, 0.8, 1, 1.4, 2.2][size]);
  const c = G.save.catches[f.id] || (G.save.catches[f.id] = { n: 0, total: 0, best: 0, bestSize: 0 });
  const first = c.total === 0;
  c.n++; c.total++;
  const record = weight > c.best;
  if (record) { c.best = weight; c.bestSize = size; }
  G.persist();
  G.addCoins(coins);
  Audio.sfx(size >= 3 ? 'fanfare' : 'splash');
  G.act(p, 'cheer');
  ripple(S.spot.water, 2, 0.9);
  G.bursts.emit(S.spot.water.clone().add(new THREE.Vector3(0, 0.3, 0)), { count: 30, colors: [0xffffff, 0x9fdcff], speed: 3, up: 4, life: 1 });
  if (size === 4) { G.hitStopFx && G.hitStopFx(new THREE.Vector3(p.x, p.y + 2, p.z), 0.45); G.bursts.emit(new THREE.Vector3(p.x, p.y + 3, p.z), { count: 40, colors: [0xffd24a, 0xffffff], speed: 4, up: 4, life: 1.3, glow: true }); }
  // hold it up for everyone to see
  const m = fishMesh(f, 0.7 + kk * 0.8); G.current.group.add(m);
  if (S.trophy) S.trophy.m.parent && S.trophy.m.parent.remove(S.trophy.m);
  S.trophy = { m, t: 0 };
  // catch card
  const r = RARITY[f.rarity];
  ui.card.className = `catch-card r-${f.rarity} s-${size}`;
  ui.card.innerHTML = `<div class="cc-stamp">${first ? 'NEW!' : record ? 'RECORD!' : SIZES[size]}</div>
    <div class="cc-icon">${f.icon}</div><div class="cc-name">${f.name}</div>
    <div class="cc-meta"><span class="cc-rarity">${r.label}</span> · <b>${weight} kg</b> · <span class="cc-size">${SIZES[size]}</span></div>
    <div class="cc-desc">${f.desc}</div><div class="cc-coins">+${coins} 🪙</div>`;
  ui.card.classList.remove('hidden');
  clearTimeout(ui.card.hideT); ui.card.hideT = setTimeout(() => ui.card.classList.add('hidden'), 3800);
  if (G.onCatch) G.onCatch(f, weight, size);
  finish(true, `Caught a${/^[AEIOU]/.test(SIZES[size]) ? 'n' : ''} ${SIZES[size].toLowerCase()} ${f.name}!`);
}

export function init() {
  buildUI();
  G.FISH = FISH; G.FISH_SIZES = SIZES;
  const addSpots = (ctx) => {
    if (ctx.id !== 'world' || ctx.fishAdded) return;
    ctx.fishAdded = true;
    const spots = [
      { name: 'Iceberg Fishing Hole', where: 'berg', at: ctx.fishingHoles[0], water: ctx.fishingHoles[0].clone().setY(-2.95) },
      { name: 'Harbor Ice Hole', where: 'harbor', at: ctx.fishingHoles[1], water: ctx.fishingHoles[1].clone().setY(-2.95) },
      { name: 'Harbor Ice Hole', where: 'harbor', at: ctx.fishingHoles[2], water: ctx.fishingHoles[2].clone().setY(-2.95) },
      { name: 'Lighthouse Pier (deep water)', where: 'deep', at: new THREE.Vector3(21.6, -2.7, 88.5), water: new THREE.Vector3(19.2, -3.6, 92.2) }
    ];
    // the berg hole needs a visible hole too
    const h0 = ctx.fishingHoles[0];
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.85, 32), new THREE.MeshPhysicalMaterial({ color: 0x08305e, roughness: 0.04, clearcoat: 1 }));
    hole.rotation.x = -Math.PI / 2; hole.position.set(h0.x, -2.97, h0.z); ctx.group.add(hole);
    ctx.colliders.push({ x: h0.x, z: h0.z, r: 0.95 });
    spots.forEach(sp => ctx.interactables.push({ x: sp.at.x, y: sp.at.y, z: sp.at.z, r: 2.4, label: sp.where === 'deep' ? 'Fish off the pier' : 'Cast a line', fn: () => start(sp), h: 1.8 }));
    ctx.fishSpots = spots;
  };
  addSpots(G.current);
  hook('onRoomBuilt', addSpots);
  hook('keyHandler', (e) => {
    if (G.mode !== 'fishing') return false;
    if (e.code === 'Space' || e.code === 'KeyF') { e.preventDefault(); if (!e.repeat) press(); return true; }
    if (e.code === 'Escape' || e.code === 'KeyQ') { stop(); return true; }
    return true; // swallow other keys while fishing
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && G.mode === 'fishing') stop(); }, true);
  hook('pointerHandler', (e, phase) => {
    if (G.mode !== 'fishing') return false;
    if (phase === 'down' && e.button === 0) { S.holding = true; press(); }
    if (phase === 'up') S.holding = false;
    return true;
  });
  G.systems.push({ update });
  G.fishing = { start, stop, S, roll };
}
