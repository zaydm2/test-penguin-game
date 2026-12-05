// The four places on the island. Each room describes its look, exits, NPCs and hidden gifts.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  MAT, BULBS, pineTree, lightString, lampPost, christmasTree, giftBox, snowman, bench,
  candyCane, fence, cabin, pond, portal, wreath, makeBow
} from './props.js';
import { cobbleTexture, woodTexture, logTexture, rugTexture, knitNormal, noise2, signTexture, softDot } from './textures.js';
import { Riser, createGlitter } from './particles.js';
import * as Deco from './details.js';

// ======================================================================
// TOWN SQUARE
// ======================================================================
export function buildTown(ctx) {
  // cobblestone plaza around the tree
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(9.5, 64), new THREE.MeshStandardMaterial({ map: cobbleTexture(), roughness: 0.6, metalness: 0.05 }));
  plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, 0.015, -5);
  plaza.receiveShadow = true;
  ctx.group.add(plaza);
  // soft snow lumps along the plaza edge
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * Math.PI * 2;
    const lump = new THREE.Mesh(new THREE.SphereGeometry(0.6 + Math.random() * 0.5, 16, 10), MAT.snowSoft);
    lump.scale.y = 0.28;
    lump.position.set(Math.cos(a) * 9.6, 0, -5 + Math.sin(a) * 9.6);
    lump.receiveShadow = true;
    ctx.group.add(lump);
  }

  christmasTree(ctx, 0, -6, 1.05);

  const cafe = cabin(ctx, { x: -13, z: -13, ry: 0.55, w: 7.5, sign: 'Cocoa Café', signColor: '#6b3a1e', roof: 0x7a2424, curtain: '#b3122c' });
  const shop = cabin(ctx, { x: 0, z: -21, ry: 0, w: 8, sign: 'Outfitter', signColor: '#1d6b3f', roof: 0x1f5a3a, curtain: '#1d6b3f' });
  cabin(ctx, { x: 13, z: -13, ry: -0.55, w: 7.5, sign: 'Dance Hall', signColor: '#5b2a86', roof: 0x3b2a7a, windowColor: 0xd36bff, curtain: '#5b2a86' });

  lampPost(ctx, -7.5, 1, { light: true });
  lampPost(ctx, 7.5, 1, { light: true });
  lampPost(ctx, -9, -12, { light: false });
  lampPost(ctx, 9, -12, { light: false });
  lightString(ctx, new THREE.Vector3(-7.5, 3.6, 1), new THREE.Vector3(7.5, 3.6, 1), { sag: 1.1, count: 30 });

  bench(ctx, -4.5, 4.5, 0.2);
  bench(ctx, 4.5, 4.5, -0.2);
  ctx.benches = [{ x: -4.5, z: 4.5, ry: 0.2 }, { x: 4.5, z: 4.5, ry: -0.2 }];
  snowman(ctx, -9, 5.5, 0.5);
  snowman(ctx, 16, -3, -0.9);

  pond(ctx, 11, 7, 4);
  for (let i = 0; i < 6; i++) candyCane(ctx, 11 + i * 1.5, 1.2 + (i % 2) * 0.2, 1.6, Math.PI);
  for (let i = 0; i < 6; i++) candyCane(ctx, -11 - i * 1.5, 1.2 + (i % 2) * 0.2, 1.6, 0);

  fence(ctx, new THREE.Vector3(-21, 0, 9), new THREE.Vector3(-12, 0, 13));
  fence(ctx, new THREE.Vector3(5, 0, 13.5), new THREE.Vector3(16, 0, 12));

  // decorative gift piles by the shops
  [[-9.5, -9.2, '#c8102e', '#ffd24a'], [3.5, -16.5, '#2a5bd7', '#ffffff'], [10, -8.5, '#7b2cbf', '#ffd24a']].forEach(([x, z, a, b]) => {
    const p = giftBox(0.7, a, b); p.position.set(x, 0, z); p.rotation.y = Math.random() * 3; ctx.group.add(p);
    const p2 = giftBox(0.45, b === '#ffffff' ? '#c8102e' : '#1d6b3f', '#ffffff'); p2.position.set(x + 0.7, 0, z + 0.3); ctx.group.add(p2);
  });

  ctx.group.add(createGlitter(900, () => { const a = Math.random() * 6.28, r = Math.random() * 22; return [Math.cos(a) * r, 0.06, Math.sin(a) * r - 3]; }));

  // set dressing
  Deco.sleigh(ctx, -16, -3, 0.9);
  Deco.santaMailbox(ctx, -5.6, -16.6, 0.2);
  Deco.woodpile(ctx, -17.8, -9.6, 0.9);
  Deco.barrel(ctx, 17.5, -7.4); Deco.barrel(ctx, 18.4, -6.5, 0.5);
  Deco.crate(ctx, 16.6, -9.2, 0.3); Deco.crate(ctx, 16.6, -9.2, 0.9, 0.6, 1.0); Deco.crate(ctx, 15.5, -9.9, -0.2, 0.75);
  [[7.5, -18, 1], [-8.6, -18.4, 0.9], [18.6, 4.9, 0.8], [-18.6, -7.6, 1], [3.2, 15.2, 0.85], [-12.2, 9.4, 0.8]].forEach(([x, z, k]) => Deco.berryBush(ctx, x, z, k));
  [[19.6, -4.4, 1], [-19.6, 7, 1.2], [12.6, 15.4, 0.9], [-10.8, 15.6, 0.8], [6.5, 17.6, 0.7]].forEach(([x, z, k]) => Deco.rock(ctx, x, z, k));
  Deco.pathLights(ctx, [[-1.9, 8.4], [0.5, 9.8], [-3.4, 10.1], [-1.3, 11.7]]);
  Deco.footprints(ctx, [[-2, 6.4], [1.5, 7.6], [4.6, 8.6], [7, 8.4]]);
  Deco.footprints(ctx, [[6, 0.2], [10, -0.6], [14, -0.2], [18, 1.6]]);
  Deco.footprints(ctx, [[-6, -0.4], [-10, -1.8], [-14, -0.8], [-18, 1.4]]);
  Deco.signpost(ctx, -2.3, 12.9, [
    { text: '▲ Frosty Peaks', ang: Math.PI / 2, color: '#5c3a21' },
    { text: 'Snow Forts', ang: Math.PI, color: '#5c3a21' },
    { text: 'Harbor', ang: -Math.PI / 2, color: '#5c3a21' }
  ]);

  // walk straight through the café door to go inside (seamless fade, no portal ring)
  ctx.exits = [{ x: cafe.doorPos.x, z: cafe.doorPos.z, r: 0.95, target: 'lodge', spawn: [-6.5, 3.5] }];
  ctx.cafeDoor = cafe.doorPos;
  ctx.outfitterDoor = shop.doorPos;
}

