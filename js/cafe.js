// Cocoa Café: barista brewing (base + toppings → serve orders for coins, or pour one to go)
// and the hearth's Cozy Warmth buff (golden aura, more glide stamina, higher jumps).
import * as THREE from 'three';
import { G, hook } from './state.js';
import { Audio } from './audio.js';
import { Riser } from './particles.js';
import { softDot } from './textures.js';

export const BASES = [
  { id: 'cocoa', name: 'Hot Cocoa', icon: '🍫', color: 0x6b3a1e },
  { id: 'mocha', name: 'Peppermint Mocha', icon: '🌿', color: 0x4a2a18 },
  { id: 'chai', name: 'Chai Latte', icon: '🫖', color: 0xc08a58 },
  { id: 'cider', name: 'Hot Apple Cider', icon: '🍎', color: 0xc8701e }
];
export const TOPPINGS = [
  { id: 'marsh', name: 'Marshmallows', icon: '☁️' },
  { id: 'whip', name: 'Whipped Cream', icon: '🍦' },
  { id: 'cane', name: 'Candy Cane', icon: '🍬' },
  { id: 'cinn', name: 'Cinnamon', icon: '🟤' },
  { id: 'caramel', name: 'Caramel Drizzle', icon: '🍯' },
  { id: 'sprinkle', name: 'Star Sprinkles', icon: '✨' }
];
const CUSTOMERS = ['Grandpa Waddle', 'Maple', 'Biscuit', 'Juniper'];
export const WARMTH_MAX = 120;

const C = { orders: [], brewing: null, panel: null, aura: null, auraRing: null, restT: 0, visitors: [] };
G.cafe = C;

function recipeText(r) { const b = BASES.find(x => x.id === r.base); return `${b.icon} ${b.name}` + (r.tops.length ? ' + ' + r.tops.map(t => TOPPINGS.find(x => x.id === t).icon).join('') : ''); }
function newOrder(who) {
  const base = BASES[Math.floor(Math.random() * BASES.length)].id;
  const n = Math.random() < 0.3 ? 1 : Math.random() < 0.7 ? 2 : 3;
  const tops = [...TOPPINGS].sort(() => Math.random() - 0.5).slice(0, n).map(t => t.id);
  return { who, base, tops, t: 0, patience: 70 + n * 15 };
}
function ensureOrders() {
  while (C.orders.length < 3) {
    const free = CUSTOMERS.filter(c => !C.orders.some(o => o.who === c));
    C.orders.push(newOrder(free[Math.floor(Math.random() * free.length)]));
  }
}

