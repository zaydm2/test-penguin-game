// Procedural textures generated on <canvas> at startup.
// No image files are needed, so the whole game stays tiny and loads instantly.
import * as THREE from 'three';

// ---------- small value-noise helpers (shared with geometry code) ----------
function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function smooth(t) { return t * t * (3 - 2 * t); }
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  const u = smooth(xf), v = smooth(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4) {
  let v = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += amp * noise2(x * f, y * f); f *= 2; amp *= 0.5; }
  return v;
}
export function noise3(x, y, z) {
  return (noise2(x + z * 17.3, y - z * 9.1) + noise2(y + 3.7, z + x * 0.5)) * 0.5;
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

// Converts a grayscale height canvas into a tangent-space normal map.
function heightToNormal(srcCanvas, strength = 2) {
  const w = srcCanvas.width, h = srcCanvas.height;
  const src = srcCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, ctx] = makeCanvas(w);
  const out = ctx.createImageData(w, h);
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      out.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

function toTexture(canvas, { repeat = 1, srgb = false } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const cache = {};
function cached(key, fn) { return cache[key] || (cache[key] = fn()); }

// Soft overlapping feather scales -> used as a normal map on penguin bodies.
export function featherNormal() {
  return cached('feather', () => {
    const size = 256;
    const [c, ctx] = makeCanvas(size);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
    const rows = 16, cols = 12;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col <= cols; col++) {
        const x = (col + (r % 2) * 0.5) * (size / cols);
        const y = r * (size / rows);
        const g = ctx.createRadialGradient(x, y - 6, 1, x, y, size / cols * 0.75);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, size / cols * 0.6, size / rows * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return toTexture(heightToNormal(c, 1.4), { repeat: 1 });
  });
}

// Snow: soft drifts + fine grain.
export function snowNormal() {
  return cached('snow', () => {
    const size = 256;
    const [c, ctx] = makeCanvas(size);
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size * 8, v = y / size * 8;
      // tileable-ish: blend with wrapped copy
      const n = fbm(u, v, 4) * 0.7 + hash(x, y) * 0.3;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = n * 255; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return toTexture(heightToNormal(c, 1.2), { repeat: 18 });
  });
}

// Wood planks (color map).
export function woodTexture(base = '#7a4a2b', dark = '#4e2d18') {
  return cached('wood' + base, () => {
    const size = 256;
    const [c, ctx] = makeCanvas(size);
    const planks = 6;
    for (let p = 0; p < planks; p++) {
      const y0 = p * size / planks;
      ctx.fillStyle = base;
      ctx.fillRect(0, y0, size, size / planks);
      for (let i = 0; i < 40; i++) {
        ctx.strokeStyle = `rgba(40,20,8,${0.05 + Math.random() * 0.12})`;
        ctx.lineWidth = 1 + Math.random() * 1.5;
        ctx.beginPath();
        const yy = y0 + Math.random() * size / planks;
        ctx.moveTo(0, yy);
        ctx.bezierCurveTo(size * 0.3, yy + (Math.random() - 0.5) * 6, size * 0.7, yy + (Math.random() - 0.5) * 6, size, yy);
        ctx.stroke();
      }
      ctx.fillStyle = dark;
      ctx.fillRect(0, y0, size, 3);
    }
    return toTexture(c, { srgb: true });
  });
}

// Stacked log wall (lodge interior / cabins).
export function logTexture() {
  return cached('log', () => {
    const size = 256;
    const [c, ctx] = makeCanvas(size);
    const logs = 5;
    for (let l = 0; l < logs; l++) {
      const y0 = l * size / logs, hgt = size / logs;
      const g = ctx.createLinearGradient(0, y0, 0, y0 + hgt);
      g.addColorStop(0, '#5a321b'); g.addColorStop(0.25, '#9a6236');
      g.addColorStop(0.6, '#86522b'); g.addColorStop(1, '#3d2010');
      ctx.fillStyle = g; ctx.fillRect(0, y0, size, hgt);
      for (let i = 0; i < 25; i++) {
        ctx.strokeStyle = `rgba(50,25,10,${Math.random() * 0.25})`;
        ctx.beginPath();
        const yy = y0 + 4 + Math.random() * (hgt - 8);
        ctx.moveTo(0, yy); ctx.lineTo(size, yy + (Math.random() - 0.5) * 4); ctx.stroke();
      }
    }
    return toTexture(c, { srgb: true });
  });
}

// Cobblestone path.
export function cobbleTexture() {
  return cached('cobble', () => {
    const size = 512;
    const [c, ctx] = makeCanvas(size);
    ctx.fillStyle = '#4b4f5c'; ctx.fillRect(0, 0, size, size);
    const cell = 42;
    for (let y = -1; y < size / cell + 1; y++) {
      for (let x = -1; x < size / cell + 1; x++) {
        const cx = (x + (y % 2) * 0.5) * cell + (hash(x, y) - 0.5) * 8;
        const cy = y * cell * 0.8 + (hash(y, x) - 0.5) * 6;
        const shade = 110 + hash(x * 3, y * 7) * 50;
        ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 14})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, cell * 0.44, cell * 0.34, hash(x, y * 2) * 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath(); ctx.ellipse(cx - 4, cy - 4, cell * 0.2, cell * 0.12, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    return toTexture(c, { srgb: true, repeat: 4 });
  });
}

// Knitted fabric normal map (scarves, beanies, stockings).
export function knitNormal() {
  return cached('knit', () => {
    const size = 128;
    const [c, ctx] = makeCanvas(size);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
    const cols = 8, rows = 8;
    for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
      const x = col * size / cols, y = r * size / rows;
      const g = ctx.createRadialGradient(x + 8, y + 8, 1, x + 8, y + 8, 9);
      g.addColorStop(0, '#fff'); g.addColorStop(1, '#000');
      ctx.fillStyle = g;
      ctx.save(); ctx.translate(x + 8, y + 8); ctx.rotate(0.5);
      ctx.beginPath(); ctx.ellipse(-3, 0, 4, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.rotate(-1); ctx.beginPath(); ctx.ellipse(3, 0, 4, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    return toTexture(heightToNormal(c, 2.5), { repeat: 3 });
  });
}

// Soft round sprite (snowflakes, sparkles, smoke).
export function softDot() {
  return cached('dot', () => {
    const [c, ctx] = makeCanvas(64);
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    return toTexture(c, { srgb: true });
  });
}

// Text sign as a texture.
export function signTexture(text, { bg = '#7b3f1e', fg = '#fff4d6', border = '#3d1d0b', w = 512, h = 160, font = 'Fredoka' } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = border;
  roundRect(ctx, 0, 0, w, h, 34); ctx.fill();
  ctx.fillStyle = bg;
  roundRect(ctx, 10, 10, w - 20, h - 20, 26); ctx.fill();
  ctx.fillStyle = fg;
  ctx.font = `700 ${Math.floor(h * 0.48)}px ${font}, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowOffsetY = 4;
  ctx.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Wrapping paper stripes for gifts.
export function giftTexture(base, stripe) {
  return cached('gift' + base + stripe, () => {
    const [c, ctx] = makeCanvas(128);
    ctx.fillStyle = base; ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = stripe;
    for (let i = -128; i < 256; i += 32) {
      ctx.save(); ctx.translate(i, 0); ctx.rotate(-0.6);
      ctx.fillRect(0, 0, 10, 300); ctx.restore();
    }
    return toTexture(c, { srgb: true });
  });
}

// Rug pattern for the lodge.
export function rugTexture() {
  return cached('rug', () => {
    const [c, ctx] = makeCanvas(256);
    ctx.fillStyle = '#8c1d2b'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#e9c46a'; ctx.lineWidth = 8;
    for (let r = 120; r > 10; r -= 26) {
      ctx.beginPath(); ctx.ellipse(128, 128, r, r * 0.7, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = ctx.strokeStyle === '#e9c46a' ? '#1f5f4a' : '#e9c46a';
    }
    return toTexture(c, { srgb: true });
  });
}

// Big glossy "marble" iris: dark rim, deep top fading to a bright glowing bottom,
// swirly streaks and painted sparkles (anime / toy-figure style eyes).
export function irisTexture(top = '#1b1450', mid = '#3b49c9', bottom = '#7fe6ff') {
  return cached('iris' + top + mid + bottom, () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S);
    drawIris(ctx, 0, 0, S, top, mid, bottom);
    const t = toTexture(c, { srgb: true });
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

// All eye styles packed into one 2x2 atlas, so every penguin's irises share one texture (and one draw call).
// Returns a texture view per style: same image, offset/repeat picking its cell. userData.atlasBase is the
// identity view, used by the crowd renderer, which bakes each view's UV transform into the vertices instead.
export function irisAtlas(styles) {
  const key = 'irisAtlas' + JSON.stringify(styles);
  return cached(key, () => {
    const S = 256, names = Object.keys(styles);
    const [c, ctx] = makeCanvas(S * 2);
    names.forEach((n, i) => drawIris(ctx, (i % 2) * S, (i >> 1) * S, S, ...styles[n]));
    const base = toTexture(c, { srgb: true });
    base.wrapS = base.wrapT = THREE.ClampToEdgeWrapping;
    const views = {};
    names.forEach((n, i) => {
      const t = base.clone();
      t.repeat.set(0.5, 0.5);
      // canvas row 0 is the top of the image, and flipY puts it at v = 1
      t.offset.set((i % 2) * 0.5, 0.5 - (i >> 1) * 0.5);
      t.userData = { atlasBase: base };
      t.needsUpdate = true;
      views[n] = t;
    });
    return views;
  });
}

function drawIris(ctx, ox, oy, S, top, mid, bottom) {
  ctx.save(); ctx.translate(ox, oy);
  ctx.beginPath(); ctx.rect(0, 0, S, S); ctx.clip();
  {
    const cx = S / 2, cy = S / 2, R = S / 2;
    ctx.fillStyle = '#0a0820'; ctx.fillRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, top); g.addColorStop(0.5, mid); g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.94, 0, Math.PI * 2); ctx.fill();
    // marble streaks radiating from the centre
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2;
      const r0 = R * (0.3 + Math.random() * 0.2), r1 = R * (0.75 + Math.random() * 0.2);
      ctx.strokeStyle = `rgba(${180 + Math.random() * 75},${200 + Math.random() * 55},255,${0.05 + Math.random() * 0.12})`;
      ctx.lineWidth = 1 + Math.random() * 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.quadraticCurveTo(cx + Math.cos(a + 0.25) * (r0 + r1) / 2, cy + Math.sin(a + 0.25) * (r0 + r1) / 2, cx + Math.cos(a + 0.1) * r1, cy + Math.sin(a + 0.1) * r1);
      ctx.stroke();
    }
    // inner glow at the bottom
    const glow = ctx.createRadialGradient(cx, cy + R * 0.55, 0, cx, cy + R * 0.55, R * 0.6);
    glow.addColorStop(0, 'rgba(200,255,255,0.65)'); glow.addColorStop(1, 'rgba(200,255,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, R * 0.94, 0, Math.PI * 2); ctx.fill();
    // dark rim
    ctx.lineWidth = R * 0.12; ctx.strokeStyle = 'rgba(8,6,30,0.85)';
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.88, 0, Math.PI * 2); ctx.stroke();
    // pupil
    const pg = ctx.createRadialGradient(cx, cy - R * 0.05, 0, cx, cy - R * 0.05, R * 0.42);
    pg.addColorStop(0, '#05030f'); pg.addColorStop(0.75, '#0b0824'); pg.addColorStop(1, 'rgba(11,8,36,0)');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(cx, cy - R * 0.05, R * 0.42, 0, Math.PI * 2); ctx.fill();
    // painted sparkles
    const dot = (x, y, r, a) => { ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
    dot(cx + R * 0.32, cy + R * 0.42, R * 0.07, 0.8);
    dot(cx - R * 0.35, cy + R * 0.3, R * 0.04, 0.6);
    for (let i = 0; i < 6; i++) dot(cx + (Math.random() - 0.5) * R, cy + R * 0.2 + Math.random() * R * 0.45, 1.5 + Math.random() * 2, 0.5);
  }
  ctx.restore();
}

// Speckled alpha map used by the "shell" fur technique on the Snowpuffs.
export function furAlpha() {
  return cached('fur', () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S);
    const img = ctx.createImageData(S, S);
    for (let i = 0; i < S * S; i++) {
      const v = Math.pow(Math.random(), 1.6) * 255;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const t = toTexture(c, { repeat: 1 });
    t.repeat.set(5, 3);
    t.magFilter = THREE.NearestFilter;
    return t;
  });
}