// ======================================================================
// SNOW FORTS
// ======================================================================
const brickGeo = new RoundedBoxGeometry(1.0, 0.55, 0.7, 3, 0.18);
function snowFort(ctx, cx, cz, facing, flagColor) {
  const bricks = [];
  const R = 4.2;
  for (let row = 0; row < 4; row++) {
    const n = 13;
    for (let i = 0; i < n; i++) {
      if (row === 3 && i % 2) continue; // crenellations
      const a = facing + (-1.1 + (i + (row % 2) * 0.5) / n * 2.2);
      bricks.push({ x: cx + Math.cos(a) * R, y: 0.28 + row * 0.52, z: cz + Math.sin(a) * R, ry: -a + Math.PI / 2 });
    }
  }
  const im = new THREE.InstancedMesh(brickGeo, MAT.snowSoft, bricks.length);
  const d = new THREE.Object3D();
  bricks.forEach((b, i) => { d.position.set(b.x, b.y, b.z); d.rotation.set((Math.random() - 0.5) * 0.08, b.ry, (Math.random() - 0.5) * 0.06); d.scale.setScalar(0.95 + Math.random() * 0.1); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
  im.castShadow = true; im.receiveShadow = true;
  ctx.group.add(im);
  for (let i = 0; i <= 12; i++) {
    const a = facing + (-1.1 + i / 12 * 2.2);
    ctx.colliders.push({ x: cx + Math.cos(a) * R, z: cz + Math.sin(a) * R, r: 0.6 });
  }
  // flag
  const fx = cx + Math.cos(facing + Math.PI) * 0.0, fz = cz;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5, 8), MAT.iron);
  pole.position.set(fx, 2.5, fz); pole.castShadow = true; ctx.group.add(pole);
  const flagGeo = new THREE.PlaneGeometry(1.6, 1.0, 16, 8);
  flagGeo.translate(0.8, 0, 0);
  const flag = new THREE.Mesh(flagGeo, new THREE.MeshPhysicalMaterial({ color: flagColor, roughness: 0.7, sheen: 1, side: THREE.DoubleSide }));
  flag.position.set(fx, 4.4, fz); flag.castShadow = true;
  ctx.group.add(flag);
  const base = flagGeo.attributes.position.array.slice();
  ctx.updaters.push((dt, t) => {
    const p = flagGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = base[i * 3];
      p.setZ(i, Math.sin(x * 3 - t * 5) * 0.12 * x);
    }
    p.needsUpdate = true; flagGeo.computeVertexNormals();
  });
  ctx.colliders.push({ x: fx, z: fz, r: 0.3 });
  // snowball ammo pile
  for (let i = 0; i < 10; i++) {
    const layer = i < 6 ? 0 : i < 9 ? 1 : 2;
    const k = i < 6 ? i : i < 9 ? i - 6 : 0;
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), MAT.snowSoft);
    s.position.set(cx + Math.cos(facing) * 1.6 + (k - (layer === 0 ? 2.5 : layer === 1 ? 1 : 0)) * 0.42, 0.22 + layer * 0.34, cz + 1.4 + (layer * 0.1));
    s.castShadow = true;
    ctx.group.add(s);
  }
}

function clockTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const draw = () => {
    const g = c.getContext('2d');
    g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill();
    g.lineWidth = 10; g.strokeStyle = '#5b3a1a'; g.stroke();
    g.fillStyle = '#3b2a1a'; g.font = '700 30px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2; g.fillText(String(i), 128 + Math.sin(a) * 96, 128 - Math.cos(a) * 96); }
    const now = new Date();
    const hand = (ang, len, w) => { g.lineWidth = w; g.lineCap = 'round'; g.strokeStyle = '#1d140c'; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.sin(ang) * len, 128 - Math.cos(ang) * len); g.stroke(); };
    hand(((now.getHours() % 12) + now.getMinutes() / 60) / 12 * Math.PI * 2, 55, 9);
    hand(now.getMinutes() / 60 * Math.PI * 2, 80, 6);
    g.fillStyle = '#c8102e'; g.beginPath(); g.arc(128, 128, 8, 0, 7); g.fill();
    tex.needsUpdate = true;
  };
  draw();
  return { tex, draw };
}