// ------------------------------------------------------------------ brew panel (parchment card)
function buildPanel() {
  const el = document.createElement('div'); el.id = 'brew-ui'; el.className = 'hidden';
  document.body.appendChild(el);
  C.panel = el;
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, v = b.dataset.v;
    if (act === 'base') pickBase(v);
    else if (act === 'top') toggleTop(v);
    else if (act === 'serve') serve(v);
    else if (act === 'go') pourToGo();
    else if (act === 'close') closeBrew();
    else if (act === 'reset') { C.brewing = { base: null, tops: [] }; Audio.sfx('pour'); render(); }
  });
}
function render() {
  const r = C.brewing, el = C.panel;
  const match = o => r.base === o.base && o.tops.length === r.tops.length && o.tops.every(t => r.tops.includes(t));
  el.innerHTML = `<div class="brew-card">
    <div class="brew-head"><span>☕ Barista Station</span><button class="x" data-act="close">✕</button></div>
    <div class="brew-cols">
      <div class="brew-col">
        <div class="brew-step"><b>1</b> Pick a base</div>
        <div class="brew-grid">${BASES.map((b, i) => `<button class="wood-tag ${r.base === b.id ? 'on' : ''}" data-act="base" data-v="${b.id}"><kbd>${i + 1}</kbd>${b.icon} ${b.name}</button>`).join('')}</div>
        <div class="brew-step"><b>2</b> Toppings <small>(up to 3)</small></div>
        <div class="brew-grid">${TOPPINGS.map((t, i) => `<button class="wood-tag ${r.tops.includes(t.id) ? 'on' : ''}" data-act="top" data-v="${t.id}" ${!r.base ? 'disabled' : ''}><kbd>${'QWERTY'[i]}</kbd>${t.icon} ${t.name}</button>`).join('')}</div>
        <div class="brew-mug">${r.base ? `<span class="mug" style="--c:#${BASES.find(b => b.id === r.base).color.toString(16).padStart(6, '0')}">${r.tops.map(t => TOPPINGS.find(x => x.id === t).icon).join('')}</span> ${recipeText(r)}` : '<i>An empty mug, full of potential.</i>'}</div>
      </div>
      <div class="brew-col orders">
        <div class="brew-step"><b>3</b> Serve an order</div>
        ${C.orders.map((o, i) => `<div class="order ${r.base && match(o) ? 'ready' : ''}">
            <div class="o-who">${o.who}<span class="o-pat" style="width:${Math.max(0, 100 - o.t / o.patience * 100)}%"></span></div>
            <div class="o-what">${recipeText(o)}</div>
            <button class="wood-tag small" data-act="serve" data-v="${i}" ${!r.base ? 'disabled' : ''}>Serve</button></div>`).join('')}
        <button class="wood-tag go" data-act="go" ${!r.base ? 'disabled' : ''}>🥤 Pour it to go</button>
        <button class="wood-tag small ghost" data-act="reset">Start over</button>
      </div>
    </div></div>`;
}
function openBrew() {
  if (G.mode !== 'play') return;
  G.mode = 'brew';
  ensureOrders();
  C.brewing = { base: null, tops: [] };
  C.panel.classList.remove('hidden');
  render();
  G.player.rotY = Math.PI * 0.5;
  Audio.sfx('page');
}
function closeBrew() { G.mode = 'play'; C.panel.classList.add('hidden'); Audio.sfx('click'); }
function pickBase(id) { C.brewing.base = id; Audio.sfx('pour'); render(); }
function toggleTop(id) {
  if (!C.brewing.base) return;
  const t = C.brewing.tops;
  if (t.includes(id)) t.splice(t.indexOf(id), 1); else if (t.length < 3) { t.push(id); Audio.sfx(id === 'cinn' || id === 'sprinkle' ? 'sizzle' : 'pop'); }
  render();
}
function serve(i) {
  const o = C.orders[+i], r = C.brewing;
  if (!o || !r.base) return;
  // score: right base matters most, then each topping
  let score = r.base === o.base ? 1 : 0.2;
  const hit = r.tops.filter(t => o.tops.includes(t)).length, extra = r.tops.length - hit, miss = o.tops.length - hit;
  score += hit * 0.5 - extra * 0.25 - miss * 0.3;
  const perfect = r.base === o.base && !extra && !miss;
  const quick = o.t < o.patience * 0.5;
  const coins = Math.max(2, Math.round(8 + score * 8 + (perfect ? 6 : 0) + (perfect && quick ? 5 : 0)));
  G.addCoins(coins);
  G.toast(perfect ? `☕ Perfect ${recipeText(r)} for ${o.who}! +${coins}${quick ? ' (speedy tip!)' : ''}` : `☕ ${o.who}: “Close enough!” +${coins}`, perfect);
  const npc = G.npcs.find(n => n.name === o.who) || C.visitors.find(v => v.name === o.who);
  if (npc) { G.emote(npc, perfect ? '😍' : '🙂'); G.say(npc, perfect ? 'Mmm, just how I like it!' : 'Ooh, warm!'); }
  Audio.sfx(perfect ? 'checkpoint' : 'coin');
  G.save.brewed = (G.save.brewed || 0) + 1; G.persist();
  if (G.onServe) G.onServe(o, perfect);
  C.orders.splice(+i, 1);
  ensureOrders();
  C.brewing = { base: null, tops: [] };
  render();
}
// a drink to carry outside (quests: deliver before it cools)
const mugGeo = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.11, 0), new THREE.Vector2(0.12, 0.02), new THREE.Vector2(0.12, 0.2), new THREE.Vector2(0.105, 0.2), new THREE.Vector2(0.1, 0.03), new THREE.Vector2(0, 0.03)], 20);
function pourToGo() {
  const r = C.brewing;
  if (!r.base) return;
  dropCarry();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mugGeo, new THREE.MeshPhysicalMaterial({ color: 0xc8102e, roughness: 0.3, clearcoat: 1 })));
  const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), new THREE.MeshStandardMaterial({ color: BASES.find(b => b.id === r.base).color, roughness: 0.2 }));
  liquid.rotation.x = -Math.PI / 2; liquid.position.y = 0.17; g.add(liquid);
  if (r.tops.includes('whip') || r.tops.includes('marsh')) { const top = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.8 })); top.position.y = 0.18; g.add(top); }
  const steam = new Riser({ count: 10, origin: new THREE.Vector3(0, 0.25, 0), color: 0xffffff, size: 0.18, life: 1.2, rise: 0.4, spread: 0.05, opacity: 0.5, drift: 0.05 });
  g.add(steam.points);
  g.position.set(0.05, -0.55, 0.22);
  G.player.P.flippers[1].add(g);
  G.carry = { kind: r.base, recipe: { ...r, tops: [...r.tops] }, temp: 100, mesh: g, steam };
  G.toast(`🥤 ${recipeText(r)} to go — it'll stay hot for about 75 seconds!`);
  Audio.sfx('pour');
  closeBrew();
}
function dropCarry() { if (G.carry) { G.carry.mesh.parent && G.carry.mesh.parent.remove(G.carry.mesh); G.carry = null; } }
G.dropCarry = dropCarry;

