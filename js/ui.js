// DOM interface in "parchment & carved cedar": title screen, HUD (Coin Pouch, Atmosphere Sundial,
// hotkey wood-tags), the two-page Field Guide notebook and Photo Mode.
import * as THREE from 'three';
import { HATS, SCARVES, PUFFS } from './penguin.js';
import { Audio } from './audio.js';
import { G, hook } from './state.js';

const $ = id => document.getElementById(id);
const hex = n => '#' + n.toString(16).padStart(6, '0');
const EMOTES = ['😊', '😂', '😍', '😎', '🎄', '🎅', '⛄', '❄️', '☕', '🎁', '🔔', '⭐', '❤️', '👋', '🐧', '🎣'];
const ACCS = [{ value: 'none', label: 'None' }, { value: 'bow', label: '🎀 Bow' }, { value: 'bell', label: '🔔 Collar' }, { value: 'tophat', label: '🎩 Top Hat' }, { value: 'goggles', label: '🥽 Goggles' }];
const GIFT_HINTS = {
  town: ['behind a cabin', 'by the east lamps', 'near the Peaks trail'], forts: ['in a fort corner', 'past the targets', 'under the clock'],
  iceberg: ['on the berg rim', 'near the igloo', 'by the flag'], peaks: ['on the first ledges', 'mid-course', 'near the summit'], lodge: ['by the window', 'near the stage', 'by the door']
};
const ZONE_LABEL = { town: '🎄 Town Square', forts: '🏰 Snow Forts', iceberg: '🧊 Iceberg Harbor', peaks: '🏔️ Frosty Peaks', lodge: '☕ Cocoa Café' };
const FRAMES = [{ id: 'none', label: 'No frame' }, { id: 'postcard', label: '📮 Postcard' }, { id: 'polaroid', label: '🖼️ Polaroid' }, { id: 'stamp', label: '✉️ Stamp' }];

