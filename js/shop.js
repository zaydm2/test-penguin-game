// The Town Outfitter: cosmetics + traversal perks, paid with coins and rare catches.
// Also owns the Snowpuff accessories, the Long-Tail scarf flutter and the Aurora Trail effect.
import * as THREE from 'three';
import { G, hook } from './state.js';
import { Audio } from './audio.js';
import { softDot } from './textures.js';

// trade = { fish id: count } taken from your catch bag (the Stamp Book keeps the stamp)
export const ITEMS = [
  // ---- traversal perks
  { id: 'board', cat: 'perk', icon: '🛷', name: 'Waxed Belly-Board', price: 120, trade: { 'king-salmon': 1 }, desc: 'Slicker slides: −45% friction, +18% top speed.' },
  { id: 'scarf', cat: 'perk', icon: '🧣', name: 'Long-Tail Scarf', price: 150, trade: { 'glacier-koi': 1 }, desc: '+1.6 s of glide stamina. Equips a fluttering streamer.' },
  { id: 'mittens', cat: 'perk', icon: '🧤', name: 'Snow-Cannon Mittens', price: 90, trade: { 'frost-crab': 1 }, desc: 'Rapid-fire snowballs and longer throws.' },
  // ---- hats & scarves
  { id: 'hat-earmuffs', cat: 'hat', value: 'earmuffs', icon: '🎧', name: 'Fluffy Earmuffs', price: 60, desc: 'Toasty ears for the Peaks.' },
  { id: 'hat-beret', cat: 'hat', value: 'beret', icon: '🎨', name: 'Café Beret', price: 80, desc: 'Very artistic. Very warm.' },
  { id: 'scarf-aurora', cat: 'scarf', value: 'aurora', icon: '🌌', name: 'Aurora Scarf', price: 100, trade: { lanternfish: 1 }, desc: 'Knitted with a glowing Lanternfish thread.' },
  // ---- Snowpuff colours & accessories
  { id: 'puff-pink', cat: 'puff', value: 'pink', icon: '🩷', name: 'Pink Snowpuff', price: 40, desc: 'Adopt a strawberry-milk Snowpuff.' },
  { id: 'puff-gold', cat: 'puff', value: 'gold', icon: '💛', name: 'Gold Snowpuff', price: 70, trade: { 'sunken-compass': 1 }, desc: 'A rare golden fluffball.' },
  { id: 'puff-purple', cat: 'puff', value: 'purple', icon: '💜', name: 'Purple Snowpuff', price: 40, desc: 'Grape-flavoured fuzz.' },
  { id: 'puff-white', cat: 'puff', value: 'white', icon: '🤍', name: 'Snow Snowpuff', price: 30, desc: 'Practically invisible in a blizzard.' },
  { id: 'acc-bow', cat: 'acc', value: 'bow', icon: '🎀', name: 'Ribbon Bow', price: 30, desc: 'A red bow for your Snowpuff.' },
  { id: 'acc-bell', cat: 'acc', value: 'bell', icon: '🔔', name: 'Jingle Collar', price: 45, desc: 'Jingles when it hops.' },
  { id: 'acc-tophat', cat: 'acc', value: 'tophat', icon: '🎩', name: 'Tiny Top Hat', price: 60, desc: 'Dapper. Extremely tiny.' },
  { id: 'acc-goggles', cat: 'acc', value: 'goggles', icon: '🥽', name: 'Ski Goggles', price: 55, trade: { 'ice-urchin': 1 }, desc: 'For chute riding at speed.' },
  // ---- trophies (time trial gold)
  { id: 'crown-summit', cat: 'hat', value: 'summit', icon: '🏔️', name: 'Summit Crown', trophy: true, desc: 'Gold medal on the Frosty Peaks time trial.' },
  { id: 'aurora-trail', cat: 'trail', icon: '✨', name: 'Aurora Trail', trophy: true, desc: 'Gold medal reward: shimmering ribbons when you slide or glide.' }
];
// the starter wardrobe is always yours
const FREE_HATS = ['santa', 'elf', 'antlers', 'beanie', 'propeller', 'crown', 'none'];
const FREE_SCARVES = ['red', 'candy', 'green', 'blue', 'none'];
const FREE_PUFFS = ['blue', 'none'];

