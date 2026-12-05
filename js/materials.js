// Procedural PBR material library: cedar, bark, hammered brass, wool, stone, shingles and
// "micro-faceted" snow whose glints flicker as the camera orbits (a small shader patch).
import * as THREE from 'three';
import { noise2, fbm, woodTexture, snowNormal, knitNormal } from './textures.js';

// ---------- sparkling snow ----------
export const sparkleUniforms = {
  sparkleDir: { value: new THREE.Vector3(0.6, 0.4, -0.5).normalize() },
  sparkleAmt: { value: 1 }
};
// Each world-space cell gets a random micro-facet normal; when that facet's half-vector lines up
// with the sun and the camera, it flashes. Because it depends on the view direction, glints move
// across the snow as you orbit, like real snow crystals.
export function addSparkle(mat, density = 9, threshold = 0.9) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.sparkleDir = sparkleUniforms.sparkleDir;
    sh.uniforms.sparkleAmt = sparkleUniforms.sparkleAmt;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpkW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvSpkW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvSpkW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpkW; uniform vec3 sparkleDir; uniform float sparkleAmt;')
      .replace('#include <opaque_fragment>', `
      {
        vec3 cell = floor(vSpkW * ${density.toFixed(1)});
        float r = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        vec3 jit = vec3(fract(r * 13.1), fract(r * 71.7), fract(r * 29.3)) - 0.5;
        vec3 jn = normalize(normal + jit * 1.5);
        vec3 V = normalize(vViewPosition);
        vec3 L = normalize((viewMatrix * vec4(sparkleDir, 0.0)).xyz);
        vec3 H = normalize(L + V);
        float s = pow(max(dot(jn, H), 0.0), 260.0) * step(${threshold.toFixed(3)}, r);
        float fade = 1.0 - smoothstep(6.0, 42.0, length(vViewPosition));
        outgoingLight += vec3(1.0, 0.97, 0.92) * s * 7.0 * fade * sparkleAmt;
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `sparkle-${density}-${threshold}`;
  mat.userData.mergeSafe = true; // world-space only: meshes using it can be merged into static batches
  return mat;
}

// ---------- canvas helpers ----------
function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, rep = [1, 1], srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = 8;
  return t;
}
const cache = {};
const once = (k, f) => cache[k] || (cache[k] = f());

// hammered brass: a height map of overlapping round dents
export const brassBump = () => once('brass', () => {
  const [c, g] = canvas(256);
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 6 + Math.random() * 12;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(40,40,40,.55)'); gr.addColorStop(0.7, 'rgba(120,120,120,.2)'); gr.addColorStop(1, 'rgba(160,160,160,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  return tex(c, [2, 2], false);
});

// bark: long vertical fissures (lathe UVs run around the trunk in u, along it in v)
export const barkTexture = () => once('bark', () => {
  const [c, g] = canvas(256);
  g.fillStyle = '#6a4228'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 256, w = 2 + Math.random() * 6;
    g.fillStyle = `rgba(${30 + Math.random() * 30},${18 + Math.random() * 15},10,${0.35 + Math.random() * 0.4})`;
    g.beginPath(); g.moveTo(x, 0);
    for (let y = 0; y <= 256; y += 16) g.lineTo(x + Math.sin(y * 0.05 + i) * 3, y);
    g.lineTo(x + w, 256); for (let y = 256; y >= 0; y -= 16) g.lineTo(x + w + Math.sin(y * 0.05 + i) * 3, y);
    g.fill();
  }
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(200,150,100,${Math.random() * 0.12})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 6); }
  return tex(c, [2, 1]);
});

// brushed cedar planks
export const cedarTexture = () => once('cedar', () => woodTexture('#a8673d', '#5c3a21'));

// stone mortar noise for roughness
export const stoneBump = () => once('stoneBump', () => {
  const [c, g] = canvas(128);
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const v = fbm(x * 0.08, y * 0.08, 4) * 200 + Math.random() * 40;
    const i = (y * 128 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c, [2, 2], false);
});

// window glass: warm interior gradient, curtains and silhouettes of shelves/plants
export function windowTexture(warm = '#ffb45a', curtain = '#b3122c') {
  return once('win' + warm + curtain, () => {
    const [c, g] = canvas(256, 256);
    const gr = g.createRadialGradient(128, 150, 10, 128, 150, 180);
    gr.addColorStop(0, '#fff1c8'); gr.addColorStop(0.5, warm); gr.addColorStop(1, '#6a2a08');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    // shelf + jars + plant silhouette
    g.fillStyle = 'rgba(70,30,10,.65)';
    g.fillRect(30, 170, 196, 8);
    [[50, 140, 20, 30], [80, 150, 16, 20], [170, 135, 24, 35], [200, 150, 14, 20]].forEach(([x, y, w, h]) => { g.beginPath(); g.roundRect(x, y, w, h, 4); g.fill(); });
    g.beginPath(); g.ellipse(128, 150, 26, 18, 0, 0, 7); g.fill();
    for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(128 + Math.cos(i) * 22, 128 - i * 3, 9, 20, i * 0.6, 0, 7); g.fill(); }
    // curtains with folds
    [0, 1].forEach(s => {
      const x0 = s ? 196 : 0;
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? curtain : shade(curtain, -30);
        g.beginPath(); g.moveTo(x0 + i * 10, 0); g.quadraticCurveTo(x0 + i * 10 + (s ? -18 : 18), 150, x0 + i * 10 + (s ? -6 : 6), 256);
        g.lineTo(x0 + i * 10 + 12, 256); g.quadraticCurveTo(x0 + i * 10 + 12 + (s ? -18 : 18), 150, x0 + i * 10 + 10, 0); g.fill();
      }
    });
    // tie-back + pelmet
    g.fillStyle = '#e8c070'; g.fillRect(20, 120, 40, 8); g.fillRect(196, 120, 40, 8);
    g.fillStyle = shade(curtain, -40); g.fillRect(0, 0, 256, 18);
    return tex(c);
  });
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt)), b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

// ---------- materials ----------
export const MB = {
  cedar: new THREE.MeshStandardMaterial({ map: cedarTexture(), roughness: 0.62, bumpMap: cedarTexture(), bumpScale: 1.2 }),
  cedarDark: new THREE.MeshStandardMaterial({ color: 0x8a6a55, map: cedarTexture(), roughness: 0.7 }),
  bark: new THREE.MeshStandardMaterial({ map: barkTexture(), bumpMap: barkTexture(), bumpScale: 2.5, roughness: 0.9, vertexColors: true }),
  brass: new THREE.MeshPhysicalMaterial({ color: 0xc99a45, metalness: 1, roughness: 0.32, bumpMap: brassBump(), bumpScale: 2.0, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  iron: new THREE.MeshPhysicalMaterial({ color: 0x22262e, metalness: 0.75, roughness: 0.45, bumpMap: brassBump(), bumpScale: 0.8 }),
  stone: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, bumpMap: stoneBump(), bumpScale: 3 }),
  mortar: new THREE.MeshStandardMaterial({ color: 0xb7b2aa, roughness: 0.95 }),
  shingle: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, bumpMap: stoneBump(), bumpScale: 1 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.25, clearcoat: 1 }),
  flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.8, 0.6), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
  candle: new THREE.MeshStandardMaterial({ color: 0x3a1a00, emissive: 0xffb257, emissiveIntensity: 4.5 }),
  rope: new THREE.MeshStandardMaterial({ color: 0xc8a46a, roughness: 0.95, bumpMap: stoneBump(), bumpScale: 2 }),
  snow: addSparkle(new THREE.MeshPhysicalMaterial({ color: 0xf4f8ff, roughness: 0.85, specularIntensity: 0.35, sheen: 0.3, sheenColor: 0xe0e8ff, normalMap: snowNormal(), normalScale: new THREE.Vector2(0.4, 0.4) }), 11, 0.92),
  rock: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }),
  painted: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
  wool: (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.92, sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.6, normalMap: knitNormal(), normalScale: new THREE.Vector2(0.9, 0.9) })
};

// vertex-coloured terrain with sparkle; AO is painted into the vertex colours by world.js
export const terrainMaterial = () => once('terrain', () => addSparkle(new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.88, normalMap: snowNormal(), normalScale: new THREE.Vector2(0.45, 0.45)
}), 9, 0.9));

// AO tint used everywhere: cool periwinkle in creases and around object bases
export const AO_COLOR = new THREE.Color(0x8fa8d6);
export { noise2 };
