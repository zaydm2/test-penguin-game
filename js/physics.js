// Collision + support queries shared by the player, NPCs, pets and rolled snowballs.
// Ground is the sculpted terrain (world) or a flat floor (café), plus any platforms on top.
import * as THREE from 'three';
import { G } from './state.js';
import { terrainHeight } from './world.js';

export const GRAVITY = 24, JUMP_V = 8.4, STEP = 0.35, EDGE_GRACE = 0.22;

export function groundAt(x, z) { return G.current && G.current.def.terrain ? terrainHeight(x, z) : 0; }

// terrain gradient (dh/dx, dh/dz) for sliding downhill
export function slopeAt(x, z) {
  if (!G.current.def.terrain) return { gx: 0, gz: 0 };
  const e = 0.6;
  return { gx: (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e), gz: (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e) };
}

export function pushOut(e, c, r) {
  if (c.type === 'box') {
    const cos = Math.cos(c.rot || 0), sin = Math.sin(c.rot || 0);
    let lx = (e.x - c.x) * cos - (e.z - c.z) * sin;
    let lz = (e.x - c.x) * sin + (e.z - c.z) * cos;
    if (Math.abs(lx) < c.hw + r && Math.abs(lz) < c.hd + r) {
      const px = c.hw + r - Math.abs(lx), pz = c.hd + r - Math.abs(lz);
      if (px < pz) lx = Math.sign(lx) * (c.hw + r); else lz = Math.sign(lz) * (c.hd + r);
      e.x = c.x + lx * cos + lz * sin;
      e.z = c.z - lx * sin + lz * cos;
      return true;
    }
  } else {
    const dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz), min = c.r + r;
    if (d < min && d > 0.0001) { e.x = c.x + dx / d * min; e.z = c.z + dz / d * min; return true; }
  }
  return false;
}

export function inPlat(p, x, z, pad) {
  if (p.type === 'cyl') return Math.hypot(x - p.x, z - p.z) < p.r + pad;
  const cos = Math.cos(p.rot || 0), sin = Math.sin(p.rot || 0);
  const lx = (x - p.x) * cos - (z - p.z) * sin, lz = (x - p.x) * sin + (z - p.z) * cos;
  return Math.abs(lx) < p.hw + pad && Math.abs(lz) < p.hd + pad;
}
// top of a platform at (x,z) — ramps (bridge segments) interpolate along their length
function platTop(p, x, z) {
  if (!p.ramp) return p.top;
  const cos = Math.cos(p.rot), sin = Math.sin(p.rot);
  const lz = (x - p.x) * sin + (z - p.z) * cos;
  const t = THREE.MathUtils.clamp((lz + p.hd) / (2 * p.hd), 0, 1);
  return THREE.MathUtils.lerp(p.ramp.t0, p.ramp.t1, t);
}

let cols = 0;
export function resolveCollisions(e, r = 0.55) {
  const ctx = G.current;
  for (const c of ctx.colliders) {
    if (c.minY !== undefined && e.y < c.minY) continue;
    if (Math.abs(c.x - e.x) > 6 || Math.abs(c.z - e.z) > 6) { if (c.type !== 'box' || Math.abs(c.x - e.x) > 12 || Math.abs(c.z - e.z) > 12) continue; }
    if (pushOut(e, c, r)) cols++;
  }
  // the sides of platforms that are taller than a small step act as walls
  for (const p of ctx.platforms) {
    if (p.top > e.y + STEP && p.bottom < e.y + 1.4) pushOut(e, p, 0.38);
  }
  const b = ctx.def.bounds;
  if (b.type === 'circle') {
    const dx = e.x - b.x, dz = e.z - b.z, d = Math.hypot(dx, dz);
    if (d > b.r) { e.x = b.x + dx / d * b.r; e.z = b.z + dz / d * b.r; }
  } else {
    e.x = THREE.MathUtils.clamp(e.x, b.minX, b.maxX);
    e.z = THREE.MathUtils.clamp(e.z, b.minZ, b.maxZ);
  }
}

// highest surface under (x, z) that an entity at height fromY can stand on
export function supportAt(x, z, fromY) {
  let y = groundAt(x, z), plat = null;
  for (const p of G.current.platforms) {
    if (!inPlat(p, x, z, EDGE_GRACE)) continue;
    const top = platTop(p, x, z);
    if (top <= fromY + STEP && top > y) { y = top; plat = p; }
  }
  return { y, plat };
}
export function placeOnSupport(e, y = 100) {
  const s = supportAt(e.x, e.z, y);
  e.y = isFinite(s.y) ? s.y : groundAt(e.x, e.z); e.vy = 0; e.onGround = true; e.plat = s.plat;
  e.supportY = e.lastGroundY = e.y;
}

// Horizontal move with terrain walls: steep rises can't be walked up (cliffs, chute lips, rim mountains).
export function moveWithTerrain(e, nx, nz, maxSlope = 1.25) {
  const ox = e.x, oz = e.z;
  if (!G.current.def.terrain) { e.x = nx; e.z = nz; return; }
  const ok = (x, z) => {
    const h = terrainHeight(x, z);
    if (h <= e.y + 0.08) return true; // at or below our feet
    // on a platform above the terrain? the terrain doesn't matter
    if (e.plat && e.y > h + 0.05) return true;
    const d = Math.hypot(x - ox, z - oz) || 1e-4;
    const rise = h - Math.max(e.y, terrainHeight(ox, oz));
    return e.onGround ? rise / d < maxSlope && rise < 0.6 : rise < 0.05;
  };
  if (ok(nx, nz)) { e.x = nx; e.z = nz; return; }
  if (ok(nx, oz)) { e.x = nx; return 'x'; }
  if (ok(ox, nz)) { e.z = nz; return 'z'; }
  return 'blocked';
}