export const Shop = {
  ITEMS,
  owned(id) { const it = ITEMS.find(i => i.id === id); return G.save.owned.includes(id) || (it && it.trophy && G.save.owned.includes(id)); },
  ownsValue(cat, value) {
    if (cat === 'hat' && FREE_HATS.includes(value)) return true;
    if (cat === 'scarf' && FREE_SCARVES.includes(value)) return true;
    if (cat === 'puff' && FREE_PUFFS.includes(value)) return true;
    if (cat === 'acc' && value === 'none') return true;
    if (cat === 'scarf' && value === 'longtail') return G.save.owned.includes('scarf');
    return ITEMS.some(i => i.cat === cat && i.value === value && G.save.owned.includes(i.id));
  },
  atCounter() { return G.currentId === 'world' && G.current.outfitterDoor && Math.hypot(G.player.x - G.current.outfitterDoor.x, G.player.z - G.current.outfitterDoor.z) < 5; },
  canAfford(it) {
    if (G.save.coins < it.price) return false;
    for (const [f, n] of Object.entries(it.trade || {})) if (((G.save.catches[f] || {}).n || 0) < n) return false;
    return true;
  },
  buy(id) {
    const it = ITEMS.find(i => i.id === id);
    if (!it || it.trophy || G.save.owned.includes(id)) return false;
    if (!this.atCounter()) { G.toast('🏪 Visit the Outfitter in Town Square to buy gear'); Audio.sfx('error'); return false; }
    if (!this.canAfford(it)) { G.toast('🪙 Not enough coins or catches yet!'); Audio.sfx('error'); return false; }
    G.save.coins -= it.price;
    for (const [f, n] of Object.entries(it.trade || {})) G.save.catches[f].n -= n;
    G.save.owned.push(id);
    if (it.cat === 'perk') G.save.perks[id] = true;
    G.persist();
    G.ui.updateStats && G.ui.updateStats(true);
    Audio.sfx('buy');
    G.toast(`${it.icon} ${it.name} — yours!`, true);
    G.bursts.emit(new THREE.Vector3(G.player.x, G.player.y + 2, G.player.z), { count: 30, colors: [0xffd24a, 0xffffff, 0xff7ab8], speed: 3, up: 3, life: 1.1, glow: true });
    if (it.cat === 'perk') { if (id === 'scarf') G.applyOutfit({ scarf: 'longtail' }); }
    else this.equip(id);
    return true;
  },
  // equip / toggle an owned item
  equip(id) {
    const it = ITEMS.find(i => i.id === id);
    if (!it || !G.save.owned.includes(id)) return;
    const s = G.save;
    if (it.cat === 'perk') {
      s.perks[id] = !s.perks[id];
      if (id === 'scarf') G.applyOutfit({ scarf: s.perks.scarf ? 'longtail' : 'red' });
      G.toast(`${it.icon} ${it.name} ${s.perks[id] ? 'equipped' : 'stowed'}`);
    } else if (it.cat === 'hat') G.applyOutfit({ hat: s.hat === it.value ? 'none' : it.value });
    else if (it.cat === 'scarf') G.applyOutfit({ scarf: it.value });
    else if (it.cat === 'puff') G.applyOutfit({ puff: it.value });
    else if (it.cat === 'acc') G.applyOutfit({ puffAcc: s.puffAcc === it.value ? 'none' : it.value });
    else if (it.cat === 'trail') { s.trail = !s.trail; G.persist(); G.toast(s.trail ? '✨ Aurora Trail on' : 'Aurora Trail off'); }
    G.persist();
  },
  togglePerk(id) { if (!G.save.owned.includes(id)) return; G.save.perks[id] = !G.save.perks[id]; G.persist(); Audio.sfx('click'); }
};

// ------------------------------------------------------------------ Snowpuff accessories
const accMats = {
  red: new THREE.MeshPhysicalMaterial({ color: 0xd62839, roughness: 0.5, sheen: 1, sheenColor: 0xffb0b0 }),
  gold: new THREE.MeshPhysicalMaterial({ color: 0xffc843, metalness: 1, roughness: 0.2, clearcoat: 1 }),
  black: new THREE.MeshPhysicalMaterial({ color: 0x1b1b24, roughness: 0.4, clearcoat: 0.6 }),
  lens: new THREE.MeshPhysicalMaterial({ color: 0xff9a3c, roughness: 0.05, metalness: 0.3, clearcoat: 1, transparent: true, opacity: 0.85 })
};
function buildAcc(kind) {
  const g = new THREE.Group(); g.name = 'puff-acc';
  const R = 0.3;
  if (kind === 'bow') {
    [-1, 1].forEach(s => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), accMats.red); l.scale.set(1.3, 0.8, 0.5); l.position.set(s * 0.08, 0, 0); l.rotation.z = s * 0.4; g.add(l); });
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), accMats.red); g.add(k);
    g.position.set(0.14, R + 0.02, 0.06); g.rotation.z = -0.4;
  } else if (kind === 'bell') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(R * 0.86, 0.022, 8, 40), accMats.red); band.rotation.x = Math.PI / 2; g.add(band);
    const bell = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0, -0.05), new THREE.Vector2(0.045, -0.045), new THREE.Vector2(0.05, 0), new THREE.Vector2(0.03, 0.04), new THREE.Vector2(0, 0.05)], 16), accMats.gold);
    bell.position.set(0, -0.06, R * 0.86); g.add(bell);
    g.position.y = -0.1;
  } else if (kind === 'tophat') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.015, 24), accMats.black); g.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.085, 0.14, 24), accMats.black); crown.position.y = 0.075; g.add(crown);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.087, 0.087, 0.03, 24), accMats.red); band.position.y = 0.025; g.add(band);
    g.position.set(-0.05, R + 0.03, 0); g.rotation.z = 0.25;
  } else if (kind === 'goggles') {
    const strap = new THREE.Mesh(new THREE.TorusGeometry(R * 0.98, 0.02, 8, 40), accMats.black); strap.rotation.x = Math.PI / 2 - 0.25; g.add(strap);
    [-1, 1].forEach(s => { const lens = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 12), accMats.lens); lens.scale.set(1, 0.8, 0.45); lens.position.set(s * 0.09, 0.04, R * 0.93); g.add(lens); });
    g.position.y = 0.12;
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
G.applyPuffAcc = (e) => {
  if (!e.isPlayer || !e.puffMesh) return;
  const body = e.puffMesh.children[0];
  if (!body) return;
  const old = body.getObjectByName('puff-acc'); if (old) body.remove(old);
  const kind = G.save.puffAcc;
  if (kind && kind !== 'none') body.add(buildAcc(kind));
};

