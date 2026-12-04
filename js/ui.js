// DOM interface: title screen, HUD, dock, wardrobe, map, help.
import { HATS, SCARVES, PUFFS } from './penguin.js';
import { Audio } from './audio.js';

const $ = id => document.getElementById(id);
const hex = n => '#' + n.toString(16).padStart(6, '0');
const EMOTES = ['😊', '😂', '😍', '😎', '🎄', '🎅', '⛄', '❄️', '☕', '🎁', '🔔', '⭐', '❤️', '👋', '🐧'];

export function initUI(api) {
  const { save } = api;

  // ---------------- title screen ----------------
  let titleColor = save.colorIdx;
  $('title-name').value = save.name;
  const titleSw = $('title-colors');
  api.COLORS.forEach((c, i) => {
    const s = document.createElement('div');
    s.className = 'swatch' + (i === titleColor ? ' sel' : '');
    s.style.background = hex(c.hex); s.title = c.name;
    s.onclick = () => { titleColor = i; [...titleSw.children].forEach((el, j) => el.classList.toggle('sel', j === i)); api.applyOutfit({ colorIdx: i }); };
    titleSw.appendChild(s);
  });
  const startGame = () => {
    api.start($('title-name').value.trim().slice(0, 14), titleColor);
    $('title-screen').classList.add('gone');
    setTimeout(() => $('title-screen').remove(), 700);
    $('hud').classList.remove('hidden');
    syncToggles();
    updateStats();
  };
  $('play-btn').onclick = startGame;
  $('title-name').addEventListener('keydown', e => { if (e.key === 'Enter' && !$('play-btn').disabled) startGame(); e.stopPropagation(); });

  // ---------------- top bar ----------------
  function syncToggles() {
    $('btn-music').classList.toggle('off', !save.music);
    $('btn-sound').classList.toggle('off', !save.sfx);
    $('btn-sound').textContent = save.sfx ? '🔊' : '🔈';
    $('btn-quality').title = 'Graphics: ' + (save.quality === 'high' ? 'High (bloom + soft shadows)' : 'Fast');
    $('btn-quality').classList.toggle('off', save.quality !== 'high');
  }
  $('btn-music').onclick = () => { save.music = !save.music; api.persist(); Audio.setMusic(save.music); syncToggles(); };
  $('btn-sound').onclick = () => { save.sfx = !save.sfx; api.persist(); Audio.setSfx(save.sfx); syncToggles(); };
  $('btn-quality').onclick = () => { api.setQuality(save.quality === 'high' ? 'low' : 'high'); syncToggles(); api.toast(save.quality === 'high' ? '✨ High quality graphics' : '⚡ Fast graphics'); };
  $('btn-map').onclick = () => toggleModal('map-modal');
  $('btn-help').onclick = () => toggleModal('help-modal');

  function updateStats(bump = false) {
    $('coin-count').textContent = save.coins;
    $('gift-count').textContent = `${save.gifts.length}/${api.TOTAL_GIFTS}`;
    if (bump) { const p = $('coin-pill'); p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
  }

  // ---------------- dock & popovers ----------------
  const emoteMenu = $('emote-menu');
  EMOTES.forEach(em => {
    const b = document.createElement('button');
    b.className = 'emote-item'; b.textContent = em;
    b.onclick = () => { api.emote(em); Audio.sfx('pop'); closePopovers(); };
    emoteMenu.appendChild(b);
  });
  function closePopovers() { document.querySelectorAll('.popover').forEach(p => p.classList.remove('open')); }
  function togglePop(id) { const el = $(id); const open = !el.classList.contains('open'); closePopovers(); if (open) el.classList.add('open'); Audio.sfx('click'); }
  $('btn-emote').onclick = () => togglePop('emote-menu');
  $('btn-action').onclick = () => togglePop('action-menu');
  document.querySelectorAll('.action-btn').forEach(b => b.onclick = () => { api.action(b.dataset.action); closePopovers(); });
  $('btn-snowball').onclick = () => { api.toggleAim(); Audio.sfx('click'); };
  $('btn-style').onclick = () => { buildWardrobe(); toggleModal('style-modal'); };

  $('chat-wrap').addEventListener('submit', e => {
    e.preventDefault();
    const input = $('chat-input');
    const text = input.value.trim();
    if (text) api.chat(text);
    input.value = '';
    input.blur();
  });
  $('chat-input').addEventListener('keydown', e => { if (e.key === 'Escape') e.target.blur(); e.stopPropagation(); });

  // ---------------- modals ----------------
  function toggleModal(id) {
    const m = $(id);
    const open = !m.classList.contains('open');
    closeAll();
    if (open) { m.classList.add('open'); if (id === 'map-modal') renderMap(); }
    Audio.sfx('click');
  }
  function closeAll() { document.querySelectorAll('.modal').forEach(m => m.classList.remove('open')); closePopovers(); }
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { $(b.dataset.close).classList.remove('open'); Audio.sfx('click'); });
  document.querySelectorAll('.modal').forEach(m => m.addEventListener('pointerdown', e => { if (e.target === m) m.classList.remove('open'); }));

  // wardrobe
  function chipRow(container, items, key, extra) {
    container.innerHTML = '';
    items.forEach(it => {
      const c = document.createElement('button');
      c.className = 'chip' + (save[key] === it.id ? ' sel' : '');
      c.innerHTML = (it.hex !== undefined && it.id !== 'none' ? `<span class="dot" style="background:${hex(it.hex)}"></span>` : '') + it.label;
      c.onclick = () => { api.applyOutfit({ [key]: it.id }); Audio.sfx('pop'); buildWardrobe(); };
      container.appendChild(c);
    });
  }
  function buildWardrobe() {
    $('name-input').value = save.name;
    const sw = $('color-swatches'); sw.innerHTML = '';
    api.COLORS.forEach((c, i) => {
      const s = document.createElement('div');
      s.className = 'swatch' + (i === save.colorIdx ? ' sel' : '');
      s.style.background = hex(c.hex); s.title = c.name;
      s.onclick = () => { api.applyOutfit({ colorIdx: i }); Audio.sfx('pop'); buildWardrobe(); };
      sw.appendChild(s);
    });
    chipRow($('hat-options'), HATS, 'hat');
    chipRow($('scarf-options'), SCARVES, 'scarf');
    chipRow($('puff-options'), PUFFS, 'puff');
  }
  $('name-input').addEventListener('input', e => api.applyOutfit({ name: e.target.value.trim().slice(0, 14) || 'Penguin' }));
  $('name-input').addEventListener('keydown', e => e.stopPropagation());

  // map
  function renderMap() {
    const grid = $('map-grid'); grid.innerHTML = '';
    Object.entries(api.ROOMS).forEach(([id, r]) => {
      const found = r.gifts.filter((_, i) => save.gifts.includes(`${id}-${i}`)).length;
      const card = document.createElement('div');
      card.className = 'map-card' + (id === api.currentId ? ' here' : '');
      card.innerHTML = `<div class="map-icon">${r.icon}</div><div><h4>${r.name}</h4><p>${id === api.currentId ? '📍 You are here' : r.desc}</p><div class="gifts">🎁 ${found}/${r.gifts.length} gifts</div></div>`;
      card.onclick = () => { closeAll(); api.travel(id); };
      grid.appendChild(card);
    });
  }

  return {
    ready() { const b = $('play-btn'); b.disabled = false; b.textContent = 'Play ▶'; },
    setRoom(id) { const r = api.ROOMS[id]; $('room-icon').textContent = r.icon; $('room-name').textContent = r.name; },
    updateStats, toggleModal, closeAll, closePopovers
  };
}