export function buildForts(ctx) {
  snowFort(ctx, -9, 1, 0, 0xd62839);
  snowFort(ctx, 9, 1, Math.PI, 0x2a6fe8);

  // clock tower
  const tower = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(3.2, 8, 3.2, 3, 0.15), new THREE.MeshStandardMaterial({ map: logTexture(), roughness: 0.85 }));
  body.position.y = 4; tower.add(body);
  const base = new THREE.Mesh(new RoundedBoxGeometry(3.8, 1.2, 3.8, 2, 0.15), MAT.stone); base.position.y = 0.6; tower.add(base);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 3.2, 4), new THREE.MeshPhysicalMaterial({ color: 0x3d6fb8, roughness: 0.5, clearcoat: 0.4 }));
  roof.position.y = 9.6; roof.rotation.y = Math.PI / 4; tower.add(roof);
  const roofSnow = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.6, 4), MAT.snowSoft);
  roofSnow.position.y = 10.4; roofSnow.rotation.y = Math.PI / 4; tower.add(roofSnow);
  const clock = clockTexture();
  const face = new THREE.Mesh(new THREE.CircleGeometry(1.2, 48), new THREE.MeshStandardMaterial({ map: clock.tex, emissive: 0xffe7b0, emissiveIntensity: 0.6, emissiveMap: clock.tex }));
  face.position.set(0, 6.6, 1.62); tower.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.09, 10, 48), MAT.gold); rim.position.copy(face.position); tower.add(rim);
  const tw = wreath(1.0); tw.position.set(0, 3.6, 1.68); tower.add(tw);
  tower.position.set(0, 0, -14);
  tower.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  ctx.group.add(tower);
  ctx.colliders.push({ type: 'box', x: 0, z: -14, hw: 2, hd: 2, rot: 0 });
  let acc = 0;
  ctx.updaters.push(dt => { acc += dt; if (acc > 5) { acc = 0; clock.draw(); } });
  lightString(ctx, new THREE.Vector3(-1.6, 7.9, -12.35), new THREE.Vector3(-9, 4.3, 1), { sag: 1.2, count: 26 });
  lightString(ctx, new THREE.Vector3(1.6, 7.9, -12.35), new THREE.Vector3(9, 4.3, 1), { sag: 1.2, count: 26 });

  // target board (hit it with snowballs for coins)
  const target = new THREE.Group();
  const rings = [0xffffff, 0xd62839, 0xffffff, 0xd62839, 0xffd24a];
  rings.forEach((c, i) => {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(1.2 - i * 0.24, 1.2 - i * 0.24, 0.12 + i * 0.02, 40), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.4, clearcoat: 0.6 }));
    r.rotation.x = Math.PI / 2; target.add(r);
  });
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.6), MAT.wood); stand.position.y = -1.6; target.add(stand);
  target.position.set(0, 2.2, -7.5);
  target.traverse(c => { if (c.isMesh) c.castShadow = true; });
  ctx.group.add(target);
  ctx.colliders.push({ x: 0, z: -7.5, r: 0.5 });
  ctx.target = { kind: 'board', pos: new THREE.Vector3(0, 2.2, -7.5), r: 1.3, mesh: target, wobble: 0 };
  snowballBlitz(ctx);
  ctx.updaters.push((dt) => { const tg = ctx.target; tg.wobble *= Math.pow(0.02, dt); tg.mesh.rotation.x = Math.sin(performance.now() * 0.03) * tg.wobble; });

  Deco.barrel(ctx, 12.6, -9); Deco.barrel(ctx, 13.5, -8.1, 0.4);
  Deco.crate(ctx, -12.1, -4.6, 0.4); Deco.crate(ctx, -13.1, -5.8, 1.0, 0.8);
  Deco.sled(ctx, 2.65, -14.4, 0);
  Deco.snowballPyramid(ctx, -5.2, 7.2); Deco.snowballPyramid(ctx, 5.4, 7.4);
  Deco.scoreboard(ctx, 6.6, 9.4, -2.5, 'SNOW FORTS');
  [[-15, 9, 1], [15, -11, 1.1], [-6, -16.5, 0.9]].forEach(([x, z, k]) => Deco.rock(ctx, x, z, k));
  Deco.footprints(ctx, [[-14, 2.5], [-9, 6.5], [-3, 7], [0, 5]]);
  lampPost(ctx, -4, -7, { light: true });
  lampPost(ctx, 4, -7, { light: true });
  snowman(ctx, -14, -8, 0.6);
  ctx.group.add(createGlitter(800, () => { const a = Math.random() * 6.28, r = Math.random() * 20; return [Math.cos(a) * r, 0.06, Math.sin(a) * r]; }));
  ctx.exits = [];
}

// Snowball Blitz: a start ring plus pop-up targets that rise out of the snow (logic lives in main.js)
const popRingMats = {
  normal: [0xffffff, 0xd62839, 0xffffff, 0xd62839].map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.35, clearcoat: 0.8 })),
  gold: [0xfff3c4, 0xffc94a, 0xfff3c4, 0xffc94a].map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.2, metalness: 0.6, clearcoat: 1, emissive: 0x5a3a00, emissiveIntensity: 0.4 }))
};
function popTarget(ctx, x, z) {
  const g = new THREE.Group();
  const faces = ['normal', 'gold'].map(kind => {
    const f = new THREE.Group();
    popRingMats[kind].forEach((m, i) => {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.8 - i * 0.19, 0.8 - i * 0.19, 0.1 + i * 0.02, 32), m);
      r.rotation.x = Math.PI / 2; f.add(r);
    });
    f.position.y = 1.3; g.add(f);
    return f;
  });
  faces[1].visible = false;
  const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8), MAT.wood); stake.position.y = 0.4; g.add(stake);
  g.traverse(c => { if (c.isMesh) c.castShadow = true; });
  g.rotation.y = Math.atan2(0 - x, 4.5 - z); // face the start ring
  const holder = new THREE.Group(); holder.position.set(x, 0, z); holder.add(g); ctx.group.add(holder);
  // a little snow mound marks where each target pops up
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.snowSoft);
  mound.scale.y = 0.35; mound.position.set(x, 0, z); mound.receiveShadow = true; ctx.group.add(mound);
  g.position.y = -2.6;
  return { kind: 'pop', mesh: g, pos: new THREE.Vector3(x, 1.3 - 2.6, z), baseY: 1.3, r: 0.95, up: 0, life: 0, gold: false, faces, wobble: 0 };
}
function snowballBlitz(ctx) {
  const pad = { x: 0, z: 4.5 };
  const g = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.5, 0.6), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.22, 48), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.6, 40), ringMat); inner.rotation.x = -Math.PI / 2; inner.position.y = 0.05; g.add(inner);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1.6, 0.4, 0.5), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(3.2, 0.9, 1); glow.position.y = 0.3; g.add(glow);
  // sign
  const post = new THREE.Mesh(new RoundedBoxGeometry(0.16, 2.3, 0.16, 2, 0.04), MAT.wood); post.position.set(-1.7, 1.15, 0); g.add(post);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.62), new THREE.MeshStandardMaterial({ map: signTexture('🎯 Snowball Blitz', { bg: '#a3172b', w: 660, h: 150 }), roughness: 0.6, side: THREE.DoubleSide }));
  board.position.set(-1.7, 2.1, 0.1); g.add(board);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), MAT.snowSoft); cap.scale.y = 0.6; cap.position.set(-1.7, 2.32, 0); g.add(cap);
  // bucket of snowballs by the ring
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.5, 18, 1, true), new THREE.MeshPhysicalMaterial({ color: 0x2a6fe8, roughness: 0.4, clearcoat: 0.6, side: THREE.DoubleSide }));
  bucket.position.set(1.6, 0.25, 0.3); g.add(bucket);
  for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), MAT.snowSoft); b.position.set(1.6 + Math.cos(i * 1.3) * 0.14, 0.5 + (i > 2 ? 0.1 : 0), 0.3 + Math.sin(i * 1.3) * 0.14); g.add(b); }
  g.position.set(pad.x, 0, pad.z);
  g.traverse(c => { if (c.isMesh && c.material !== ringMat) c.castShadow = true; });
  ctx.group.add(g);
  ctx.colliders.push({ x: pad.x - 1.7, z: pad.z, r: 0.2 }, { x: pad.x + 1.6, z: pad.z + 0.3, r: 0.35 });
  ctx.updaters.push((dt, t) => { ring.scale.setScalar(1 + Math.sin(t * 3) * 0.04); glow.material.opacity = 0.35 + Math.sin(t * 3) * 0.15; });
  const pops = [[-4.6, -6], [4.6, -6], [-2.6, -10.5], [2.6, -10.5], [-6.8, -10], [6.8, -10], [-2.2, -3.2], [2.2, -3.2], [0, -11.5]].map(([x, z]) => popTarget(ctx, x, z));
  ctx.blitz = { pad, pops };
  ctx.targets = [ctx.target, ...pops];
}

