// The vale itself: seeded terrain, biomes, roads, props and collision.
// Everything is generated from one seed, so the world is identical every visit
// and the minimap always matches the ground under your feet.

import { WORLD, ROADS, VILLAGES, BEACONS, LANDMARKS } from './config.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x, y, scale, seed) {
  const gx = x / scale, gy = y / scale;
  const x0 = Math.floor(gx), y0 = Math.floor(gy);
  const fx = gx - x0, fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0 + seed, y0), b = hash2(x0 + 1 + seed, y0);
  const c = hash2(x0 + seed, y0 + 1), d = hash2(x0 + 1 + seed, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Landmark geography carved into the noise: a lake basin in the south-east,
// the caldera cone in the north-east, pine hills in the north-west and a
// gentle wheat plain in the south-west.
const heightCache = new Map();
export function heightAt(x, y) {
  const key = Math.round(x * 2) * 1024 + Math.round(y * 2);
  const cached = heightCache.get(key);
  if (cached !== undefined) return cached;
  const h = computeHeight(x, y);
  if (heightCache.size < 90000) heightCache.set(key, h);
  return h;
}

function computeHeight(x, y) {
  let h = smoothNoise(x, y, 46, 11) * 0.62 + smoothNoise(x, y, 17, 71) * 0.38;
  const lake = dist(x, y, 186, 192);
  h -= clamp((52 - lake) / 52, 0, 1) * 0.85;
  const caldera = dist(x, y, 206, 34);
  h += clamp((58 - caldera) / 58, 0, 1) * 1.15;
  if (caldera < 13) h -= (13 - caldera) / 13 * 0.55;
  const pines = dist(x, y, 52, 52);
  h += clamp((70 - pines) / 70, 0, 1) * 0.42;
  const wheat = dist(x, y, 48, 184);
  h = h * (1 - clamp((64 - wheat) / 64, 0, 1) * 0.55) + 0.34 * clamp((64 - wheat) / 64, 0, 1);
  for (const v of VILLAGES) {
    const d = dist(x, y, v.x, v.y);
    if (d < 17) h = h * (d / 17) + 0.4 * (1 - d / 17);
  }
  const edge = Math.min(x, y, WORLD.size - x, WORLD.size - y);
  if (edge < 14) h += (14 - edge) / 14 * 0.9;
  return h;
}

export const WATER_LEVEL = 0.16;
export const isWater = (x, y) => heightAt(x, y) < WATER_LEVEL;

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return dist(px, py, ax + dx * t, ay + dy * t);
}

export function roadDistance(x, y) {
  let best = Infinity;
  for (const road of ROADS) {
    for (let i = 0; i + 1 < road.length; i++) {
      const d = segmentDistance(x, y, road[i][0], road[i][1], road[i + 1][0], road[i + 1][1]);
      if (d < best) best = d;
    }
  }
  return best;
}

export function biomeAt(x, y) {
  const h = heightAt(x, y);
  if (h < WATER_LEVEL) return 'water';
  if (h < WATER_LEVEL + 0.045) return 'sand';
  const wobble = (smoothNoise(x, y, 26, 517) - 0.5) * 30;
  if (dist(x, y, 206, 34) < 46 + wobble && h > 0.62) return 'ash';
  if (h > 1.28) return 'snow';
  if (h > 0.95) return 'rock';
  if (dist(x, y, 52, 52) < 58 + wobble) return 'pinewood';
  if (dist(x, y, 48, 184) < 52 - wobble) return 'wheat';
  if (smoothNoise(x, y, 30, 301) > 0.66) return 'meadow';
  return 'grass';
}

const TILE_COLORS = {
  water: ['#3d7ea6', '#4284ab', '#39779e'],
  sand: ['#e3cd96', '#e0c891', '#e6d09c'],
  ash: ['#6b5a52', '#6f5e55', '#67554e'],
  snow: ['#eef2f4', '#e9eff2', '#f2f5f7'],
  rock: ['#8d8a92', '#87848d', '#929097'],
  pinewood: ['#4d7a52', '#4a7550', '#517f56'],
  wheat: ['#d9b45e', '#d5b059', '#ddb864'],
  meadow: ['#7db35f', '#79ad5c', '#81b864'],
  grass: ['#69a85c', '#65a359', '#6dad61'],
};

// Tile colours and heights are cached: the renderer asks for thousands of
// them every frame, and the vale never changes shape.
const tileColorCache = new Map();
export function tileColor(x, y) {
  const key = x * 256 + y;
  let color = tileColorCache.get(key);
  if (color) return color;
  const road = roadDistance(x + 0.5, y + 0.5);
  if (road < 1.15 && !isWater(x + 0.5, y + 0.5)) {
    color = road < 0.55 ? '#c9a876' : '#c2a26f';
  } else {
    const shades = TILE_COLORS[biomeAt(x + 0.5, y + 0.5)];
    color = shades[Math.floor(hash2(x * 3, y * 3) * shades.length)];
  }
  tileColorCache.set(key, color);
  return color;
}

function nearAny(x, y, points, r) {
  return points.some((p) => dist(x, y, p.x, p.y) < r);
}