export function initUI(api) {
  const { save } = api;
  let guidePage = 'gear', guideOpen = false, stampSel = null;

  // ---------------- title screen ----------------
  let titleColor = save.colorIdx;
  $('title-name').value = save.name;
  const titleSw = $('title-colors');
  api.COLORS.forEach((c, i) => {
    const s = document.createElement('div');
    s.className = 'swatch' + (i === titleColor ? ' sel' : '');
    s.style.background = hex(c.hex); s.title = c.name;
    s.onclick = () => { titleColor = i; [...titleSw.children].forEach((el, j) => el.classList.toggle('sel', j === i)); api.applyOutfit({ colorIdx: i }); Audio.init(); Audio.sfx('pop'); };
    titleSw.appendChild(s);
  });
  const startGame = () => {
    api.start($('title-name').value.trim().slice(0, 14), titleColor);
    $('title-screen').classList.add('gone');
    setTimeout(() => $('title-screen').remove(), 700);
    $('hud').classList.remove('hidden');
    syncToggles(); updateStats();
  };
  $('play-btn').onclick = startGame;
  $('title-name').addEventListener('keydown', e => { if (e.key === 'Enter' && !$('play-btn').disabled) startGame(); e.stopPropagation(); });

  // ---------------- HUD ----------------
  function syncToggles() { $('btn-music').classList.toggle('off', !save.music); }
  $('btn-music').onclick = () => { save.music = !save.music; api.persist(); Audio.setMusic(save.music); syncToggles(); };
  $('btn-guide').onclick = () => toggleGuide();
  $('btn-photo').onclick = () => G.enterPhoto && G.enterPhoto();
  $('sundial').onclick = () => api.cycleAtmosphere();
  function updateStats(bump = false) {
    $('coin-count').textContent = save.coins;
    $('gift-count').textContent = `${save.gifts.length}/${api.TOTAL_GIFTS}`;
    if (bump) { const p = $('coin-pouch'); p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
    if (guideOpen) renderGuide();
  }
  function setAtmos(A) {
    $('atmos-icon').textContent = A.icon; $('atmos-name').textContent = A.label;
    const ang = { '☀️': -50, '🌅': 62, '🌌': 160 }[A.icon] ?? 0;
    document.querySelector('#sundial .gnomon').style.setProperty('--ang', ang + 'deg');
    if (guideOpen && guidePage === 'settings') renderGuide();
  }
  function setWarmth(k) {
    const w = $('warmth'); w.classList.toggle('off', k <= 0);
    $('warmth-fill').style.width = Math.round(Math.min(1, k) * 100) + '%';
  }
  // hotkey tags light up while in use
  const tags = [...document.querySelectorAll('#hotkeys .wood-tag')];
  G.systems.push({ update() {
    const p = G.player, k = G.keys;
    tags[0].classList.toggle('lit', !!(k.Space || p.gliding));
    tags[1].classList.toggle('lit', p.mode === 'slide');
    tags[2].classList.toggle('lit', !!p.ball);
    tags[3].classList.toggle('lit', !!k.KeyT);
  } });

  // emotes + chat
  const emoteMenu = $('emote-menu');
  EMOTES.forEach(em => {
    const b = document.createElement('button');
    b.className = 'emote-item'; b.textContent = em;
    b.onclick = () => { api.emote(em); Audio.sfx('pop'); closePopovers(); };
    emoteMenu.appendChild(b);
  });
  function closePopovers() { document.querySelectorAll('.popover').forEach(p => p.classList.remove('open')); }
  $('btn-emote').onclick = () => { const o = !emoteMenu.classList.contains('open'); closePopovers(); if (o) emoteMenu.classList.add('open'); Audio.sfx('click'); };
  $('chat-wrap').addEventListener('submit', e => {
    e.preventDefault();
    const input = $('chat-input'), text = input.value.trim();
    if (text) api.chat(text);
    input.value = ''; input.blur();
  });
  $('chat-input').addEventListener('keydown', e => { if (e.key === 'Escape') e.target.blur(); e.stopPropagation(); });

  // ---------------- Field Guide ----------------
  const guide = $('guide');
  function openGuide(page) {
    if (page) guidePage = page;
    if (G.mode !== 'play' && G.mode !== 'guide') return;
    guideOpen = true; G.mode = 'guide';
    guide.classList.remove('hidden');
    renderGuide(); Audio.sfx('page');
  }
  function closeGuide() {
    if (!guideOpen) return;
    guideOpen = false; if (G.mode === 'guide') G.mode = 'play';
    guide.classList.add('hidden'); Audio.sfx('page');
  }
  function toggleGuide(page) { if (guideOpen && (!page || page === guidePage)) closeGuide(); else openGuide(page); }
  $('guide-close').onclick = closeGuide;
  guide.addEventListener('pointerdown', e => { if (e.target === guide) closeGuide(); });
  guide.querySelectorAll('.bm').forEach(b => b.onclick = () => { guidePage = b.dataset.page; renderGuide(); Audio.sfx('page'); });
  guide.addEventListener('keydown', e => e.stopPropagation());
  addEventListener('keydown', e => { if (guideOpen && e.code === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); closeGuide(); } }, true);

  function renderGuide() {
    guide.querySelectorAll('.bm').forEach(b => b.classList.toggle('on', b.dataset.page === guidePage));
    const L = $('page-left'), R = $('page-right');
    ({ gear: pageGear, stamps: pageStamps, quests: pageQuests, settings: pageSettings })[guidePage](L, R);
  }
  // delegate clicks inside the pages
  guide.addEventListener('click', e => {
    const b = e.target.closest('[data-do]'); if (!b || b.classList.contains('locked')) return;
    const [act, v] = [b.dataset.do, b.dataset.v];
    const S = G.Shop;
    if (act === 'color') { api.applyOutfit({ colorIdx: +v }); Audio.sfx('pop'); }
    else if (act === 'hat') { api.applyOutfit({ hat: v }); Audio.sfx('pop'); }
    else if (act === 'scarf') { api.applyOutfit({ scarf: v }); Audio.sfx('pop'); }
    else if (act === 'puff') { api.applyOutfit({ puff: v }); Audio.sfx('pop'); }
    else if (act === 'acc') { api.applyOutfit({ puffAcc: v }); Audio.sfx('pop'); }
    else if (act === 'perk' && S) S.togglePerk(v);
    else if (act === 'trail') { save.trail = !save.trail; api.persist(); Audio.sfx('click'); }
    else if (act === 'buy' && S) S.buy(v);
    else if (act === 'equip' && S) { S.equip(v); Audio.sfx('pop'); }
    else if (act === 'stamp') { stampSel = v; Audio.sfx('page'); }
    else if (act === 'quality') { api.setQuality(v); Audio.sfx('click'); }
    else if (act === 'atmos') { api.setAtmosphere(v); Audio.sfx('click'); }
    else if (act === 'frame') { save.frame = v; api.persist(); applyFrame(); Audio.sfx('click'); }
    else if (act === 'photo') { closeGuide(); setTimeout(() => G.enterPhoto(), 50); return; }
    else if (act === 'musicOn') { save.music = !save.music; api.persist(); Audio.setMusic(save.music); syncToggles(); }
    else return;
    renderGuide();
  });
  guide.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'vol-music') { save.musicVol = +t.value / 100; Audio.setVolumes(save.musicVol, undefined); api.persist(); }
    if (t.id === 'vol-sfx') { save.sfxVol = +t.value / 100; Audio.setVolumes(undefined, save.sfxVol); api.persist(); }
    if (t.id === 'name-input') api.applyOutfit({ name: t.value.trim().slice(0, 14) || 'Penguin' });
  });
  guide.addEventListener('change', e => { if (e.target.id === 'vol-sfx') Audio.sfx('coin'); });

  const owns = (cat, v) => !G.Shop || G.Shop.ownsValue(cat, v);
  function chip(act, v, label, sel, locked, dot) {
    return `<button class="chip ${sel ? 'sel' : ''} ${locked ? 'locked' : ''}" data-do="${act}" data-v="${v}" ${locked ? 'title="Buy it at the Outfitter"' : ''}>${dot !== undefined ? `<span class="dot" style="background:${hex(dot)}"></span>` : ''}${label}${locked ? ' 🔒' : ''}</button>`;
  }
  function pageGear(L, R) {
    const perks = (G.Shop ? G.Shop.ITEMS.filter(i => i.cat === 'perk' && save.owned.includes(i.id)) : []);
    L.innerHTML = `<h2>🧣 Wardrobe</h2><p class="sub">Everything you own. Locked bits are sold at the Outfitter →</p>
      <h3>Name</h3><input id="name-input" type="text" maxlength="14" value="${(save.name || 'Penguin').replace(/"/g, '')}" />
      <h3>Feather colour</h3><div class="swatch-row">${api.COLORS.map((c, i) => `<div class="swatch ${i === save.colorIdx ? 'sel' : ''}" data-do="color" data-v="${i}" style="background:${hex(c.hex)}" title="${c.name}"></div>`).join('')}</div>
      <h3>Hat</h3><div class="chips">${HATS.filter(h => !h.npc && (h.id !== 'summit' || owns('hat', 'summit'))).map(h => chip('hat', h.id, h.label, save.hat === h.id, !owns('hat', h.id))).join('')}</div>
      <h3>Scarf</h3><div class="chips">${SCARVES.map(s => chip('scarf', s.id, s.label, save.scarf === s.id, !owns('scarf', s.id), s.hex)).join('')}</div>
      <h3>Snowpuff</h3><div class="chips">${PUFFS.map(p => chip('puff', p.id, p.label, save.puff === p.id, !owns('puff', p.id), p.hex)).join('')}</div>
      <h3>Snowpuff accessory</h3><div class="chips">${ACCS.map(a => chip('acc', a.value, a.label, (save.puffAcc || 'none') === a.value, !owns('acc', a.value))).join('')}</div>
      <h3>Traversal perks</h3>${perks.length ? `<div class="chips">${perks.map(p => chip('perk', p.id, `${p.icon} ${p.name}: ${save.perks[p.id] ? 'ON' : 'off'}`, save.perks[p.id])).join('')}</div>` : '<p class="sub">No perks yet — the Belly-Board, Long-Tail Scarf and Snow-Cannon Mittens change how you move!</p>'}
      ${save.owned.includes('aurora-trail') ? `<h3>Trophies</h3><div class="chips">${chip('trail', 1, `✨ Aurora Trail: ${save.trail ? 'ON' : 'off'}`, save.trail)}</div>` : ''}`;
    if (!G.Shop) { R.innerHTML = '<h2>🏪 The Outfitter</h2><p class="sub">The shop is closed right now.</p>'; return; }
    const S = G.Shop, at = S.atCounter();
    const cats = [['perk', 'Traversal perks'], ['hat', 'Hats'], ['scarf', 'Scarves'], ['puff', 'Snowpuffs'], ['acc', 'Snowpuff accessories']];
    const fishName = id => { const f = (G.FISH || []).find(x => x.id === id); return f ? `${f.icon} ${f.name}` : id; };
    const priceTxt = it => `🪙 <span class="${save.coins < it.price ? 'miss' : ''}">${it.price}</span>` + Object.entries(it.trade || {}).map(([f, n]) => ` + <span class="${((save.catches[f] || {}).n || 0) < n ? 'miss' : ''}">${n}× ${fishName(f)}</span>`).join('');
    R.innerHTML = `<h2>🏪 The Outfitter</h2><p class="sub">Pay with coins and rare catches from your Stamp Book.</p>
      <div class="shop-note ${at ? 'ok' : ''}">${at ? '🛎️ You\'re at the counter. Have a browse!' : '📍 Visit the Outfitter in Town Square to buy. You can still look!'}</div>
      ${cats.map(([c, title]) => `<div class="shop-cat">${title}</div><div class="shop-list">${S.ITEMS.filter(i => i.cat === c && !i.trophy).map(it => {
        const own = save.owned.includes(it.id);
        return `<div class="shop-item ${own ? 'owned' : ''}"><span class="si-ico">${it.icon}</span><div><b>${it.name}</b><small>${it.desc}</small><span class="price">${own ? '✔ Owned' : priceTxt(it)}</span></div>
          ${own ? (c === 'perk' ? '' : `<button class="wood-tag small" data-do="equip" data-v="${it.id}">Wear</button>`) : `<button class="wood-tag small" data-do="buy" data-v="${it.id}" ${!at || !S.canAfford(it) ? 'disabled' : ''}>Buy</button>`}</div>`;
      }).join('')}</div>`).join('')}
      <div class="shop-cat">Time-trial trophies</div><div class="shop-list">${S.ITEMS.filter(i => i.trophy).map(it => `<div class="shop-item ${save.owned.includes(it.id) ? 'owned' : ''}"><span class="si-ico">${it.icon}</span><div><b>${it.name}</b><small>${it.desc}</small><span class="price">${save.owned.includes(it.id) ? '✔ Earned' : '🥇 Win gold on the Frosty Peaks'}</span></div></div>`).join('')}</div>`;
  }
  function stampHTML(f) {
    const c = save.catches[f.id];
    const known = c && c.total > 0;
    return `<div class="stamp r-${f.rarity} ${known ? '' : 'unknown'}" data-do="stamp" data-v="${f.id}">${known && c.n ? `<span class="st-n">×${c.n}</span>` : ''}
      <span class="st-ico">${f.icon}</span><span class="st-name">${known ? f.name : '???'}</span>
      <span class="st-meta">${known ? `${c.best} kg · ${G.FISH_SIZES[c.bestSize]}` : f.rarity}</span></div>`;
  }
  function pageStamps(L, R) {
    const F = G.FISH || [];
    const found = F.filter(f => (save.catches[f.id] || {}).total > 0).length;
    const total = Object.values(save.catches).reduce((a, c) => a + (c.total || 0), 0);
    const sel = F.find(f => f.id === stampSel);
    const selC = sel && save.catches[sel.id];
    L.innerHTML = `<h2>🐟 Fish &amp; Oddities</h2><p class="sub">${found}/${F.length} stamps · ${total} catches so far</p>
      <div class="rarity-legend"><span><i style="border-color:#3E2716"></i>Common</span><span><i style="border-color:#3F7A4A"></i>Uncommon</span><span><i style="border-color:#4A78B8"></i>Rare</span><span><i style="border-color:#E5A92B"></i>Legendary</span></div>
      <h3>Stamps</h3><div class="stamps">${F.slice(0, 8).map(stampHTML).join('')}</div>`;
    R.innerHTML = `<h3 style="margin-top:4px">More stamps</h3><div class="stamps">${F.slice(8).map(stampHTML).join('')}</div>
      <div class="stamp-detail">${sel ? (selC && selC.total ? `<b>${sel.icon} ${sel.name}</b> — ${sel.desc}<br>Best: <b>${selC.best} kg</b> (${G.FISH_SIZES[selC.bestSize]}) · caught ${selC.total}× · in your bag: ${selC.n}` : `<b>???</b> — ${hintFor(sel)}`) : '<span class="hand">Tap a stamp for notes. Cast a line at the harbor ice holes, the iceberg, or off the Lighthouse Pier!</span>'}</div>`;
  }
  function hintFor(f) {
    const where = { harbor: 'the harbor ice holes', berg: 'the iceberg hole', deep: 'the deep water off the Lighthouse Pier', any: 'any fishing spot' }[f.where];
    const when = f.when === 'night' ? ' — only after dark' : f.when === 'sunset' ? ' — from sunset on' : '';
    return `Said to bite at ${where}${when}.`;
  }
  function pageQuests(L, R) {
    const Q = G.QUESTS || [];
    L.innerHTML = `<h2>📜 Quests</h2><p class="sub">Look for <b>!</b> over a penguin's head and press <kbd>F</kbd> to talk.</p>` + Q.map(q => {
      const s = G.questState(q.id);
      return `<div class="quest">${s.done ? '<div class="wax">DONE</div>' : ''}<b>${q.icon} ${q.name}</b><div class="q-blurb">${q.blurb} — <i>${q.giver}</i></div>
        <ol>${q.steps.map((st, i) => `<li class="${s.done || i < s.step ? 'done' : i === s.step && s.step > 0 ? 'cur' : ''}">${i <= s.step || s.done ? st.text : '…'}</li>`).join('')}</ol>
        <div class="q-reward">Reward: 🪙 ${q.reward}</div></div>`;
    }).join('');
    const zones = ['town', 'forts', 'iceberg', 'peaks', 'lodge'];
    const medal = save.medals.peaks;
    R.innerHTML = `<h2>🎁 The 15 Gifts</h2><p class="sub">${save.gifts.length}/${api.TOTAL_GIFTS} found — your Snowpuff points when one is near!</p>` +
      zones.map(z => `<h3>${ZONE_LABEL[z]}</h3><div class="gift-grid">${api.ROOMS[z].gifts.map((_, i) => {
        const f = save.gifts.includes(`${z}-${i}`);
        return `<div class="gift-slot ${f ? 'found' : ''}"><span class="gs-ico">🎁</span>${f ? 'Found!' : GIFT_HINTS[z][i]}${f ? '<div class="wax">✓</div>' : ''}</div>`;
      }).join('')}</div>`).join('') +
      `<h3>🏅 Records</h3><div class="medal-row"><span>🏔️ Peaks: ${save.parkourBest ? save.parkourBest.toFixed(1) + 's' : '—'} ${medal ? { gold: '🥇', silver: '🥈', bronze: '🥉' }[medal] : ''}</span><span>❄️ Blitz best: ${save.blitzBest || 0}</span><span>☕ Drinks served: ${save.brewed || 0}</span><span>📷 Photos: ${save.photos || 0}</span></div>`;
  }
  function pageSettings(L, R) {
    const atm = api.atmos;
    L.innerHTML = `<h2>📷 Photo Mode</h2><p class="sub">Hides the HUD and gives you a free orbit camera. Snap a postcard!</p>
      <button class="big-btn" data-do="photo" style="margin-top:4px">Open Photo Mode <kbd>P</kbd></button>
      <h3>Postcard frame</h3><div class="frames">${FRAMES.map(f => `<div class="frame-opt ${(save.frame || 'none') === f.id ? 'sel' : ''}" data-do="frame" data-v="${f.id}">${f.label}</div>`).join('')}</div>
      <h3>Atmosphere</h3><div class="chips">${Object.entries(api.ATMOS).map(([k, A]) => chip('atmos', k, `${A.icon} ${A.label}`, atm === k)).join('')}</div>
      <p class="sub" style="margin-top:8px">Or click the sundial / press <kbd>N</kbd>.</p>`;
    R.innerHTML = `<h2>⚙️ Settings</h2>
      <h3>Graphics</h3><div class="chips">${['low', 'med', 'high'].map(q => chip('quality', q, { low: '⚡ Low', med: '✨ Medium', high: '🌟 High' }[q], save.quality === q)).join('')}</div>
      <h3>Audio</h3>
      <div class="setting"><span>🎵 Music ${chip('musicOn', 1, save.music ? 'on' : 'off', save.music)}</span><input id="vol-music" type="range" min="0" max="100" value="${Math.round((save.musicVol ?? 0.6) * 100)}"></div>
      <div class="setting"><span>🔔 Sound effects</span><input id="vol-sfx" type="range" min="0" max="100" value="${Math.round((save.sfxVol ?? 0.8) * 100)}"></div>
      <h3>Controls</h3><div class="controls-list">
        <kbd>WASD</kbd> waddle · <kbd>Drag</kbd> look · <kbd>Wheel</kbd> zoom<br>
        <kbd>Space</kbd> jump · hold in the air to <b>glide</b> (warm updrafts lift you!)<br>
        <kbd>Shift</kbd>/<kbd>Right-click</kbd> belly slide · <kbd>Space</kbd> while sliding = momentum hop<br>
        <kbd>E</kbd> (hold, in snow) roll a snowball · stack three for a snowman<br>
        <kbd>T</kbd> throw · <kbd>F</kbd> interact · <kbd>1-4</kbd> wave/dance/sit/cheer<br>
        <kbd>Tab</kbd> Field Guide · <kbd>P</kbd> photo · <kbd>N</kbd> atmosphere · <kbd>Enter</kbd> chat</div>`;
  }

  // ---------------- Photo Mode ----------------
  const photoUI = $('photo-ui'), frameEl = $('photo-frame');
  const ph = { yaw: 0, pitch: 0.3, dist: 7, target: new THREE.Vector3(), drag: null };
  function applyFrame() {
    const f = save.frame || 'none';
    frameEl.className = f === 'none' ? '' : 'f-' + f;
    frameEl.dataset.caption = `${G.player.name} · ${(api.ZONE_INFO[G.zone] || {}).name || 'Snowdrift Valley'}`;
    $('frame-name').textContent = FRAMES.find(x => x.id === f).label;
  }
  G.enterPhoto = () => {
    if (G.mode !== 'play') return;
    G.mode = 'photo';
    const c = G.getCam();
    ph.yaw = c.yaw; ph.pitch = Math.max(0.05, c.pitch * 0.7); ph.dist = Math.min(9, c.dist * 0.7);
    ph.target.set(G.player.x, G.player.y + 1.1, G.player.z);
    document.body.classList.add('photo');
    photoUI.classList.remove('hidden');
    applyFrame(); Audio.sfx('click');
  };
  G.exitPhoto = () => {
    if (G.mode !== 'photo') return;
    G.mode = 'play'; document.body.classList.remove('photo'); photoUI.classList.add('hidden');
  };
  G.photoCam = (dt, cam) => {
    const k = G.keys, s = Math.sin(ph.yaw), c = Math.cos(ph.yaw);
    const mx = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), mz = (k.KeyS ? 1 : 0) - (k.KeyW ? 1 : 0);
    if (mx || mz) { ph.target.x += (mx * c + mz * s) * dt * 6; ph.target.z += (-mx * s + mz * c) * dt * 6; }
    if (k.KeyQ) ph.target.y -= dt * 3;
    if (k.KeyE) ph.target.y += dt * 3;
    const cp = Math.cos(ph.pitch);
    cam.position.set(ph.target.x + s * cp * ph.dist, ph.target.y + Math.sin(ph.pitch) * ph.dist, ph.target.z + c * cp * ph.dist);
    cam.lookAt(ph.target);
  };
  hook('pointerHandler', (e, phase) => {
    if (G.mode !== 'photo') return false;
    if (phase === 'down') ph.drag = { x: e.clientX, y: e.clientY, yaw: ph.yaw, pitch: ph.pitch };
    if (phase === 'up') ph.drag = null;
    return true;
  });
  addEventListener('pointermove', e => {
    if (G.mode !== 'photo' || !ph.drag) return;
    ph.yaw = ph.drag.yaw - (e.clientX - ph.drag.x) * 0.006;
    ph.pitch = THREE.MathUtils.clamp(ph.drag.pitch + (e.clientY - ph.drag.y) * 0.005, -0.25, 1.45);
  });
  addEventListener('wheel', e => { if (G.mode === 'photo') ph.dist = THREE.MathUtils.clamp(ph.dist * (1 + Math.sign(e.deltaY) * 0.1), 2, 40); }, { passive: true });
  hook('keyHandler', e => {
    if (G.mode !== 'photo') return false;
    if (e.code === 'KeyP') { G.exitPhoto(); return true; }
    const d = '1234'.indexOf(e.key); if (d >= 0) { save.frame = FRAMES[d].id; api.persist(); applyFrame(); Audio.sfx('click'); return true; }
    if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) { e.preventDefault(); snap(); return true; }
    return true;
  });
  function snap() {
    // render and read the canvas in the same task, then paint the postcard frame on top
    requestAnimationFrame(() => {
      if (G.renderNow) G.renderNow();
      const src = G.renderer.domElement;
      const cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height;
      const g = cv.getContext('2d');
      g.drawImage(src, 0, 0);
      drawFrame(g, cv.width, cv.height, save.frame || 'none');
      save.photos = (save.photos || 0) + 1; api.persist();
      $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
      Audio.sfx('shutter');
      cv.toBlob(b => {
        if (!b) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b); a.download = `snowdrift-postcard-${save.photos}.png`;
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      });
      api.toast(`📷 Postcard #${save.photos} saved!`, true);
      if (G.onPhoto) G.onPhoto();
    });
  }
  function drawFrame(g, w, h, f) {
    const u = w / 1000;
    g.lineJoin = 'round';
    if (f === 'postcard') {
      g.lineWidth = 44 * u; g.strokeStyle = '#F7F1E3'; g.strokeRect(22 * u, 22 * u, w - 44 * u, h - 44 * u);
      g.lineWidth = 5 * u; g.strokeStyle = '#3E2716'; g.strokeRect(44 * u, 44 * u, w - 88 * u, h - 88 * u);
      g.save(); g.translate(70 * u, h - 70 * u); g.rotate(-0.05);
      g.font = `700 ${56 * u}px Fredoka, sans-serif`; g.lineWidth = 10 * u; g.strokeStyle = '#3E2716'; g.fillStyle = '#fff';
      g.strokeText('Greetings from Snowdrift Valley!', 0, 0); g.fillText('Greetings from Snowdrift Valley!', 0, 0); g.restore();
    } else if (f === 'polaroid') {
      g.fillStyle = '#FFFDF6';
      g.fillRect(0, 0, w, 40 * u); g.fillRect(0, 0, 40 * u, h); g.fillRect(w - 40 * u, 0, 40 * u, h); g.fillRect(0, h - 150 * u, w, 150 * u);
      g.font = `600 ${44 * u}px Fredoka, sans-serif`; g.fillStyle = '#4A78B8'; g.textAlign = 'center';
      g.fillText(frameEl.dataset.caption || 'Snowdrift Valley', w / 2, h - 60 * u);
    } else if (f === 'stamp') {
      g.lineWidth = 36 * u; g.strokeStyle = '#FFFDF6'; g.strokeRect(18 * u, 18 * u, w - 36 * u, h - 36 * u);
      g.setLineDash([14 * u, 10 * u]); g.lineWidth = 5 * u; g.strokeStyle = 'rgba(92,58,33,.7)'; g.strokeRect(44 * u, 44 * u, w - 88 * u, h - 88 * u); g.setLineDash([]);
      g.font = `700 ${54 * u}px Fredoka, sans-serif`; g.fillStyle = '#B8323A'; g.textAlign = 'right'; g.fillText('❄ 25¢', w - 70 * u, 110 * u);
    }
  }

  // ---------------- modal compatibility (main.js calls these) ----------------
  function toggleModal(id) { if (id === 'map-modal') toggleGuide('quests'); }
  function closeAll() { closeGuide(); closePopovers(); }

  return {
    ready() { const b = $('play-btn'); b.disabled = false; b.textContent = 'Play ▶'; },
    setRoom(id) { const r = api.ZONE_INFO[id] || { icon: '❄️', name: id }; $('room-icon').textContent = r.icon; $('room-name').textContent = r.name; },
    updateStats, toggleModal, closeAll, closePopovers, toggleGuide, openGuide, closeGuide,
    refreshGuide() { if (guideOpen) renderGuide(); }, setAtmos, setWarmth
  };
}
