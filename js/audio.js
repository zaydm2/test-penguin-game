// Tiny Web Audio synth: sound effects + a music-box "Jingle Bells" loop (public domain, 1857).
export const Audio = {
  ctx: null, master: null, musicGain: null, sfxGain: null,
  sfxOn: true, musicOn: true, musicTimer: null,

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.22; this.musicGain.connect(this.master);
    // soft reverb-ish echo for the music box
    const delay = this.ctx.createDelay(); delay.delayTime.value = 0.28;
    const fb = this.ctx.createGain(); fb.gain.value = 0.3;
    const wet = this.ctx.createGain(); wet.gain.value = 0.35;
    this.musicGain.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(this.master);
    if (this.musicOn) this.startMusic();
  },

  tone(freq, { type = 'sine', dur = 0.15, vol = 0.08, slide = null, delay = 0, out = null } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  },

  noise(dur = 0.08, vol = 0.05, freq = 1200) {
    if (!this.ctx || !this.sfxOn) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.sfxGain);
    src.start();
  },

  sfx(name) {
    if (!this.ctx || !this.sfxOn) return;
    switch (name) {
      case 'click': this.tone(660, { dur: 0.06, vol: 0.05, slide: 880 }); break;
      case 'pop': this.tone(420, { type: 'triangle', dur: 0.1, vol: 0.08, slide: 700 }); break;
      case 'step': this.noise(0.07, 0.035, 900 + Math.random() * 500); break;
      case 'whoosh': this.noise(0.22, 0.06, 2200); this.tone(380, { dur: 0.18, vol: 0.03, slide: 160 }); break;
      case 'splat': this.noise(0.14, 0.12, 700); this.tone(200, { type: 'triangle', dur: 0.12, vol: 0.06, slide: 80 }); break;
      case 'door': [523, 659, 784].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.25, vol: 0.06, delay: i * 0.07 })); break;
      case 'gift': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, { type: 'sine', dur: 0.4, vol: 0.07, delay: i * 0.07 })); this.tone(2093, { dur: 0.6, vol: 0.03, delay: 0.3 }); break;
      case 'coin': this.tone(988, { type: 'square', dur: 0.08, vol: 0.03 }); this.tone(1319, { type: 'square', dur: 0.25, vol: 0.03, delay: 0.08 }); break;
      case 'chat': this.tone(880, { dur: 0.05, vol: 0.03 }); this.tone(1175, { dur: 0.08, vol: 0.03, delay: 0.05 }); break;
      case 'jump': this.tone(480, { type: 'triangle', dur: 0.14, vol: 0.05, slide: 980 }); break;
      case 'boing': this.tone(180, { type: 'sine', dur: 0.4, vol: 0.1, slide: 760 }); this.tone(360, { type: 'triangle', dur: 0.3, vol: 0.03, slide: 1200 }); break;
      case 'land': this.noise(0.09, 0.07, 650); break;
      case 'checkpoint': [659, 880, 1175, 1568].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.22, vol: 0.06, delay: i * 0.06 })); break;
      case 'beep': this.tone(784, { type: 'square', dur: 0.12, vol: 0.035 }); break;
      case 'go': this.tone(1175, { type: 'square', dur: 0.32, vol: 0.04 }); this.tone(1568, { type: 'triangle', dur: 0.4, vol: 0.04, delay: 0.05 }); break;
      case 'hit': this.tone(1047, { type: 'triangle', dur: 0.1, vol: 0.06 }); this.tone(1568, { type: 'triangle', dur: 0.18, vol: 0.05, delay: 0.06 }); break;
      case 'fall': this.tone(700, { type: 'sine', dur: 0.6, vol: 0.06, slide: 140 }); break;
      case 'fanfare': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.3, vol: 0.07, delay: i * 0.12 })); break;
    }
  },

  // ---- music box ----
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    const N = { C4: 261.6, D4: 293.7, E4: 329.6, F4: 349.2, G4: 392, A4: 440, B4: 493.9, C5: 523.3, D5: 587.3, E5: 659.3, F5: 698.5, G5: 784, A5: 880, G3: 196, C3: 130.8, F3: 174.6 };
    // melody (note, beats)
    const mel = [
      ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
      ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5], ['E5', 1], ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 2], ['G5', 2],
      ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
      ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5], ['G5', 1], ['G5', 1], ['F5', 1], ['D5', 1], ['C5', 4], [null, 4]
    ];
    const bass = ['C3', 'C3', 'F3', 'C3', 'C3', 'G3', 'C3', 'G3', 'C3', 'C3', 'F3', 'C3', 'C3', 'G3', 'C3', 'C3'];
    const beat = 0.3;
    const total = mel.reduce((s, m) => s + m[1], 0);
    const playLoop = () => {
      if (!this.musicOn) return;
      let t = 0.05;
      mel.forEach(([n, b]) => {
        if (n) {
          this.tone(N[n], { type: 'sine', dur: Math.max(0.5, b * beat * 1.6), vol: 0.09, delay: t, out: this.musicGain });
          this.tone(N[n] * 2, { type: 'sine', dur: 0.35, vol: 0.02, delay: t, out: this.musicGain });
        }
        t += b * beat;
      });
      for (let i = 0; i < total / 4; i++) {
        const n = bass[i % bass.length];
        this.tone(N[n], { type: 'triangle', dur: 1.1, vol: 0.05, delay: 0.05 + i * 4 * beat, out: this.musicGain });
        this.tone(N[n] * 1.5, { type: 'sine', dur: 0.8, vol: 0.025, delay: 0.05 + i * 4 * beat + 2 * beat, out: this.musicGain });
      }
      this.musicTimer = setTimeout(playLoop, total * beat * 1000 + 2500);
    };
    playLoop();
  },
  stopMusic() { clearTimeout(this.musicTimer); this.musicTimer = null; },
  setMusic(on) { this.musicOn = on; if (on) { this.init(); this.startMusic(); } else this.stopMusic(); },
  setSfx(on) { this.sfxOn = on; }
};