// Deterministic scenery. Props carry a sort key (x + y) so the renderer can
// painter-sort them against houses, beacons and the keeper.
export function buildProps() {
  const rng = mulberry32(20261224);
  const props = [];
  const clearings = [...VILLAGES, ...BEACONS, ...LANDMARKS];
  for (let i = 0; i < 5200; i++) {
    const x = 4 + rng() * (WORLD.size - 8);
    const y = 4 + rng() * (WORLD.size - 8);
    const biome = biomeAt(x, y);
    if (biome === 'water') continue;
    if (roadDistance(x, y) < 2.1) continue;
    if (nearAny(x, y, clearings, 6.5)) continue;
    const roll = rng();
    if (biome === 'pinewood' && roll < 0.72) props.push({ kind: 'pine', x, y, s: 0.8 + rng() * 0.7, seed: rng() });
    else if ((biome === 'grass' || biome === 'meadow') && roll < 0.3) props.push({ kind: 'oak', x, y, s: 0.75 + rng() * 0.65, seed: rng() });
    else if (biome === 'wheat' && roll < 0.16) props.push({ kind: 'haystack', x, y, s: 0.8 + rng() * 0.5, seed: rng() });
    else if ((biome === 'rock' || biome === 'ash' || biome === 'snow') && roll < 0.4) props.push({ kind: 'rock', x, y, s: 0.6 + rng() * 1.1, seed: rng() });
    else if (roll < 0.1) props.push({ kind: 'flowers', x, y, s: 0.7 + rng() * 0.6, seed: rng() });
    else if (roll < 0.2) props.push({ kind: 'grass', x, y, s: 0.7 + rng() * 0.6, seed: rng() });
  }
  // Road lamps: a dotted line of light that makes the route readable at night.
  for (const road of ROADS) {
    for (let i = 0; i + 1 < road.length; i++) {
      const [ax, ay] = road[i], [bx, by] = road[i + 1];
      const steps = Math.floor(dist(ax, ay, bx, by) / 9);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const x = ax + (bx - ax) * t + 1.6, y = ay + (by - ay) * t - 1.6;
        if (!isWater(x, y)) props.push({ kind: 'lamp', x, y, s: 1, seed: hash2(x | 0, y | 0) });
      }
    }
  }
  // Reeds and lily pads around Mirrorlake.
  for (let i = 0; i < 260; i++) {
    const x = 138 + rng() * 92, y = 146 + rng() * 86;
    if (isWater(x, y)) props.push({ kind: rng() < 0.5 ? 'lily' : 'reed', x, y, s: 0.7 + rng() * 0.7, seed: rng() });
  }
  return props;
}

// Houses ring each village plaza; market stalls crowd Lanternheart.
export function buildHouses() {
  const rng = mulberry32(777);
  const houses = [];
  for (const v of VILLAGES) {
    for (let i = 0; i < v.houses; i++) {
      const angle = (i / v.houses) * Math.PI * 2 + rng() * 0.5;
      const radius = 6.5 + rng() * 6;
      const x = v.x + Math.cos(angle) * radius;
      const y = v.y + Math.sin(angle) * radius * 0.82;
      if (roadDistance(x, y) < 2.6) continue;
      houses.push({
        x, y, w: 2.6 + rng() * 1.6, d: 2.4 + rng() * 1.4,
        h: 2.2 + rng() * 1.5, roof: v.roof, wall: v.wall, seed: rng(),
        village: v.id,
      });
    }
  }
  for (let i = 0; i < 7; i++) {
    const angle = i / 7 * Math.PI * 2;
    houses.push({
      x: 114 + Math.cos(angle) * 5.2, y: 126 + Math.sin(angle) * 4.2,
      w: 1.9, d: 1.7, h: 1.5, roof: ['#d96a7b', '#2e8f86', '#f2b544'][i % 3],
      wall: '#e8d3a8', seed: rng(), village: 'lanternheart', stall: true,
    });
  }
  return houses;
}

// Sky shards and lost paper lanterns: the collectibles that reward detours.
export function buildCollectibles() {
  const rng = mulberry32(4242);
  const shards = [];
  while (shards.length < 24) {
    const x = 10 + rng() * (WORLD.size - 20);
    const y = 10 + rng() * (WORLD.size - 20);
    if (isWater(x, y) || roadDistance(x, y) < 3) continue;
    shards.push({ x, y, taken: false, seed: rng() });
  }
  const lanterns = [
    { x: 96, y: 58 }, { x: 140, y: 162 }, { x: 34, y: 118 },
    { x: 204, y: 104 }, { x: 118, y: 206 },
  ].map((p) => ({ ...p, taken: false }));
  return { shards, lanterns };
}

export function nearestDistrict(x, y, districts) {
  let best = districts[0], bestD = Infinity;
  for (const d of districts) {
    const dd = dist(x, y, d.x, d.y) - d.r;
    if (dd < bestD) { bestD = dd; best = d; }
  }
  return best;
}

export function blockedAt(x, y, houses) {
  if (x < 3 || y < 3 || x > WORLD.size - 3 || y > WORLD.size - 3) return true;
  if (isWater(x, y)) return true;
  if (heightAt(x, y) > 1.62) return true;
  for (const h of houses) {
    if (Math.abs(x - h.x) < h.w * 0.52 && Math.abs(y - h.y) < h.d * 0.52) return true;
  }
  for (const b of BEACONS) if (dist(x, y, b.x, b.y) < 1.7) return true;
  return false;
}

export { dist, clamp };