// ------------------------------------------------------------------ Aurora Trail + Long-Tail flutter
let trail = null;
function makeTrail() {
  const N = 90;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), age = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 0.55, map: softDot(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
  return { pts, pos, col, age, i: 0, N, t: 0 };
}
const AUR = [new THREE.Color(0.2, 1.6, 0.9), new THREE.Color(0.7, 0.4, 1.8), new THREE.Color(0.3, 1.0, 1.8)];
function updateTrail(dt, t) {
  const p = G.player;
  const on = G.save.trail && G.save.owned.includes('aurora-trail') && (p.mode === 'slide' || p.gliding || (!p.onGround && Math.hypot(p.vx, p.vz) > 4));
  if (!trail) { trail = makeTrail(); G.scene.add(trail.pts); }
  trail.t -= dt;
  if (on && trail.t <= 0) {
    trail.t = 0.03;
    for (const side of [-1, 1]) {
      const i = trail.i = (trail.i + 1) % trail.N;
      const c = Math.cos(p.rotY), s = Math.sin(p.rotY);
      trail.pos[i * 3] = p.x + c * 0.45 * side - s * 0.4; trail.pos[i * 3 + 1] = p.y + 0.4 + Math.sin(t * 6 + side) * 0.1; trail.pos[i * 3 + 2] = p.z - s * 0.45 * side - c * 0.4;
      trail.age[i] = 1;
    }
  }
  for (let i = 0; i < trail.N; i++) {
    trail.age[i] = Math.max(0, trail.age[i] - dt * 0.9);
    const a = trail.age[i], c = AUR[i % 3];
    trail.col[i * 3] = c.r * a; trail.col[i * 3 + 1] = c.g * a; trail.col[i * 3 + 2] = c.b * a;
    trail.pos[i * 3 + 1] += dt * 0.3 * a;
  }
  trail.pts.geometry.attributes.position.needsUpdate = true;
  trail.pts.geometry.attributes.color.needsUpdate = true;
}
// streamer flutter: bend the tube's tail along a travelling sine wave, stronger with speed
function flutter(e, t) {
  const sc = e.P.scarf; if (!sc || !sc.userData.streamer) return;
  const geo = sc.userData.streamer.geometry, base = sc.userData.streamerBase, a = geo.attributes.position.array;
  const sp = Math.min(1, Math.hypot(e.vx, e.vz) / 10) + (e.gliding ? 0.8 : 0);
  for (let i = 0; i < a.length; i += 3) {
    const z = base[i + 2], k = Math.max(0, -z - 0.4);
    a[i] = base[i] + Math.sin(t * 9 + z * 6) * 0.06 * k * (0.4 + sp);
    a[i + 1] = base[i + 1] + Math.sin(t * 7 + z * 4) * 0.05 * k * (0.4 + sp) + k * 0.25 * sp;
    a[i + 2] = base[i + 2];
  }
  geo.attributes.position.needsUpdate = true;
}

export function init() {
  G.Shop = Shop;
  // interaction at the Outfitter's door
  const addCounter = (ctx) => {
    if (ctx.id !== 'world' || !ctx.outfitterDoor || ctx.shopAdded) return;
    ctx.shopAdded = true;
    const d = ctx.outfitterDoor;
    ctx.interactables.push({ x: d.x, y: d.y || 0, z: d.z, r: 2.6, label: 'Browse the Outfitter', fn: () => { G.ui.openGuide && G.ui.openGuide('gear'); Audio.sfx('door'); } });
  };
  addCounter(G.current);
  hook('onRoomBuilt', addCounter);
  G.applyPuffAcc(G.player);
  hook('poseHook', (e, dt, t) => { if (e.isPlayer) flutter(e, t); });
  G.systems.push({ update: (dt, t) => { updateTrail(dt, t); } });
}