// ======================================================================
// THE ICEBERG (night, aurora, ocean)
// ======================================================================
function oceanMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, deep: { value: new THREE.Color(0x06244a) }, sky: { value: new THREE.Color(0x2a4b9a) },
      horizon: { value: new THREE.Color(0x5f6fb3) }, moonDir: { value: new THREE.Vector3(-140, 120, -260).normalize() },
      bergC: { value: new THREE.Vector2(0, 76) }, aurora: { value: 1 }
    },
    vertexShader: /* glsl */`
      uniform float time; varying vec3 vW; varying vec3 vN;
      float wave(vec2 p, vec2 d, float f, float s) { return sin(dot(p, d) * f + time * s); }
      void main() {
        vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
        float h = 0.0; vec2 g = vec2(0.0);
        vec2 D[4]; D[0]=normalize(vec2(1.0,0.3)); D[1]=normalize(vec2(-0.4,1.0)); D[2]=normalize(vec2(0.7,-0.8)); D[3]=normalize(vec2(-1.0,-0.2));
        float A[4]; A[0]=0.28; A[1]=0.18; A[2]=0.09; A[3]=0.05;
        float F[4]; F[0]=0.35; F[1]=0.55; F[2]=1.2; F[3]=2.1;
        float S[4]; S[0]=1.1; S[1]=1.4; S[2]=2.2; S[3]=3.0;
        for (int i = 0; i < 4; i++) {
          float ph = dot(p.xz, D[i]) * F[i] + time * S[i];
          h += A[i] * sin(ph);
          g += A[i] * F[i] * cos(ph) * D[i];
        }
        p.y += h;
        vW = p;
        vN = normalize(vec3(-g.x, 1.0, -g.y));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float time; uniform vec3 deep; uniform vec3 sky; uniform vec3 horizon; uniform vec3 moonDir;
      uniform vec2 bergC; uniform float aurora;
      varying vec3 vW; varying vec3 vN;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main() {
        vec3 n = normalize(vN);
        vec3 v = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 r = reflect(-v, n);
        vec3 refl = mix(horizon, sky, smoothstep(0.0, 0.5, r.y));
        // aurora shimmer in the reflection
        refl += vec3(0.1, 0.6, 0.35) * smoothstep(0.1, 0.4, r.y) * (0.5 + 0.5 * sin(r.x * 6.0 + time * 0.3)) * 0.5 * aurora;
        vec3 col = mix(deep, refl, 0.25 + fres * 0.75);
        float spec = pow(max(dot(r, moonDir), 0.0), 400.0);
        col += vec3(1.0, 0.97, 0.9) * spec * 0.9;
        // foam around the iceberg
        float d = length(vW.xz - bergC);
        float foam = smoothstep(14.6, 13.2, d) * (0.55 + 0.45 * sin(d * 6.0 - time * 2.0 + h(floor(vW.xz * 3.0)) * 2.0));
        col = mix(col, vec3(0.85, 0.92, 1.0), clamp(foam, 0.0, 1.0) * 0.7);
        // distance fade to horizon
        float fog = smoothstep(60.0, 220.0, length(vW.xz - cameraPosition.xz));
        col = mix(col, horizon, fog);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}

export let oceanMat = null;
export function buildIceberg(ctx) {
  // the sea only covers the south of the valley (from the shoreline outward)
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(760, 400, 220, 120), oceanMaterial());
  ocean.geometry.rotateX(-Math.PI / 2);
  ocean.position.set(0, -1.1, 162);
  ctx.group.add(ocean);
  oceanMat = ocean.material;
  ctx.updaters.push((dt, t) => { ocean.material.uniforms.time.value = t; });

  const berg = new THREE.Group();
  ctx.group.add(berg);
  // faceted icy body
  const bodyGeo = new THREE.CylinderGeometry(13, 10.5, 6, 36, 4);
  const p = bodyGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const n = noise2(a * 3, y * 0.6) * 0.18 + noise2(a * 9, y) * 0.06;
    const k = y > 2.9 ? 1 : 1 + n;
    p.setXYZ(i, x * k, y + (y < -2.9 ? -noise2(a * 4, 0) * 3 : 0), z * k);
  }
  bodyGeo.computeVertexNormals();
  const iceBody = new THREE.Mesh(bodyGeo.toNonIndexed(), new THREE.MeshPhysicalMaterial({ color: 0x9fdcff, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.45, sheen: 0.5, sheenColor: 0xc8f2ff, flatShading: true, emissive: 0x0a3a66, emissiveIntensity: 0.25 }));
  iceBody.geometry.computeVertexNormals();
  iceBody.position.y = -3.05;
  iceBody.receiveShadow = true; iceBody.castShadow = true;
  berg.add(iceBody);
  // snow cap on top
  const capGeo = new THREE.CircleGeometry(12.6, 64, 0, Math.PI * 2);
  capGeo.rotateX(-Math.PI / 2);
  const cp = capGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), z = cp.getZ(i);
    const d = Math.hypot(x, z);
    cp.setY(i, d > 11 ? -(d - 11) * 0.25 : noise2(x * 0.3, z * 0.3) * 0.08);
  }
  capGeo.computeVertexNormals();
  const cap = new THREE.Mesh(capGeo, MAT.snow);
  cap.receiveShadow = true;
  cap.position.y = 0.0;
  berg.add(cap);
  // ice crystal clusters
  const crystalMat = new THREE.MeshPhysicalMaterial({ color: 0xbfeaff, roughness: 0.02, clearcoat: 1, metalness: 0.1, emissive: 0x2a7fd4, emissiveIntensity: 0.35, flatShading: true, transparent: true, opacity: 0.88 });
  [[-7, -6], [8, -5], [6, 7], [-8.5, 5.5], [0, -9.5]].forEach(([x, z]) => {
    const cl = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const hgt = 0.8 + Math.random() * 1.8;
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), crystalMat);
      c.scale.set(0.6 + Math.random() * 0.4, hgt, 0.6 + Math.random() * 0.4);
      c.position.set((Math.random() - 0.5) * 1.4, hgt * 0.3, (Math.random() - 0.5) * 1.4);
      c.rotation.set((Math.random() - 0.5) * 0.6, Math.random() * 3, (Math.random() - 0.5) * 0.6);
      c.castShadow = true;
      cl.add(c);
    }
    cl.position.set(x, 0, z);
    berg.add(cl);
    ctx.colliders.push({ x, z, r: 1.1 });
  });
  // fishing hole + little igloo
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1.0, 32), new THREE.MeshPhysicalMaterial({ color: 0x0a3060, roughness: 0.05, clearcoat: 1 }));
  hole.rotation.x = -Math.PI / 2; hole.position.set(5, 0.03, 1); berg.add(hole);
  const holeRim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.18, 10, 32), MAT.snowSoft); holeRim.rotation.x = -Math.PI / 2; holeRim.scale.z = 0.5; holeRim.position.set(5, 0.03, 1); berg.add(holeRim);
  ctx.colliders.push({ x: 5, z: 1, r: 1.1 });
  const igloo = new THREE.Group();
  const domeGeo = new THREE.SphereGeometry(2.4, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  const dome = new THREE.Mesh(domeGeo, MAT.snowSoft); igloo.add(dome);
  for (let r = 1; r < 5; r++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4 * Math.cos(r * 0.3), 0.03, 6, 48), new THREE.MeshStandardMaterial({ color: 0xc7d6f0, roughness: 0.9 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 2.4 * Math.sin(r * 0.3); igloo.add(ring);
  }
  const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 20, 1, true, -Math.PI / 2, Math.PI), MAT.snowSoft);
  tunnel.rotation.x = Math.PI / 2; tunnel.position.set(0, 0, 2.6); tunnel.material.side = THREE.DoubleSide; igloo.add(tunnel);
  const glowDoor = new THREE.Mesh(new THREE.CircleGeometry(0.8, 24, 0, Math.PI), MAT.windowGlow); glowDoor.position.set(0, 0, 2.0); igloo.add(glowDoor);
  const igl = new THREE.PointLight(0xffa860, 8, 6, 1.6); igl.position.set(0, 0.8, 3.6); igloo.add(igl);
  igloo.position.set(-3, 0, -7);
  igloo.rotation.y = 0.3;
  igloo.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  berg.add(igloo);
  ctx.colliders.push({ x: -3, z: -7, r: 2.6 });
  lightString(ctx, new THREE.Vector3(-5, 1.6, -4.3), new THREE.Vector3(-1, 1.6, -4.1), { sag: 0.4, count: 8 });

  // floating ice floes: noise-sculpted slabs, only out on the open (south) side of the berg
  const floes = [];
  const floeMat = new THREE.MeshPhysicalMaterial({ color: 0xe6f4ff, roughness: 0.3, clearcoat: 0.8, flatShading: true, vertexColors: true });
  for (let i = 0; i < 16; i++) {
    const a = 0.25 + Math.random() * (Math.PI - 0.5), r = 20 + Math.random() * 42;
    const fr = 1.2 + Math.random() * 2.2;
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const p = geo.attributes.position, col = [];
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k), ang = Math.atan2(z, x);
      const rr = 1 + noise2(ang * 2 + i, 0.5) * 0.35;
      p.setXYZ(k, x * fr * rr, y > 0 ? 0.25 + y * 0.12 : y * 0.7, z * fr * rr * 0.85);
      const c = y > 0.3 ? new THREE.Color(0xf6faff) : new THREE.Color(0x9fd6f6);
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const f = new THREE.Mesh(geo, floeMat);
    f.position.set(Math.cos(a) * r, -1.1, Math.sin(a) * r);
    f.rotation.y = Math.random() * 3;
    f.castShadow = true; f.receiveShadow = true;
    ctx.group.add(f);
    floes.push({ m: f, ph: Math.random() * 6 });
  }
  ctx.updaters.push((dt, t) => {
    floes.forEach(f => { f.m.position.y = -1.1 + Math.sin(t * 0.8 + f.ph) * 0.12; f.m.rotation.z = Math.sin(t * 0.6 + f.ph) * 0.04; });
  });
  ctx.berg = berg;
  Deco.fishingSpot(ctx, berg, 5, 1);
  Deco.pennants(ctx, berg, new THREE.Vector3(9.4, 3, -1.5), new THREE.Vector3(3.6, 3, -9.4), 0.7);
  Deco.barrel(ctx, -6.2, 0.6, 0.3, berg); Deco.rock(ctx, 9.6, 4.4, 0.8, berg); Deco.rock(ctx, -9.8, -1.8, 0.9, berg);
  ctx.colliders.push({ x: -6.2, z: 0.6, r: 0.55 }, { x: 9.6, z: 4.4, r: 0.6 }, { x: -9.8, z: -1.8, r: 0.65 });
  Deco.buoys(ctx, [[14, 6], [-15, -8], [8, -16], [-12, 13], [19, -9]]);

  ctx.group.add(createGlitter(500, () => { const a = Math.random() * 6.28, r = Math.random() * 11; return [Math.cos(a) * r, 0.08, Math.sin(a) * r]; }));
  ctx.exits = [];
}

// ======================================================================
// COCOA CAFÉ INTERIOR (dollhouse view: no front wall / ceiling)
// ======================================================================
export function buildLodge(ctx) {
  const W = 24, D = 15, H = 6.5, D_ = D;
  const floorTex = woodTexture('#8a5a33', '#4a2c14').clone(); floorTex.repeat.set(5, 3); floorTex.needsUpdate = true;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshPhysicalMaterial({ map: floorTex, roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.3 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; ctx.group.add(floor);
  const wallTex = logTexture().clone(); wallTex.repeat.set(6, 2.5); wallTex.needsUpdate = true;
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat); back.position.set(0, H / 2, -D / 2); back.receiveShadow = true; ctx.group.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat); left.rotation.y = Math.PI / 2; left.position.set(-W / 2, H / 2, 0); left.receiveShadow = true; ctx.group.add(left);
  const right = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat); right.rotation.y = -Math.PI / 2; right.position.set(W / 2, H / 2, 0); right.receiveShadow = true; ctx.group.add(right);
  // ceiling beams
  for (let i = -2; i <= 2; i++) {
    const beam = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.5, D, 2, 0.08), MAT.wood);
    beam.position.set(i * 5, H - 0.25, 0); beam.castShadow = true; ctx.group.add(beam);
  }
  // rug
  const rug = new THREE.Mesh(new THREE.CircleGeometry(3.6, 48), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 0.95 }));
  rug.rotation.x = -Math.PI / 2; rug.scale.y = 0.7; rug.position.set(0, 0.02, -2); rug.receiveShadow = true; ctx.group.add(rug);

  // stone fireplace
  const fp = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8a8f9c, roughness: 0.9 });
  for (let row = 0; row < 12; row++) for (let col = 0; col < 7; col++) {
    const x = -2.4 + col * 0.8 + (row % 2) * 0.4, y = 0.25 + row * 0.5;
    if (y < 2.4 && Math.abs(x) < 1.4) continue; // opening
    if (x > 2.6) continue;
    const s = new THREE.Mesh(new RoundedBoxGeometry(0.78, 0.48, 0.7, 2, 0.12), stoneMat);
    s.position.set(x, y, 0);
    s.material = stoneMat;
    s.scale.set(1, 1, 0.9 + Math.random() * 0.2);
    fp.add(s);
  }
  const firebox = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 0.5), new THREE.MeshStandardMaterial({ color: 0x120a06 })); firebox.position.set(0, 1.1, -0.15); fp.add(firebox);
  const mantle = new THREE.Mesh(new RoundedBoxGeometry(5.8, 0.3, 1.1, 2, 0.08), MAT.wood); mantle.position.set(0, 2.75, 0.25); fp.add(mantle);
  // logs + flames
  [[-0.4, 0.3], [0.4, -0.3]].forEach(([x, r]) => { const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.6, 10), MAT.bark); log.rotation.z = Math.PI / 2; log.rotation.y = r; log.position.set(x * 0.3, 0.25, 0.2); fp.add(log); });
  const flameMat = (c, i) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = [];
  [[0, 0.9, 0xff7b1c, 3], [-0.35, 0.7, 0xff5a1c, 2.5], [0.35, 0.75, 0xffa52c, 3], [0, 0.55, 0xffe08a, 4]].forEach(([x, s, c, i], k) => {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.28 * s, 1.1 * s, 12), flameMat(c, i));
    f.position.set(x, 0.35 + 0.55 * s, 0.25 + k * 0.02); fp.add(f); flames.push(f);
  });
  // stockings
  const stockColors = [0xc8102e, 0x1d8a4a, 0xc8102e, 0x2a5bd7];
  stockColors.forEach((c, i) => {
    const st = new THREE.Group();
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.6, 6, 12), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.9, sheen: 1, normalMap: knitNormal() })); leg.position.y = -0.45; st.add(leg);
    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.3, 6, 12), leg.material); foot.rotation.z = Math.PI / 2; foot.position.set(0.18, -0.85, 0); st.add(foot);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.22, 16), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 1, sheen: 1 })); cuff.position.y = -0.05; st.add(cuff);
    st.position.set(-1.8 + i * 1.2, 2.6, 0.75);
    fp.add(st);
  });
  // garland with lights on the mantle
  const gar = []; for (let i = 0; i <= 20; i++) gar.push(new THREE.Vector3(-2.9 + i * 0.29, 2.9 + Math.sin(i * 0.9) * 0.05 - Math.sin(i / 20 * Math.PI * 3) * 0.15, 0.8));
  fp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gar), 60, 0.1, 8), MAT.leaf));
  fp.position.set(0, 0, -D / 2 + 0.4);
  fp.traverse(c => { if (c.isMesh && c.material.blending !== THREE.AdditiveBlending) { c.castShadow = true; c.receiveShadow = true; } });
  ctx.group.add(fp);
  lightString(ctx, new THREE.Vector3(-2.9, 2.95, -D / 2 + 1.25), new THREE.Vector3(2.9, 2.95, -D / 2 + 1.25), { sag: 0.25, count: 14, wire: false });
  const fire = new THREE.PointLight(0xff8a3a, 30, 16, 1.4);
  fire.position.set(0, 1.2, -D / 2 + 1.6);
  fire.castShadow = true; fire.shadow.mapSize.set(512, 512); fire.shadow.bias = -0.002;
  ctx.group.add(fire);
  const embers = new Riser({ count: 30, origin: new THREE.Vector3(0, 0.6, -D / 2 + 0.7), color: 0xff9a3c, size: 0.25, life: 2, rise: 1.0, spread: 0.5, additive: true, opacity: 1, drift: 0 });
  ctx.group.add(embers.points);
  ctx.updaters.push((dt, t) => {
    embers.update(dt, t);
    fire.intensity = 26 + Math.sin(t * 17) * 3 + Math.sin(t * 7.3) * 4;
    flames.forEach((f, i) => { f.scale.y = 1 + Math.sin(t * 11 + i * 2) * 0.18; f.scale.x = 1 + Math.sin(t * 9 + i) * 0.1; });
  });
  ctx.colliders.push({ type: 'box', x: 0, z: -D / 2 + 0.6, hw: 3.2, hd: 1.2, rot: 0 });

  // windows with snowy night outside
  const nightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3b5cb0).multiplyScalar(1.1) });
  [[-7.5, -D / 2 + 0.02, 0], [7.5, -D / 2 + 0.02, 0], [-W / 2 + 0.02, -2, Math.PI / 2]].forEach(([x, z, ry]) => {
    const wg = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.0), nightMat); wg.add(pane);
    const fr = (w, h, px, py) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.15, 2, 0.04), MAT.frame); b.position.set(px, py, 0.05); wg.add(b); };
    fr(2.9, 0.16, 0, 1.06); fr(2.9, 0.16, 0, -1.06); fr(0.16, 2.0, -1.38, 0); fr(0.16, 2.0, 1.38, 0); fr(0.08, 2.0, 0, 0); fr(2.6, 0.08, 0, 0);
    const snowpile = new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.snowSoft); snowpile.scale.set(1, 0.2, 0.2); snowpile.position.set(0, -1.0, 0.0); wg.add(snowpile);
    const wr = wreath(0.6); wr.position.set(0, 1.55, 0.1); wg.add(wr);
    wg.position.set(x, 3.0, z); wg.rotation.y = ry;
    ctx.group.add(wg);
  });

  // small decorated tree in the corner
  christmasTree(ctx, 9, -4.5, 0.48);
  // counter with cocoa
  const counter = new THREE.Mesh(new RoundedBoxGeometry(1.4, 1.2, 5.5, 3, 0.1), MAT.wood);
  counter.position.set(-9.6, 0.6, -2.5); counter.castShadow = true; counter.receiveShadow = true; ctx.group.add(counter);
  const top = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.12, 5.8, 2, 0.05), new THREE.MeshPhysicalMaterial({ color: 0xece4d6, roughness: 0.2, clearcoat: 1 }));
  top.position.set(-9.6, 1.26, -2.5); ctx.group.add(top);
  ctx.colliders.push({ type: 'box', x: -9.6, z: -2.5, hw: 0.95, hd: 2.9, rot: 0 });
  const mugMats = [0xc8102e, 0xffffff, 0x1d8a4a].map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.2, clearcoat: 1 }));
  const cocoa = new THREE.MeshStandardMaterial({ color: 0x4a2412, roughness: 0.3 });
  const mug = (x, y, z, i) => {
    const m = new THREE.Group();
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.32, 20, 1, true), mugMats[i % 3]); cup.material.side = THREE.DoubleSide; m.add(cup);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.14, 20), mugMats[i % 3]); bottom.rotation.x = -Math.PI / 2; bottom.position.y = -0.16; m.add(bottom);
    const drink = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20), cocoa); drink.rotation.x = -Math.PI / 2; drink.position.y = 0.1; m.add(drink);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 8, 16), mugMats[i % 3]); handle.position.x = 0.18; m.add(handle);
    for (let k = 0; k < 3; k++) { const mm = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.07, 0.07, 1, 0.02), MAT.snowSoft); mm.position.set((k - 1) * 0.06, 0.13, (k % 2) * 0.05); m.add(mm); }
    m.position.set(x, y, z);
    ctx.group.add(m);
    const steam = new Riser({ count: 10, origin: new THREE.Vector3(x, y + 0.2, z), color: 0xffffff, size: 0.5, life: 2.2, rise: 0.4, spread: 0.06, opacity: 0.25, drift: 0 });
    ctx.group.add(steam.points);
    ctx.updaters.push((dt, t) => steam.update(dt, t));
  };
  [-1, 0.2, 1.4].forEach((zz, i) => mug(-9.5, 1.48, -2.5 + zz * 1.4, i));

  // armchairs facing the fire
  const chairMat = new THREE.MeshPhysicalMaterial({ color: 0x7a1f2b, roughness: 0.8, sheen: 1, sheenColor: 0xff9aa8, sheenRoughness: 0.5 });
  [[-3.4, -2.6, 0.5], [3.4, -2.6, -0.5]].forEach(([x, z, ry]) => {
    const ch = new THREE.Group();
    const seat = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.6, 1.6, 3, 0.25), chairMat); seat.position.y = 0.5; ch.add(seat);
    const backr = new THREE.Mesh(new RoundedBoxGeometry(1.8, 1.6, 0.45, 3, 0.2), chairMat); backr.position.set(0, 1.1, 0.65); ch.add(backr);
    [-1, 1].forEach(s => { const arm = new THREE.Mesh(new RoundedBoxGeometry(0.35, 0.8, 1.6, 3, 0.15), chairMat); arm.position.set(s * 0.9, 0.75, 0); ch.add(arm); });
    const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.6, 0.2, 3, 0.1), new THREE.MeshPhysicalMaterial({ color: 0x1d6b3f, roughness: 0.9, sheen: 1, normalMap: knitNormal() })); pillow.position.set(0.3, 1.05, 0.35); pillow.rotation.z = 0.2; ch.add(pillow);
    ch.position.set(x, 0, z); ch.rotation.y = Math.PI + ry;
    ch.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    ctx.group.add(ch);
    ctx.colliders.push({ x, z, r: 1.1 });
  });
  // hanging lanterns
  [-6, 6].forEach(x => {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5), MAT.iron); chain.position.set(x, H - 0.75, 1); ctx.group.add(chain);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), MAT.lampGlow); lamp.position.set(x, H - 1.6, 1); ctx.group.add(lamp);
    const l = new THREE.PointLight(0xffb066, 10, 12, 1.5); l.position.set(x, H - 1.9, 1); ctx.group.add(l);
  });

  // cosy extras
  Deco.bookshelf(ctx, 11.65, 2.2, -Math.PI / 2);
  Deco.rockingChair(ctx, 8.2, 1.5, 0.8);
  Deco.pictureFrame(ctx, -4.6, 3.6, -D_ / 2 + 0.06, 0, 0);
  Deco.pictureFrame(ctx, 4.6, 3.6, -D_ / 2 + 0.06, 0, 1);
  Deco.pottedPlant(ctx, -11.2, -6.7); Deco.pottedPlant(ctx, 11.2, -6.6); Deco.pottedPlant(ctx, -11, 6.3);
  Deco.candles(ctx, [[-2.55, 2.9, -6.85, 0.35], [-2.3, 2.9, -6.8, 0.22], [2.55, 2.9, -6.85, 0.35], [2.3, 2.9, -6.8, 0.22], [-9.5, 1.32, -4.6, 0.25]]);
  [-10, -5, 0, 5].forEach(x0 => Deco.ceilingGarland(ctx, new THREE.Vector3(x0 + 0.2, 5.95, -D_ / 2 + 0.25), new THREE.Vector3(x0 + 4.8, 5.95, -D_ / 2 + 0.25), 0.6));

  // the way out: a woven doormat in front of the café's side door
  const doorG = new THREE.Group();
  const mat = new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.05, 1.3, 2, 0.02), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 0.95 }));
  mat.position.y = 0.03; doorG.add(mat);
  const frameMat = MAT.wood;
  [-1.0, 1.0].forEach(s => { const j = new THREE.Mesh(new RoundedBoxGeometry(0.22, 2.9, 0.3, 2, 0.05), frameMat); j.position.set(s, 1.45, -0.75); doorG.add(j); });
  const lin = new THREE.Mesh(new RoundedBoxGeometry(2.4, 0.26, 0.34, 2, 0.06), frameMat); lin.position.set(0, 3.0, -0.75); doorG.add(lin);
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.75), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9fb8f0).multiplyScalar(1.2) })); outside.position.set(0, 1.4, -0.8); doorG.add(outside);
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshStandardMaterial({ map: signTexture('Out to Town', { bg: '#5c3a21', w: 480, h: 120 }), emissive: 0xffffff, emissiveIntensity: 0.15, emissiveMap: signTexture('Out to Town', { bg: '#5c3a21', w: 480, h: 120 }) }));
  exitSign.position.set(0, 3.35, -0.6); doorG.add(exitSign);
  doorG.position.set(-8, 0, 5.6); doorG.rotation.y = Math.PI;
  doorG.traverse(c => { if (c.isMesh) c.receiveShadow = true; });
  ctx.group.add(doorG);
  ctx.exits = [{ x: -8, z: 5.6, r: 1.0, target: 'world', spawn: null }];
  ctx.counter = new THREE.Vector3(-8.4, 0, -2.5);
  ctx.hearth = new THREE.Vector3(0, 0, -4.2);
  ctx.chairs = [{ x: -3.4, z: -2.6, ry: Math.PI + 0.5 }, { x: 3.4, z: -2.6, ry: Math.PI - 0.5 }, { x: 8.2, z: 1.5, ry: 0.8, rocking: true }];
}

// ======================================================================
// Zone data: gifts and NPCs are in each zone's local coordinates (world.js shifts them into place).
export const ZONES = {
  town: {
    name: 'Town Square', icon: '🎄', desc: 'Giant tree, shops & frozen pond', sky: 'dusk', interior: false,
    spawn: [0, 7], bounds: { type: 'circle', x: 0, z: -3, r: 22 }, build: buildTown,
    gifts: [[-15, 3], [15, -2], [6, -17]],
    npcs: [
      // villagers' activities + daily schedules live in villagers.js
      { name: 'Barnaby', x: -4.6, z: 0.6, colorIdx: 4, hat: 'beanie', scarf: 'red', puff: 'none', lines: ['Bet you can\'t dodge THIS!', 'Pip throws like a seagull 😆', 'Snowball season is the best season!'] },
      { name: 'Pip', x: 2.6, z: -0.4, colorIdx: 9, hat: 'antlers', scarf: 'candy', puff: 'none', scale: 0.78, lines: ['Barnaby can\'t hit me! Nyeh! 😝', 'Try throwing a snowball with T!', 'Hi!! 👋'] },
      { name: 'Mayor Waddles', x: 0.5, z: 3.5, colorIdx: 7, hat: 'tophat', scarf: 'green', puff: 'none', scale: 1.12, lines: ['A splendid tree, if I say so myself!', 'Every lantern polished. Ahem.', 'Welcome to Snowdrift Valley, citizen!'] },
      { name: 'Mina', x: -24, z: -4.4, colorIdx: 1, hat: 'beret', scarf: 'aurora', puff: 'pink', lines: ['The Peaks look like meringue today 🎨', 'Hold still… perfect!', 'Art is mostly waiting for the light.'] },
      { name: 'Toby', x: 9, z: -12, colorIdx: 8, hat: 'propeller', scarf: 'blue', puff: 'gold', scale: 0.7, lines: ['Wanna see me kick a pinecone? 🌲', 'I\'m building the BIGGEST snowball!', 'Wheee!'] },
      { name: 'Juniper', x: 7.4, z: 10.8, colorIdx: 1, hat: 'earmuffs', scarf: 'blue', puff: 'white', scale: 0.82, stay: true, lines: ['Have you seen my ice-skate? 😢', 'The pond is no fun with one skate…'] }
    ]
  },
  forts: {
    name: 'Snow Forts', icon: '🏰', desc: 'Snowball Blitz minigame & the clock tower', sky: 'dusk', interior: false,
    spawn: [-15, 2], bounds: { type: 'circle', x: 0, z: 0, r: 19 }, build: buildForts,
    gifts: [[-12, -10], [12, 9], [0, 12]],
    npcs: [
      { name: 'Scout Kira', x: -6.6, z: -0.6, colorIdx: 5, hat: 'beanie', scarf: 'red', puff: 'pink', lines: ['Red fort, all clear! ❄️', 'Practice makes perfect aim.', 'Step on the ring for Snowball Blitz!'] },
      { name: 'Cadet Bruno', x: 6.6, z: -0.6, colorIdx: 0, hat: 'elf', scarf: 'blue', puff: 'blue', scale: 1.08, lines: ['Blue fort reporting for duty!', 'One day I\'ll hit the gold target…', 'Brrr, guard duty is chilly.'] }
    ]
  },
  iceberg: {
    name: 'The Iceberg', icon: '🧊', desc: 'Northern lights over the sea', sky: 'night', interior: false,
    spawn: [-6, 3], bounds: { type: 'circle', x: 0, z: 0, r: 11 }, build: buildIceberg,
    gifts: [[7, -3], [-6, 8], [2, -6]],
    npcs: [
      { name: 'Skipper', x: 3, z: 3, colorIdx: 0, hat: 'santa', scarf: 'none', puff: 'none', lines: ['Look up — the aurora is out!', 'Let\'s all dance and tip the iceberg!', 'Fish are biting tonight 🎣'] },
      { name: 'Captain Barnacle', x: 17, z: 9.5, colorIdx: 7, hat: 'captain', scarf: 'none', puff: 'none', scale: 1.16, stay: true, lines: ['Brrr. Forty winters on this rock.', 'Ships ahoy… no, just a seagull.', 'Fine night for a cocoa.'] },
      { name: 'Salty Finn', x: -7.6, z: -27.4, colorIdx: 6, hat: 'beanie', scarf: 'green', puff: 'none', scale: 1.05, stay: true, lines: ['Shh… they\'re biting 🎣', 'Caught one THIS big last winter.', 'Patience is the best bait.'] }
    ]
  },
  peaks: {
    name: 'Frosty Peaks', icon: '🏔️', desc: 'Parkour minigame in the clouds', sky: 'dusk', interior: false, void: true,
    spawn: [0, 6], bounds: { type: 'rect', minX: -12, maxX: 12, minZ: -78, maxZ: 10.6 },
    gifts: [[1.0, -14.2, 1.3], [1.4, -41.0, 5.8], [5.6, -54.6, 7.0]],
    npcs: [
      { name: 'Coach Frost', x: 3.2, z: 5.6, colorIdx: 2, hat: 'beanie', scarf: 'candy', puff: 'gold', stay: true, lines: ['Space to jump! You got this! 💪', 'Pink pads bounce you sky high!', 'Fall off? You pop back at the last flag 🚩', 'Can you beat one minute?'] },
      { name: 'Summit Sue', x: 2.2, z: -72.8, colorIdx: 5, hat: 'crown', scarf: 'red', puff: 'pink', stay: true, lines: ['You made it to the top! 🏆', 'What a view up here ✨', 'Ring the bell, champ! 🔔'] }
    ]
  },
  lodge: {
    name: 'Cocoa Café', icon: '☕', desc: 'Crackling fire & hot cocoa', sky: null, interior: true,
    spawn: [-6.5, 3.5], bounds: { type: 'rect', minX: -11.2, maxX: 11.2, minZ: -6.6, maxZ: 6.8 }, build: buildLodge,
    gifts: [[10, 3], [-3, -5.8], [5.5, 5]],
    npcs: [
      { name: 'Barista Hazel', x: -8, z: -2.5, colorIdx: 3, hat: 'elf', scarf: 'red', puff: 'none', lines: ['Hot cocoa? Extra marshmallows! ☕', 'Warm up by the fire, dear!'], stay: true },
      { name: 'Grandpa Waddle', x: -3.4, z: -2.6, colorIdx: 7, hat: 'santa', scale: 1.08, scarf: 'green', puff: 'gold', lines: ['Back in my day, the snow was deeper…', 'Ho ho ho! 🎅', 'Pull up a chair, youngster.'], stay: true },
      { name: 'Maple', x: 8.2, z: 1.5, colorIdx: 4, hat: 'earmuffs', scarf: 'candy', puff: 'white', stay: true, lines: ['This book is SO good 📖', 'Mmm, cinnamon cocoa.', 'The rocking chair is the best seat.'] }
    ]
  }
};