// ------------------------------------------------------------------ Cozy Warmth
function makeAura() {
  const g = new THREE.Group();
  const rise = new Riser({ count: 26, origin: new THREE.Vector3(0, 0.2, 0), color: 0xffc860, size: 0.22, life: 1.6, rise: 1.1, spread: 0.55, additive: true, opacity: 0.9, drift: 0.1 });
  g.add(rise.points);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1.6, 1.0, 0.35), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(2.4, 2.8, 1); glow.position.y = 1.1; g.add(glow);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.2, 0.4), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  g.userData = { rise, glow, ring };
  return g;
}
function nearHeat() {
  const p = G.player;
  if (G.currentId === 'lodge' && G.current.hearth) return Math.hypot(p.x - G.current.hearth.x, p.z - G.current.hearth.z) < 4.2 ? 1 : 0;
  if (G.currentId === 'world' && G.current.firePits) for (const f of G.current.firePits) if (Math.hypot(p.x - f.pos.x, p.z - f.pos.z) < 3.2) return 0.6;
  return 0;
}
function updateWarmth(dt, t) {
  const p = G.player;
  const heat = nearHeat();
  const resting = heat && (p.action === 'sit' || (G.idleT || 0) > 1.5);
  if (resting) {
    C.restT += dt;
    if (C.restT > 2.5) {
      const was = G.warmth;
      G.warmth = Math.min(WARMTH_MAX * (heat < 1 ? 0.6 : 1), Math.max(G.warmth, 0) + dt * 40);
      if (was <= 0 && G.warmth > 0) { G.toast('🔥 Cozy Warmth! Higher jumps + longer glides', true); Audio.sfx('warm'); }
    }
  } else { C.restT = 0; if (G.warmth > 0) G.warmth = Math.max(0, G.warmth - dt); }
  if (G.warmth > 0 && G.warmth - dt <= 0 && !resting) G.toast('❄️ Your Cozy Warmth wore off');
  // aura follows the player
  if (!C.aura) C.aura = makeAura();
  const on = G.warmth > 0;
  if (on && C.aura.parent !== G.current.group) G.current.group.add(C.aura);
  if (!on && C.aura.parent) C.aura.parent.remove(C.aura);
  if (on) {
    const a = C.aura.userData, k = Math.min(1, G.warmth / 20);
    C.aura.position.set(p.x, p.y, p.z);
    a.rise.update(dt, t);
    a.glow.material.opacity = (0.22 + Math.sin(t * 3) * 0.06) * k;
    a.ring.material.opacity = 0.45 * k; a.ring.scale.setScalar(1 + Math.sin(t * 2.4) * 0.08);
  }
  if (G.ui.setWarmth) G.ui.setWarmth(G.warmth / WARMTH_MAX);
  // carried drinks cool off outside (slowly indoors)
  if (G.carry) {
    G.carry.temp -= dt * (G.currentId === 'lodge' ? 0.3 : 1.35);
    G.carry.steam.update(dt, t);
    G.carry.steam.points.visible = G.carry.temp > 25;
    if (G.carry.temp <= 0) { G.toast('🥶 Your drink went cold…'); dropCarry(); }
  }
  // orders slowly lose patience while you're in the café
  if (G.currentId === 'lodge') C.orders.forEach(o => { o.t = Math.min(o.patience, o.t + dt); });
}

// café visitors (extra customers sitting at tables)
function addVisitors(ctx) {
  if (ctx.id !== 'lodge' || ctx.cafeAdded) return;
  ctx.cafeAdded = true;
  ctx.interactables.push({ x: ctx.counter.x + 1.4, y: 0, z: ctx.counter.z, r: 2.6, label: 'Brew drinks (barista)', fn: openBrew, h: 2.6 });
  ctx.interactables.push({ x: ctx.hearth.x, y: 0, z: ctx.hearth.z + 2, r: 2.2, label: 'Warm up by the fire', fn: () => { G.act(G.player, 'sit'); G.player.rotY = Math.PI; }, when: () => G.player.action !== 'sit' });
}

export function init() {
  buildPanel();
  ensureOrders();
  if (G.current) addVisitors(G.current);
  hook('onRoomBuilt', addVisitors);
  hook('keyHandler', (e) => {
    if (G.mode !== 'brew') return false;
    if (e.code === 'Escape') { closeBrew(); return true; }
    const d = '1234'.indexOf(e.key); if (d >= 0) { pickBase(BASES[d].id); return true; }
    const q = 'QWERTY'.indexOf(e.key.toUpperCase()); if (q >= 0) { toggleTop(TOPPINGS[q].id); return true; }
    if (e.code === 'Enter') { const i = C.orders.findIndex(o => o.base === C.brewing.base && o.tops.length === C.brewing.tops.length && o.tops.every(t => C.brewing.tops.includes(t))); if (i >= 0) serve(i); return true; }
    return true;
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && G.mode === 'brew') closeBrew(); }, true);
  G.systems.push({ update: updateWarmth });
  Object.assign(C, { openBrew, closeBrew, pickBase, toggleTop, serve, pourToGo, recipeText, BASES, TOPPINGS, ensureOrders });
}
