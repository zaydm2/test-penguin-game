// Web Audio synth: surface-aware SFX + adaptive zone music that crossfades between three beds:
//   town  → soft marimba arpeggios (original progression)
//   cafe  → muffled warm chords + fireplace/vinyl crackle
//   peaks → wind bed + pentatonic wind chimes
// Everything is synthesized, so there are no audio files to load.
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12); // midi → Hz

export const Audio = {
  ctx: null, master: null, musicGain: null, sfxGain: null,
  sfxOn: true, musicOn: true, musicVol: 0.6, sfxVol: 0.8,
  zone: 'town', beds: {}, sched: null, nextT: 0, step: 0, noiseBuf: null,

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = 0.9; this.master.connect(c.destination);
    this.sfxGain = c.createGain(); this.sfxGain.connect(this.master);
    this.musicGain = c.createGain(); this.musicGain.connect(this.master);
    // shared noise buffer (2 s) for crunches, wind, crackle
    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // soft echo shared by the music beds
    const delay = c.createDelay(); delay.delayTime.value = 0.32;
    const fb = c.createGain(); fb.gain.value = 0.28;
    const wet = c.createGain(); wet.gain.value = 0.3;
    delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(this.musicGain);
    // three beds, each its own gain so we can crossfade
    for (const k of ['town', 'cafe', 'peaks']) {
      const g = c.createGain(); g.gain.value = k === this.zone ? 1 : 0.0001;
      g.connect(this.musicGain); g.connect(delay);
      this.beds[k] = g;
    }
    // café bed is played through a low-pass "through the wall" filter
    this.cafeLP = c.createBiquadFilter(); this.cafeLP.type = 'lowpass'; this.cafeLP.frequency.value = 900; this.cafeLP.connect(this.beds.cafe);
    // peaks: a looping wind bed
    const wind = c.createBufferSource(); wind.buffer = this.noiseBuf; wind.loop = true;
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 520; wf.Q.value = 0.7;
    const wg = c.createGain(); wg.gain.value = 0.05;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.13; const lg = c.createGain(); lg.gain.value = 260;
    lfo.connect(lg); lg.connect(wf.frequency); lfo.start();
    wind.connect(wf); wf.connect(wg); wg.connect(this.beds.peaks); wind.start();
    this.applyVolumes();
    this.startMusic();
  },

  // ------------------------------------------------------------ volumes / zones
  setVolumes(music, sfx) {
    if (music !== undefined) this.musicVol = music;
    if (sfx !== undefined) this.sfxVol = sfx;
    this.applyVolumes();
  },
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(this.musicOn ? this.musicVol * 0.5 : 0, t, 0.1);
    this.sfxGain.gain.setTargetAtTime(this.sfxOn ? this.sfxVol : 0, t, 0.05);
  },
  setMusic(on) { this.musicOn = on; this.init(); this.applyVolumes(); },
  setSfx(on) { this.sfxOn = on; this.applyVolumes(); },
  // map gameplay zones to music beds and crossfade over ~2.5 s
  setZone(z) {
    const bed = z === 'lodge' || z === 'cafe' ? 'cafe' : (z === 'peaks' || z === 'chute') ? 'peaks' : 'town';
    this.zone = bed;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [k, g] of Object.entries(this.beds)) g.gain.setTargetAtTime(k === bed ? 1 : 0.0001, t, 0.9);
  },

  // ------------------------------------------------------------ primitives
  tone(freq, { type = 'sine', dur = 0.15, vol = 0.08, slide = null, delay = 0, out = null, attack = 0.01, at = null } = {}) {
    if (!this.ctx) return;
    const t = at !== null ? at : this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  },
  noise(dur = 0.08, vol = 0.05, freq = 1200, { type = 'lowpass', q = 0.8, at = null, out = null, attack = 0.004 } = {}) {
    if (!this.ctx) return;
    const t = at !== null ? at : this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(out || this.sfxGain);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  },

  // ------------------------------------------------------------ SFX
  sfx(name) {
    if (!this.ctx || !this.sfxOn) return;
    switch (name) {
      case 'click': this.tone(660, { dur: 0.06, vol: 0.05, slide: 880 }); this.noise(0.03, 0.04, 2500, { type: 'bandpass' }); break;
      case 'pop': this.tone(420, { type: 'triangle', dur: 0.1, vol: 0.08, slide: 700 }); break;
      case 'step': this.footstep('snow'); break;
      case 'whoosh': this.noise(0.25, 0.07, 1800, { type: 'bandpass', attack: 0.06 }); this.tone(380, { dur: 0.18, vol: 0.03, slide: 160 }); break;
      case 'splat': this.noise(0.14, 0.12, 700); this.tone(200, { type: 'triangle', dur: 0.12, vol: 0.06, slide: 80 }); break;
      case 'door': this.noise(0.12, 0.08, 400); [523, 659, 784].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.25, vol: 0.05, delay: 0.05 + i * 0.07 })); break;
      case 'gift': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, { type: 'sine', dur: 0.4, vol: 0.07, delay: i * 0.07 })); this.tone(2093, { dur: 0.6, vol: 0.03, delay: 0.3 }); break;
      case 'coin': this.tone(988, { type: 'square', dur: 0.08, vol: 0.03 }); this.tone(1319, { type: 'square', dur: 0.25, vol: 0.03, delay: 0.08 }); break;
      case 'chat': this.tone(880, { dur: 0.05, vol: 0.03 }); this.tone(1175, { dur: 0.08, vol: 0.03, delay: 0.05 }); break;
      case 'jump': this.tone(480, { type: 'triangle', dur: 0.14, vol: 0.05, slide: 980 }); break;
      case 'boing': this.tone(180, { type: 'sine', dur: 0.4, vol: 0.1, slide: 760 }); this.tone(360, { type: 'triangle', dur: 0.3, vol: 0.03, slide: 1200 }); break;
      case 'land': this.noise(0.12, 0.08, 600); break;
      case 'checkpoint': [659, 880, 1175, 1568].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.22, vol: 0.06, delay: i * 0.06 })); break;
      case 'beep': this.tone(784, { type: 'square', dur: 0.12, vol: 0.035 }); break;
      case 'go': this.tone(1175, { type: 'square', dur: 0.32, vol: 0.04 }); this.tone(1568, { type: 'triangle', dur: 0.4, vol: 0.04, delay: 0.05 }); break;
      case 'hit': this.tone(1047, { type: 'triangle', dur: 0.1, vol: 0.06 }); this.tone(1568, { type: 'triangle', dur: 0.18, vol: 0.05, delay: 0.06 }); break;
      case 'fall': this.tone(700, { type: 'sine', dur: 0.6, vol: 0.06, slide: 140 }); break;
      case 'fanfare': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.3, vol: 0.07, delay: i * 0.12 })); break;
      case 'chime': [1568, 2093, 2637].forEach((f, i) => this.tone(f, { dur: 1.4, vol: 0.035, delay: i * 0.09, attack: 0.005 })); break;
      case 'ring': [1319, 1760, 2637].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.35, vol: 0.04, delay: i * 0.05 })); break;
      case 'splash': this.noise(0.5, 0.14, 1400, { attack: 0.01 }); this.noise(0.3, 0.06, 3500, { type: 'highpass' }); this.tone(300, { dur: 0.25, vol: 0.04, slide: 90 }); break;
      case 'plop': this.tone(520, { dur: 0.12, vol: 0.06, slide: 220 }); this.noise(0.1, 0.04, 1800, { type: 'bandpass' }); break;
      case 'cast': this.noise(0.3, 0.05, 2600, { type: 'bandpass', attack: 0.05 }); this.tone(900, { dur: 0.25, vol: 0.02, slide: 1800 }); break;
      case 'bite': this.tone(220, { type: 'square', dur: 0.08, vol: 0.04 }); this.tone(330, { type: 'square', dur: 0.08, vol: 0.04, delay: 0.1 }); break;
      case 'reel': this.noise(0.05, 0.03, 4000, { type: 'highpass' }); this.tone(1400 + Math.random() * 200, { type: 'square', dur: 0.02, vol: 0.012 }); break;
      case 'snap': this.noise(0.12, 0.1, 3000, { type: 'highpass' }); this.tone(600, { type: 'sawtooth', dur: 0.15, vol: 0.03, slide: 120 }); break;
      case 'pour': this.noise(0.7, 0.05, 900, { type: 'bandpass', q: 2, attack: 0.08 }); break;
      case 'sizzle': this.noise(0.6, 0.03, 5000, { type: 'highpass' }); break;
      case 'warm': [392, 494, 587, 784].forEach((f, i) => this.tone(f, { dur: 0.9, vol: 0.04, delay: i * 0.08, attack: 0.08 })); break;
      case 'buy': this.tone(1319, { type: 'square', dur: 0.06, vol: 0.03 }); this.tone(1760, { type: 'square', dur: 0.06, vol: 0.03, delay: 0.06 }); this.tone(2637, { dur: 0.4, vol: 0.04, delay: 0.12 }); break;
      case 'page': this.noise(0.18, 0.05, 3000, { type: 'bandpass', q: 0.5, attack: 0.03 }); break;
      case 'shutter': this.noise(0.05, 0.1, 3000, { type: 'highpass' }); this.noise(0.06, 0.07, 1500, { at: this.ctx.currentTime + 0.08 }); break;
      case 'kick': this.noise(0.08, 0.08, 900); this.tone(160, { type: 'triangle', dur: 0.1, vol: 0.05, slide: 90 }); break;
      case 'quest': [523, 784, 1047, 1319].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.5, vol: 0.05, delay: i * 0.1 })); break;
      case 'error': this.tone(220, { type: 'square', dur: 0.15, vol: 0.03 }); this.tone(180, { type: 'square', dur: 0.2, vol: 0.03, delay: 0.12 }); break;
    }
  },

  // surface-aware footsteps
  footstep(surf = 'snow') {
    if (!this.ctx || !this.sfxOn) return;
    const r = Math.random();
    switch (surf) {
      case 'wood': // hollow board thunk
        this.tone(140 + r * 30, { type: 'triangle', dur: 0.09, vol: 0.07 });
        this.noise(0.04, 0.04, 1800, { type: 'bandpass', q: 3 });
        break;
      case 'stone':
        this.noise(0.05, 0.05, 2400, { type: 'bandpass', q: 2 });
        this.tone(320 + r * 60, { type: 'triangle', dur: 0.04, vol: 0.025 });
        break;
      case 'ice': case 'chute': // glassy tick
        this.tone(1900 + r * 500, { dur: 0.05, vol: 0.02 });
        this.noise(0.04, 0.025, 5000, { type: 'highpass' });
        break;
      default: // packed-snow crunch: two quick grainy bursts
        this.noise(0.09, 0.05, 1100 + r * 600, { attack: 0.012 });
        this.noise(0.06, 0.025, 2600, { type: 'bandpass', q: 1.5, at: this.ctx.currentTime + 0.025 });
    }
  },
  // called every ~0.18 s while belly sliding: a hiss whose brightness follows speed
  slide(speed, surf) {
    if (!this.ctx || !this.sfxOn) return;
    const k = Math.min(1, speed / 20);
    const ice = surf === 'ice' || surf === 'chute';
    this.noise(0.26, 0.018 + k * 0.04, (ice ? 3200 : 1300) + k * 1800, { type: 'bandpass', q: 0.6, attack: 0.08 });
  },
  roll(r) {
    if (!this.ctx || !this.sfxOn) return;
    this.noise(0.28, 0.03 + r * 0.02, 700 - r * 250, { attack: 0.08 });
  },
  // typewriter blip for speech bubbles; seed gives each NPC its own voice
  blip(seed = 0) {
    if (!this.ctx || !this.sfxOn) return;
    const base = 420 + (seed % 7) * 70;
    this.tone(base + Math.random() * 60, { type: seed % 2 ? 'triangle' : 'square', dur: 0.04, vol: seed % 2 ? 0.035 : 0.014 });
  },

  // ------------------------------------------------------------ adaptive music
  // A look-ahead scheduler writes ~0.4 s of notes at a time into all three beds; the zone gains
  // decide which one you hear, so crossfades are seamless.
  startMusic() {
    if (!this.ctx || this.sched) return;
    this.nextT = this.ctx.currentTime + 0.1; this.step = 0;
    this.sched = setInterval(() => this.schedule(), 120);
  },
  stopMusic() { clearInterval(this.sched); this.sched = null; },
  schedule() {
    if (!this.ctx || !this.musicOn) return;
    const BEAT = 0.26; // eighth note
    // I – vi – IV – V in D major, with a sus color on the V
    const chords = [[62, 66, 69, 74], [59, 62, 66, 71], [55, 59, 62, 67], [57, 61, 64, 69]];
    while (this.nextT < this.ctx.currentTime + 0.45) {
      const t = this.nextT, s = this.step;
      const bar = Math.floor(s / 16) % 4, ch = chords[bar], i = s % 16;
      // ---- town: marimba arpeggio + walking bass
      const town = this.beds.town;
      if (this.zone === 'town' || town.gain.value > 0.01) {
        const pat = [0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 1, 3, 2];
        if (i % 2 === 0 || Math.random() < 0.35) this.marimba(NOTE(ch[pat[i]] + 12), t, i % 4 === 0 ? 0.07 : 0.045, town);
        if (i === 0 || i === 8) this.tone(NOTE(ch[0] - 24), { type: 'triangle', dur: 0.9, vol: 0.07, at: t, out: town, attack: 0.02 });
        if (i === 14 && bar === 3) this.marimba(NOTE(ch[3] + 24), t, 0.03, town);
      }
      // ---- café: long muffled chords + crackle
      const cafe = this.beds.cafe;
      if (this.zone === 'cafe' || cafe.gain.value > 0.01) {
        if (i === 0) ch.forEach((n, k) => {
          this.tone(NOTE(n), { type: 'triangle', dur: BEAT * 16, vol: 0.035, at: t + k * 0.03, out: this.cafeLP, attack: 0.4 });
          this.tone(NOTE(n + 12) * 1.003, { type: 'sine', dur: BEAT * 10, vol: 0.015, at: t + k * 0.03, out: this.cafeLP, attack: 0.6 });
        });
        if (i === 6 || i === 12) this.marimba(NOTE(ch[(i / 6) | 0] + 12), t, 0.035, this.cafeLP);
        for (let c = 0; c < 3; c++) if (Math.random() < 0.55) this.noise(0.015, 0.02 + Math.random() * 0.05, 2500 + Math.random() * 3000, { type: 'bandpass', at: t + Math.random() * BEAT, out: cafe, attack: 0.001 });
      }
      // ---- peaks: sparse pentatonic chimes
      const peaks = this.beds.peaks;
      if (this.zone === 'peaks' || peaks.gain.value > 0.01) {
        const penta = [74, 76, 78, 81, 83, 86, 88, 90];
        if (Math.random() < 0.22) {
          const n = penta[(Math.random() * penta.length) | 0];
          this.tone(NOTE(n), { dur: 3.2, vol: 0.03, at: t, out: peaks, attack: 0.003 });
          this.tone(NOTE(n) * 2.76, { dur: 1.2, vol: 0.008, at: t, out: peaks, attack: 0.003 });
        }
        if (i === 0 && bar % 2 === 0) this.tone(NOTE(ch[0] - 12), { dur: BEAT * 30, vol: 0.03, at: t, out: peaks, attack: 1.5 });
      }
      this.nextT += BEAT; this.step++;
    }
  },
  // struck-bar timbre: fundamental + 4th partial with a fast decay
  marimba(f, t, vol, out) {
    this.tone(f, { dur: 0.55, vol, at: t, out, attack: 0.004 });
    this.tone(f * 4, { dur: 0.09, vol: vol * 0.35, at: t, out, attack: 0.002 });
    this.tone(f * 10, { dur: 0.03, vol: vol * 0.12, at: t, out, attack: 0.001 });
  }
};
