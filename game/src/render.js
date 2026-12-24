// Isometric renderer for the vale: sky and horizon, height-shaded terrain,
// painter-sorted scenery, beacon towers with light beams, the keeper and
// the lantern cart, and a day/night cycle that tints the whole world.

import { WORLD, PALETTE, BEACONS, LANDMARKS } from './config.js';
import { heightAt, tileColor, biomeAt, hash2, clamp, dist } from './world.js';

export function daylightAt(hour) {
  // 1 at noon, 0 at midnight, smooth shoulders at dawn and dusk.
  const t = (hour - 6) / 12;
  if (t <= 0 || t >= 1) return 0;
  return Math.pow(Math.sin(t * Math.PI), 0.65);
}

export function skyColors(hour) {
  const day = daylightAt(hour);
  const dusk = clamp(1 - Math.abs(day - 0.32) / 0.32, 0, 1);
  const mix = (a, b, t) => {
    const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
    const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
    return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
  };
  return PALETTE.skyNight.map((night, i) => {
    const base = mix(night, PALETTE.skyDay[i], day);
    return dusk > 0.05 && day > 0.02 ? mix(base.startsWith('#') ? base : PALETTE.skyDusk[i], PALETTE.skyDusk[i], dusk * 0.55) : base;
  });
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.time = 0;
  }

  project(state, x, y, lift = 0) {
    const { camera } = state;
    const z = camera.zoom;
    const sx = this.canvas.width / 2 + ((x - y) - (camera.x - camera.y)) * (WORLD.tileW / 2) * z;
    const sy = this.canvas.height / 2 + ((x + y) - (camera.x + camera.y)) * (WORLD.tileH / 2) * z
      - heightAt(x, y) * 24 * z - lift * z;
    return { x: sx, y: sy };
  }

  unproject(state, sx, sy) {
    const { camera } = state;
    const z = camera.zoom;
    const d = (sx - this.canvas.width / 2) / ((WORLD.tileW / 2) * z) + (camera.x - camera.y);
    const s = (sy - this.canvas.height / 2) / ((WORLD.tileH / 2) * z) + (camera.x + camera.y);
    return { x: (s + d) / 2, y: (s - d) / 2 };
  }

  draw(state, dt) {
    this.time += dt;
    const ctx = this.ctx;
    const { width: w, height: h } = this.canvas;
    this.drawSky(state, w, h);
    this.drawTerrain(state);
    this.drawRoute(state);
    this.drawCollectibles(state);
    this.drawActors(state);
    this.drawParticles(state);
    this.drawNight(state, w, h);
    this.drawVignette(w, h);
  }

  drawSky(state, w, h) {
    const ctx = this.ctx;
    const colors = skyColors(state.hour);
    const grad = ctx.createLinearGradient(0, 0, 0, h * 0.62);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(0.55, colors[1]);
    grad.addColorStop(1, colors[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const day = daylightAt(state.hour);
    // Stars fade in as the light leaves.
    if (day < 0.55) {
      ctx.fillStyle = `rgba(255,246,214,${(0.55 - day) * 1.4})`;
      for (let i = 0; i < 130; i++) {
        const x = hash2(i, 7) * w, y = hash2(i, 13) * h * 0.42;
        const tw = 0.6 + 0.4 * Math.sin(this.time * 2 + i);
        ctx.globalAlpha = tw;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    // Sun by day, moon by night, both riding the same arc.
    const arc = ((state.hour - 6) / 12) * Math.PI;
    const sunX = w * 0.5 - Math.cos(arc) * w * 0.38;
    const sunY = h * 0.4 - Math.sin(arc) * h * 0.3;
    if (day > 0.03) {
      const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
      glow.addColorStop(0, 'rgba(255,226,150,0.95)');
      glow.addColorStop(0.25, 'rgba(255,196,96,0.45)');
      glow.addColorStop(1, 'rgba(255,196,96,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sunX - 140, sunY - 140, 280, 280);
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath(); ctx.arc(sunX, sunY, 26, 0, Math.PI * 2); ctx.fill();
    } else {
      const moonArc = (((state.hour + 18) % 24) / 12) * Math.PI;
      const mx = w * 0.5 - Math.cos(moonArc) * w * 0.36;
      const my = h * 0.36 - Math.sin(moonArc) * h * 0.26;
      ctx.fillStyle = '#e9edf7';
      ctx.beginPath(); ctx.arc(mx, my, 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = colors[0];
      ctx.beginPath(); ctx.arc(mx + 9, my - 5, 17, 0, Math.PI * 2); ctx.fill();
    }
    // Parallax horizon: two mountain ridges and a pine silhouette line.
    this.ridge(state, h * 0.34, 0.012, 90, day, '#5a6f96', 3);
    this.ridge(state, h * 0.42, 0.02, 64, day, '#41597a', 17);
    ctx.fillStyle = day > 0.4 ? 'rgba(46,84,66,0.85)' : 'rgba(18,30,44,0.92)';
    const off = (state.camera.x - state.camera.y) * 6;
    for (let x = -40; x < w + 40; x += 26) {
      const px = x - (off % 26);
      const ph = 26 + hash2(Math.floor((x + off) / 26), 5) * 30;
      ctx.beginPath();
      ctx.moveTo(px, h * 0.5);
      ctx.lineTo(px + 13, h * 0.5 - ph);
      ctx.lineTo(px + 26, h * 0.5);
      ctx.closePath(); ctx.fill();
    }
  }

  ridge(state, baseY, parallax, amp, day, color, seed) {
    const ctx = this.ctx;
    const w = this.canvas.width;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.35 + day * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, baseY + amp);
    const off = (state.camera.x + state.camera.y) * parallax * 40;
    for (let x = 0; x <= w; x += 32) {
      const n = hash2(Math.floor((x + off) / 90) + seed, seed);
      const n2 = hash2(Math.floor((x + off) / 90) + 1 + seed, seed);
      const t = ((x + off) % 90) / 90;
      const y = baseY - (n + (n2 - n) * t) * amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, baseY + amp);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawTerrain(state) {
    const ctx = this.ctx;
    const { camera } = state;
    const z = camera.zoom;
    const hw = WORLD.tileW / 2 * z, hh = WORLD.tileH / 2 * z;
    const radius = Math.ceil(35 / z);
    const x0 = Math.max(0, Math.floor(camera.x - radius));
    const x1 = Math.min(WORLD.size - 1, Math.ceil(camera.x + radius));
    const y0 = Math.max(0, Math.floor(camera.y - radius));
    const y1 = Math.min(WORLD.size - 1, Math.ceil(camera.y + radius));
    const day = daylightAt(state.hour);
    for (let s = x0 + y0; s <= x1 + y1; s++) {
      for (let x = Math.max(x0, s - y1); x <= Math.min(x1, s - y0); x++) {
        const y = s - x;
        const p = this.project(state, x + 0.5, y + 0.5);
        if (p.x < -80 || p.x > this.canvas.width + 80 || p.y < -80 || p.y > this.canvas.height + 90) continue;
        const biome = biomeAt(x + 0.5, y + 0.5);
        let color = tileColor(x, y);
        if (biome === 'water') {
          const shimmer = Math.sin(this.time * 1.6 + x * 0.7 + y * 0.5) > 0.72;
          if (shimmer) color = '#6fa8c8';
        }
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - hh - 0.7);
        ctx.lineTo(p.x + hw + 0.7, p.y);
        ctx.lineTo(p.x, p.y + hh + 0.7);
        ctx.lineTo(p.x - hw - 0.7, p.y);
        ctx.closePath(); ctx.fill();
        // Cliff skirt where the land falls away toward the viewer.
        const drop = heightAt(x + 0.5, y + 0.5) - heightAt(x + 1.5, y + 1.5);
        if (drop > 0.09 && biome !== 'water') {
          ctx.fillStyle = 'rgba(90,64,44,0.55)';
          const skirt = Math.min(26, drop * 90) * z;
          ctx.beginPath();
          ctx.moveTo(p.x - hw, p.y);
          ctx.lineTo(p.x, p.y + hh);
          ctx.lineTo(p.x + hw, p.y);
          ctx.lineTo(p.x + hw, p.y + skirt);
          ctx.lineTo(p.x, p.y + hh + skirt);
          ctx.lineTo(p.x - hw, p.y + skirt);
          ctx.closePath(); ctx.fill();
        }
        if (day < 0.5 && hash2(x, y) > 0.986 && biome !== 'water') {
          ctx.fillStyle = `rgba(255,240,170,${0.5 + 0.5 * Math.sin(this.time * 3 + x)})`;
          ctx.fillRect(p.x - 1.5, p.y - 6 * z + Math.sin(this.time * 2 + y) * 3, 3, 3);
        }
      }
    }
  }

  drawRoute(state) {
    const ctx = this.ctx;
    const target = state.routeMarker || state.questTargetPos;
    if (!target) return;
    const from = state.player;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,214,110,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 10]);
    ctx.lineDashOffset = -this.time * 26;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const steps = 26;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = from.x + (target.x - from.x) * t;
      const y = from.y + (target.y - from.y) * t;
      const p = this.project(state, x, y, 2);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    const tp = this.project(state, target.x, target.y, 6 + Math.sin(this.time * 3) * 3);
    ctx.fillStyle = '#ffd66e';
    ctx.beginPath();
    ctx.moveTo(tp.x, tp.y - 14 * state.camera.zoom);
    ctx.lineTo(tp.x + 8 * state.camera.zoom, tp.y);
    ctx.lineTo(tp.x, tp.y + 14 * state.camera.zoom);
    ctx.lineTo(tp.x - 8 * state.camera.zoom, tp.y);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  drawCollectibles(state) {
    const ctx = this.ctx;
    const z = state.camera.zoom;
    for (const shard of state.collectibles.shards) {
      if (shard.taken || dist(shard.x, shard.y, state.camera.x, state.camera.y) > 52) continue;
      const bob = 8 + Math.sin(this.time * 2.4 + shard.seed * 9) * 3;
      const p = this.project(state, shard.x, shard.y, bob);
      const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 26 * z);
      glow.addColorStop(0, 'rgba(150,220,255,0.8)');
      glow.addColorStop(1, 'rgba(150,220,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(p.x - 28 * z, p.y - 28 * z, 56 * z, 56 * z);
      ctx.fillStyle = '#bfe9ff';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 11 * z);
      ctx.lineTo(p.x + 6 * z, p.y);
      ctx.lineTo(p.x, p.y + 11 * z);
      ctx.lineTo(p.x - 6 * z, p.y);
      ctx.closePath(); ctx.fill();
    }
    for (const lantern of state.collectibles.lanterns) {
      if (lantern.taken || dist(lantern.x, lantern.y, state.camera.x, state.camera.y) > 52) continue;
      const p = this.project(state, lantern.x, lantern.y, 10 + Math.sin(this.time * 2) * 2);
      ctx.fillStyle = '#ffb84d';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 8 * z, 10 * z, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a4a2f'; ctx.lineWidth = 1.6 * z;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 8 * z, 10 * z, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x - 8 * z, p.y); ctx.lineTo(p.x + 8 * z, p.y); ctx.stroke();
    }
  }

  // One painter-sorted pass: scenery, buildings, beacons, people, cart.
  drawActors(state) {
    const items = [];
    const cam = state.camera;
    const near = (x, y, r = 54) => dist(x, y, cam.x, cam.y) < r;
    for (const prop of state.props) if (near(prop.x, prop.y)) items.push({ sort: prop.x + prop.y, draw: () => this.drawProp(state, prop) });
    for (const house of state.houses) if (near(house.x, house.y)) items.push({ sort: house.x + house.y + 1, draw: () => this.drawHouse(state, house) });
    for (const lm of LANDMARKS) if (near(lm.x, lm.y, 70)) items.push({ sort: lm.x + lm.y + 1, draw: () => this.drawLandmark(state, lm) });
    BEACONS.forEach((b, i) => {
      if (near(b.x, b.y, 80)) items.push({ sort: b.x + b.y + 1.2, draw: () => this.drawBeacon(state, b, state.quests.beaconsLit[i]) });
    });
    for (const npc of state.npcs) if (near(npc.x, npc.y)) items.push({ sort: npc.x + npc.y, draw: () => this.drawPerson(state, npc.x, npc.y, npc.color, npc.walkPhase, npc.facing, npc.name) });
    if (!state.player.inCart && near(state.cart.x, state.cart.y)) {
      items.push({ sort: state.cart.x + state.cart.y, draw: () => this.drawCart(state, state.cart.x, state.cart.y, state.cart.angle, 0) });
    }
    for (const wisp of state.wisps) items.push({ sort: wisp.x + wisp.y, draw: () => this.drawWisp(state, wisp) });
    const p = state.player;
    if (p.inCart) items.push({ sort: p.x + p.y + 0.1, draw: () => this.drawCart(state, p.x, p.y, p.angle, p.speed, true) });
    else items.push({ sort: p.x + p.y + 0.1, draw: () => this.drawKeeper(state) });
    items.sort((a, b) => a.sort - b.sort);
    for (const item of items) item.draw();
  }

  shadow(state, x, y, rx) {
    const ctx = this.ctx;
    const p = this.project(state, x, y, 0);
    ctx.fillStyle = 'rgba(20,30,24,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, rx * state.camera.zoom, rx * 0.42 * state.camera.zoom, 0, 0, Math.PI * 2);
    ctx.fill();
    return p;
  }

  drawProp(state, prop) {
    const ctx = this.ctx;
    const z = state.camera.zoom * prop.s;
    const p = this.project(state, prop.x, prop.y, 0);
    const sway = Math.sin(this.time * 1.4 + prop.seed * 12) * 1.6 * z;
    if (prop.kind === 'pine') {
      this.shadow(state, prop.x, prop.y, 13);
      ctx.fillStyle = '#5d4230';
      ctx.fillRect(p.x - 2.4 * z, p.y - 14 * z, 4.8 * z, 15 * z);
      const greens = ['#2f5d3e', '#386b47', '#427a50'];
      for (let i = 0; i < 3; i++) {
        const wdt = (30 - i * 7) * z, top = p.y - (34 + i * 17) * z;
        ctx.fillStyle = greens[i];
        ctx.beginPath();
        ctx.moveTo(p.x + sway * (i + 1) * 0.4, top - 16 * z);
        ctx.lineTo(p.x + wdt / 2, top + 12 * z);
        ctx.lineTo(p.x - wdt / 2, top + 12 * z);
        ctx.closePath(); ctx.fill();
      }
    } else if (prop.kind === 'oak') {
      this.shadow(state, prop.x, prop.y, 15);
      ctx.fillStyle = '#6b4a33';
      ctx.fillRect(p.x - 3 * z, p.y - 20 * z, 6 * z, 21 * z);
      const blobs = [[0, -38, 21], [-15, -28, 15], [15, -29, 16], [0, -24, 17]];
      const greens = ['#4d8a4a', '#5c9a52', '#6cab5c', '#548f4e'];
      blobs.forEach(([dx, dy, r], i) => {
        ctx.fillStyle = greens[i];
        ctx.beginPath();
        ctx.arc(p.x + dx * z + sway, p.y + dy * z, r * z, 0, Math.PI * 2);
        ctx.fill();
      });
      if (prop.seed > 0.72) {
        ctx.fillStyle = '#e8879a';
        for (let i = 0; i < 7; i++) {
          ctx.beginPath();
          ctx.arc(p.x + (hash2(i, prop.seed * 99 | 0) - 0.5) * 38 * z, p.y - (24 + hash2(i, 3) * 22) * z, 2.6 * z, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (prop.kind === 'rock') {
      ctx.fillStyle = '#83808a';
      ctx.beginPath();
      ctx.moveTo(p.x - 13 * z, p.y);
      ctx.lineTo(p.x - 6 * z, p.y - 13 * z);
      ctx.lineTo(p.x + 5 * z, p.y - 16 * z);
      ctx.lineTo(p.x + 13 * z, p.y - 4 * z);
      ctx.lineTo(p.x + 10 * z, p.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#9b98a1';
      ctx.beginPath();
      ctx.moveTo(p.x - 6 * z, p.y - 13 * z);
      ctx.lineTo(p.x + 5 * z, p.y - 16 * z);
      ctx.lineTo(p.x + 3 * z, p.y - 6 * z);
      ctx.lineTo(p.x - 3 * z, p.y - 5 * z);
      ctx.closePath(); ctx.fill();
    } else if (prop.kind === 'haystack') {
      this.shadow(state, prop.x, prop.y, 13);
      ctx.fillStyle = '#dcb45e';
      ctx.beginPath();
      ctx.moveTo(p.x - 15 * z, p.y);
      ctx.quadraticCurveTo(p.x, p.y - 30 * z, p.x + 15 * z, p.y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(160,120,40,0.6)'; ctx.lineWidth = 1.4 * z;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(p.x + i * 6 * z, p.y - 2 * z);
        ctx.quadraticCurveTo(p.x + i * 3 * z, p.y - 16 * z, p.x, p.y - 27 * z);
        ctx.stroke();
      }
    } else if (prop.kind === 'flowers') {
      const cols = ['#e8879a', '#f2d06b', '#b79ae0', '#ffffff'];
      for (let i = 0; i < 9; i++) {
        const dx = (hash2(i, prop.seed * 77 | 0) - 0.5) * 30 * z;
        const dy = (hash2(i, 9) - 0.5) * 13 * z;
        ctx.strokeStyle = '#4d8a4a'; ctx.lineWidth = 1.3 * z;
        ctx.beginPath(); ctx.moveTo(p.x + dx, p.y + dy); ctx.lineTo(p.x + dx, p.y + dy - 6 * z); ctx.stroke();
        ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath(); ctx.arc(p.x + dx, p.y + dy - 8 * z, 2.8 * z, 0, Math.PI * 2); ctx.fill();
      }
    } else if (prop.kind === 'grass') {
      ctx.strokeStyle = '#548f4e'; ctx.lineWidth = 1.6 * z;
      for (let i = 0; i < 6; i++) {
        const dx = (i - 2.5) * 4 * z;
        ctx.beginPath();
        ctx.moveTo(p.x + dx, p.y);
        ctx.quadraticCurveTo(p.x + dx + sway, p.y - 8 * z, p.x + dx + sway * 2, p.y - 13 * z);
        ctx.stroke();
      }
    } else if (prop.kind === 'lamp') {
      ctx.fillStyle = '#4a3a2c';
      ctx.fillRect(p.x - 1.6 * z, p.y - 30 * z, 3.2 * z, 30 * z);
      const night = 1 - daylightAt(state.hour);
      const flicker = 0.85 + 0.15 * Math.sin(this.time * 7 + prop.seed * 20);
      const glow = ctx.createRadialGradient(p.x, p.y - 34 * z, 1, p.x, p.y - 34 * z, (16 + night * 30) * z);
      glow.addColorStop(0, `rgba(255,196,96,${(0.35 + night * 0.6) * flicker})`);
      glow.addColorStop(1, 'rgba(255,196,96,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(p.x - 50 * z, p.y - 84 * z, 100 * z, 100 * z);
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.ellipse(p.x, p.y - 34 * z, 5 * z, 6.5 * z, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a3a2c';
      ctx.fillRect(p.x - 6 * z, p.y - 43 * z, 12 * z, 3 * z);
    } else if (prop.kind === 'lily') {
      ctx.fillStyle = '#4d8a5f';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 9 * z, 4.5 * z, 0.4, 0, Math.PI * 2); ctx.fill();
      if (prop.seed > 0.6) {
        ctx.fillStyle = '#f2b8c6';
        ctx.beginPath(); ctx.arc(p.x + 3 * z, p.y - 2 * z, 3 * z, 0, Math.PI * 2); ctx.fill();
      }
    } else if (prop.kind === 'reed') {
      ctx.strokeStyle = '#5c8a52'; ctx.lineWidth = 1.8 * z;
      for (let i = 0; i < 5; i++) {
        const dx = (i - 2) * 3.4 * z;
        ctx.beginPath();
        ctx.moveTo(p.x + dx, p.y + 3 * z);
        ctx.quadraticCurveTo(p.x + dx + sway, p.y - 12 * z, p.x + dx + sway * 1.6, p.y - 20 * z);
        ctx.stroke();
      }
    }
  }

  // Isometric box: top diamond plus two shaded faces.
  isoBox(state, x, y, w, d, heightPx, topColor, leftColor, rightColor) {
    const ctx = this.ctx;
    const z = state.camera.zoom;
    const c = (dx, dy, lift) => this.project(state, x + dx, y + dy, lift / z);
    const n = c(0, -d / 2, heightPx), e = c(w / 2, 0, heightPx);
    const s = c(0, d / 2, heightPx), west = c(-w / 2, 0, heightPx);
    const s0 = c(0, d / 2, 0), e0 = c(w / 2, 0, 0), w0 = c(-w / 2, 0, 0);
    ctx.fillStyle = leftColor;
    ctx.beginPath();
    ctx.moveTo(west.x, west.y); ctx.lineTo(s.x, s.y); ctx.lineTo(s0.x, s0.y); ctx.lineTo(w0.x, w0.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = rightColor;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y); ctx.lineTo(e.x, e.y); ctx.lineTo(e0.x, e0.y); ctx.lineTo(s0.x, s0.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = topColor;
    ctx.beginPath();
    ctx.moveTo(n.x, n.y); ctx.lineTo(e.x, e.y); ctx.lineTo(s.x, s.y); ctx.lineTo(west.x, west.y);
    ctx.closePath(); ctx.fill();
    return { n, e, s, west };
  }

  shade(hex, f) {
    const rgb = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * f));
    return `rgb(${rgb.join(',')})`;
  }

  drawHouse(state, house) {
    const ctx = this.ctx;
    const z = state.camera.zoom;
    this.shadow(state, house.x, house.y, house.w * 12);
    const wallH = house.h * 21;
    this.isoBox(state, house.x, house.y, house.w, house.d, wallH,
      this.shade(house.wall, 1.02), this.shade(house.wall, 0.82), this.shade(house.wall, 0.94));
    // Roof: a raised pyramid cap in the village colour.
    const roofH = (house.stall ? 13 : 22) * z;
    const top = this.project(state, house.x, house.y, house.h * 21 / z);
    const corners = [
      this.project(state, house.x, house.y - house.d / 2 - 0.22, house.h * 21 / z),
      this.project(state, house.x + house.w / 2 + 0.22, house.y, house.h * 21 / z),
      this.project(state, house.x, house.y + house.d / 2 + 0.22, house.h * 21 / z),
      this.project(state, house.x - house.w / 2 - 0.22, house.y, house.h * 21 / z),
    ];
    const apex = { x: top.x, y: top.y - roofH };
    const roofShades = [0.78, 0.92, 1.05, 0.86];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = this.shade(house.roof, roofShades[i]);
      ctx.beginPath();
      ctx.moveTo(corners[i].x, corners[i].y);
      ctx.lineTo(corners[(i + 1) % 4].x, corners[(i + 1) % 4].y);
      ctx.lineTo(apex.x, apex.y);
      ctx.closePath(); ctx.fill();
    }
    // Door and glowing windows on the two visible faces.
    const night = 1 - daylightAt(state.hour);
    const door = this.project(state, house.x + house.w * 0.18, house.y + house.d / 2, 0);
    ctx.fillStyle = '#5d4230';
    ctx.fillRect(door.x - 4 * z, door.y - 17 * z, 8 * z, 17 * z);
    const win = (dx, dy, lift) => {
      const p = this.project(state, house.x + dx, house.y + dy, lift / z);
      ctx.fillStyle = night > 0.35 ? '#ffd98a' : '#9fc4d8';
      ctx.fillRect(p.x - 3.4 * z, p.y - 3.4 * z, 6.8 * z, 6.8 * z);
      ctx.strokeStyle = 'rgba(70,50,34,0.8)'; ctx.lineWidth = 1.2 * z;
      ctx.strokeRect(p.x - 3.4 * z, p.y - 3.4 * z, 6.8 * z, 6.8 * z);
    };
    if (!house.stall) {
      win(-house.w * 0.2, house.d * 0.2, wallH * 0.62);
      win(house.w * 0.2, house.d * 0.2, wallH * 0.62);
      if (house.seed > 0.5) win(house.w * 0.34, house.d * 0.06, wallH * 0.4);
    } else {
      // Market goods: bright crates under the awning.
      const cols = ['#e8879a', '#f2d06b', '#7db35f', '#b79ae0'];
      for (let i = 0; i < 4; i++) {
        const p = this.project(state, house.x - 0.6 + i * 0.4, house.y + house.d / 2 + 0.15, 4 / z);
        ctx.fillStyle = cols[i];
        ctx.beginPath(); ctx.arc(p.x, p.y, 3.6 * z, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  drawBeacon(state, beacon, lit) {
    const ctx = this.ctx;
    const z = state.camera.zoom;
    this.shadow(state, beacon.x, beacon.y, 26);
    // Tapered stone tower in stacked tiers.
    this.isoBox(state, beacon.x, beacon.y, 3.1, 3.1, 34, '#a8a29a', '#7e7a72', '#948f86');
    this.isoBox(state, beacon.x, beacon.y, 2.5, 2.5, 78, '#b3aea4', '#8a867e', '#a09b92');
    this.isoBox(state, beacon.x, beacon.y, 1.9, 1.9, 118, '#bcb7ac', '#948f86', '#aaa59b');
    const top = this.project(state, beacon.x, beacon.y, 118 / z);
    // Brazier bowl.
    ctx.fillStyle = '#4a3a2c';
    ctx.beginPath();
    ctx.moveTo(top.x - 17 * z, top.y - 4 * z);
    ctx.lineTo(top.x + 17 * z, top.y - 4 * z);
    ctx.lineTo(top.x + 9 * z, top.y + 7 * z);
    ctx.lineTo(top.x - 9 * z, top.y + 7 * z);
    ctx.closePath(); ctx.fill();
    if (lit) {
      const night = 1 - daylightAt(state.hour);
      const flicker = 1 + Math.sin(this.time * 9 + beacon.id) * 0.12;
      // Flame.
      const flame = ctx.createRadialGradient(top.x, top.y - 16 * z, 2, top.x, top.y - 16 * z, 34 * z * flicker);
      flame.addColorStop(0, 'rgba(255,240,190,0.98)');
      flame.addColorStop(0.4, 'rgba(255,170,70,0.85)');
      flame.addColorStop(1, 'rgba(255,120,50,0)');
      ctx.fillStyle = flame;
      ctx.beginPath(); ctx.arc(top.x, top.y - 16 * z, 34 * z * flicker, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff0be';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y - 38 * z * flicker);
      ctx.quadraticCurveTo(top.x + 9 * z, top.y - 14 * z, top.x, top.y - 5 * z);
      ctx.quadraticCurveTo(top.x - 9 * z, top.y - 14 * z, top.x, top.y - 38 * z * flicker);
      ctx.fill();
      // Rotating light beam, strongest after dark.
      const angle = this.time * 0.55 + beacon.id * 1.7;
      const beamLen = 260 * z;
      ctx.save();
      ctx.globalAlpha = 0.1 + night * 0.3;
      const beam = ctx.createLinearGradient(top.x, top.y - 16 * z, top.x + Math.cos(angle) * beamLen, top.y - 16 * z + Math.sin(angle) * beamLen * 0.4);
      beam.addColorStop(0, 'rgba(255,220,140,0.9)');
      beam.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y - 16 * z);
      ctx.lineTo(top.x + Math.cos(angle - 0.09) * beamLen, top.y - 16 * z + Math.sin(angle - 0.09) * beamLen * 0.4);
      ctx.lineTo(top.x + Math.cos(angle + 0.09) * beamLen, top.y - 16 * z + Math.sin(angle + 0.09) * beamLen * 0.4);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = '#3a3f4a';
      ctx.beginPath(); ctx.ellipse(top.x, top.y - 6 * z, 11 * z, 4.5 * z, 0, 0, Math.PI * 2); ctx.fill();
      // A faint wisp of cold smoke marks an unlit beacon from afar.
      ctx.fillStyle = 'rgba(200,205,220,0.35)';
      for (let i = 0; i < 3; i++) {
        const rise = (this.time * 9 + i * 14 + beacon.id * 7) % 42;
        ctx.beginPath();
        ctx.arc(top.x + Math.sin(rise * 0.2) * 5 * z, top.y - (12 + rise) * z, (4 + rise * 0.16) * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Name plate when close enough to read.
    if (dist(beacon.x, beacon.y, state.player.x, state.player.y) < 26) {
      ctx.font = `600 ${13 * z}px Georgia, serif`;
      ctx.textAlign = 'center';
      const label = `${beacon.name}${lit ? ' · lit' : ''}`;
      const wdt = ctx.measureText(label).width + 16 * z;
      ctx.fillStyle = 'rgba(24,28,40,0.72)';
      ctx.beginPath(); ctx.roundRect(top.x - wdt / 2, top.y - 78 * z, wdt, 22 * z, 8 * z); ctx.fill();
      ctx.fillStyle = lit ? '#ffd98a' : '#cfd6e4';
      ctx.fillText(label, top.x, top.y - 63 * z);
    }
  }

  drawLandmark(state, lm) {
    const ctx = this.ctx;
    const z = state.camera.zoom;
    if (lm.kind === 'windmill') {
      this.shadow(state, lm.x, lm.y, 24);
      this.isoBox(state, lm.x, lm.y, 3.4, 3.4, 96, '#cbb59a', '#a8906f', '#bfa680');
      const hub = this.project(state, lm.x, lm.y, 104 / z);
      ctx.fillStyle = '#7a4a2f';
      ctx.beginPath(); ctx.arc(hub.x, hub.y - 8 * z, 6 * z, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 4; i++) {
        const a = this.time * 0.5 + i * Math.PI / 2;
        const ex = hub.x + Math.cos(a) * 52 * z;
        const ey = hub.y - 8 * z + Math.sin(a) * 52 * z;
        ctx.strokeStyle = '#8a6a48'; ctx.lineWidth = 3.4 * z;
        ctx.beginPath(); ctx.moveTo(hub.x, hub.y - 8 * z); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.fillStyle = 'rgba(244,231,200,0.92)';
        const px = Math.cos(a + Math.PI / 2) * 13 * z, py = Math.sin(a + Math.PI / 2) * 13 * z;
        ctx.beginPath();
        ctx.moveTo(hub.x + Math.cos(a) * 16 * z, hub.y - 8 * z + Math.sin(a) * 16 * z);
        ctx.lineTo(ex, ey);
        ctx.lineTo(ex + px, ey + py);
        ctx.lineTo(hub.x + Math.cos(a) * 16 * z + px, hub.y - 8 * z + Math.sin(a) * 16 * z + py);
        ctx.closePath(); ctx.fill();
      }
    } else if (lm.kind === 'circle') {
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * Math.PI * 2;
        const x = lm.x + Math.cos(a) * 5.4, y = lm.y + Math.sin(a) * 5.4;
        this.isoBox(state, x, y, 1.1, 0.7, 34 + hash2(i, 4) * 22, '#a8a29a', '#7e7a72', '#948f86');
      }
      const c = this.project(state, lm.x, lm.y, 3);
      ctx.strokeStyle = 'rgba(150,220,255,0.55)'; ctx.lineWidth = 2.4 * z;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, 62 * z, 31 * z, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (lm.kind === 'castle') {
      this.shadow(state, lm.x, lm.y, 60);
      this.isoBox(state, lm.x, lm.y, 8.5, 8.5, 58, '#a8a29a', '#7e7a72', '#948f86');
      for (const [dx, dy] of [[-4, -4], [4, -4], [4, 4], [-4, 4]]) {
        this.isoBox(state, lm.x + dx, lm.y + dy, 2.4, 2.4, 104, '#b3aea4', '#8a867e', '#a09b92');
        const t = this.project(state, lm.x + dx, lm.y + dy, 104 / z);
        ctx.fillStyle = '#5b4a8a';
        ctx.beginPath();
        ctx.moveTo(t.x - 26 * z, t.y);
        ctx.lineTo(t.x + 26 * z, t.y);
        ctx.lineTo(t.x, t.y - 40 * z);
        ctx.closePath(); ctx.fill();
      }
      const keep = this.project(state, lm.x, lm.y, 58 / z);
      ctx.fillStyle = '#6b5a9e';
      ctx.beginPath();
      ctx.moveTo(keep.x - 62 * z, keep.y);
      ctx.lineTo(keep.x + 62 * z, keep.y);
      ctx.lineTo(keep.x, keep.y - 52 * z);
      ctx.closePath(); ctx.fill();
      // Banner that ripples over the keep.
      const bx = keep.x, by = keep.y - 52 * z;
      ctx.strokeStyle = '#4a3a2c'; ctx.lineWidth = 2.6 * z;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - 34 * z); ctx.stroke();
      ctx.fillStyle = '#f2b544';
      ctx.beginPath();
      ctx.moveTo(bx, by - 34 * z);
      ctx.quadraticCurveTo(bx + 20 * z, by - 30 * z + Math.sin(this.time * 5) * 3 * z, bx + 34 * z, by - 26 * z);
      ctx.quadraticCurveTo(bx + 18 * z, by - 22 * z, bx, by - 18 * z);
      ctx.closePath(); ctx.fill();
    } else if (lm.kind === 'dock') {
      for (let i = 0; i < 6; i++) {
        this.isoBox(state, lm.x + i * 1.15, lm.y + i * 0.75, 1.3, 2.6, 7, '#a87f52', '#85633e', '#96714a');
      }
      const boat = this.project(state, lm.x + 7.6, lm.y + 5.4, 2 + Math.sin(this.time * 1.6) * 1.6);
      ctx.fillStyle = '#7a4a2f';
      ctx.beginPath();
      ctx.moveTo(boat.x - 44 * z, boat.y - 8 * z);
      ctx.lineTo(boat.x + 44 * z, boat.y - 8 * z);
      ctx.lineTo(boat.x + 28 * z, boat.y + 10 * z);
      ctx.lineTo(boat.x - 28 * z, boat.y + 10 * z);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5d4230'; ctx.lineWidth = 3 * z;
      ctx.beginPath(); ctx.moveTo(boat.x, boat.y - 8 * z); ctx.lineTo(boat.x, boat.y - 58 * z); ctx.stroke();
      ctx.fillStyle = 'rgba(244,231,200,0.95)';
      ctx.beginPath();
      ctx.moveTo(boat.x, boat.y - 58 * z);
      ctx.quadraticCurveTo(boat.x + 30 * z, boat.y - 36 * z, boat.x + 2 * z, boat.y - 14 * z);
      ctx.closePath(); ctx.fill();
    } else if (lm.kind === 'caldera') {
      const p = this.project(state, lm.x, lm.y, 30);
      const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 120 * z);
      glow.addColorStop(0, 'rgba(255,122,60,0.55)');
      glow.addColorStop(1, 'rgba(255,122,60,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(p.x - 130 * z, p.y - 130 * z, 260 * z, 260 * z);
      ctx.fillStyle = '#ff8a4d';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 54 * z, 26 * z, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffc46b';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 34 * z, 16 * z, 0, 0, Math.PI * 2); ctx.fill();
    } else if (lm.kind === 'falls') {
      const top = this.project(state, lm.x, lm.y, 66 / z);
      const grad = ctx.createLinearGradient(top.x, top.y, top.x, top.y + 96 * z);
      grad.addColorStop(0, 'rgba(190,230,250,0.95)');
      grad.addColorStop(1, 'rgba(110,175,215,0.75)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(top.x - 17 * z, top.y);
      ctx.lineTo(top.x + 17 * z, top.y);
      ctx.lineTo(top.x + 24 * z, top.y + 96 * z);
      ctx.lineTo(top.x - 24 * z, top.y + 96 * z);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2 * z;
      for (let i = 0; i < 5; i++) {
        const fx = top.x + (i - 2) * 7 * z;
        const off = (this.time * 60 + i * 23) % 92;
        ctx.beginPath(); ctx.moveTo(fx, top.y + off * z); ctx.lineTo(fx, top.y + (off + 18) * z); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(230,245,255,0.7)';
      ctx.beginPath(); ctx.ellipse(top.x, top.y + 100 * z, 36 * z, 11 * z, 0, 0, Math.PI * 2); ctx.fill();
    } else if (lm.kind === 'arch') {
      this.isoBox(state, lm.x - 2.6, lm.y + 2.6, 1.5, 1.5, 74, '#b3aea4', '#8a867e', '#a09b92');
      this.isoBox(state, lm.x + 2.6, lm.y - 2.6, 1.5, 1.5, 74, '#b3aea4', '#8a867e', '#a09b92');
      const a = this.project(state, lm.x - 2.6, lm.y + 2.6, 74 / z);
      const b = this.project(state, lm.x + 2.6, lm.y - 2.6, 74 / z);
      ctx.strokeStyle = '#948f86'; ctx.lineWidth = 13 * z; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + b.x) / 2, Math.min(a.y, b.y) - 52 * z, b.x, b.y);
      ctx.stroke();
      const key = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 44 * z };
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(key.x, key.y, 6 * z, 0, Math.PI * 2); ctx.fill();
    } else if (lm.kind === 'market') {
      // String lanterns over the night market.
      const c = this.project(state, lm.x, lm.y, 44 / z);
      const cols = ['#ffb84d', '#e8879a', '#7fd4c9', '#f2d06b', '#b79ae0'];
      for (let ring = 0; ring < 2; ring++) {
        const rx = (86 - ring * 30) * z, ry = (40 - ring * 13) * z;
        for (let i = 0; i < 14; i++) {
          const a = i / 14 * Math.PI * 2 + ring * 0.2;
          const x = c.x + Math.cos(a) * rx;
          const y = c.y + Math.sin(a) * ry + Math.sin(this.time * 2 + i) * 2 * z;
          ctx.fillStyle = cols[i % cols.length];
          ctx.beginPath(); ctx.ellipse(x, y, 5.5 * z, 7 * z, 0, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  drawPerson(state, x, y, color, walkPhase, facing, name = null) {
    const ctx = this.ctx;
    const z = state.camera.zoom;
    this.shadow(state, x, y, 10);
    const p = this.project(state, x, y, 0);
    const bob = Math.abs(Math.sin(walkPhase)) * 3 * z;
    const flip = facing < 0 ? -1 : 1;
    ctx.save();
    ctx.translate(p.x, p.y - bob);
    ctx.scale(flip, 1);
    // Legs swing with the walk cycle.
    ctx.strokeStyle = '#3a3f4a'; ctx.lineWidth = 4.6 * z; ctx.lineCap = 'round';
    const swing = Math.sin(walkPhase) * 7 * z;
    ctx.beginPath(); ctx.moveTo(0, -15 * z); ctx.lineTo(swing, -1 * z); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -15 * z); ctx.lineTo(-swing, -1 * z); ctx.stroke();
    // Cloak body.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-8 * z, -13 * z);
    ctx.quadraticCurveTo(-9 * z, -34 * z, 0, -37 * z);
    ctx.quadraticCurveTo(9 * z, -34 * z, 8 * z, -13 * z);
    ctx.quadraticCurveTo(0, -9 * z, -8 * z, -13 * z);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(0, -37 * z);
    ctx.quadraticCurveTo(9 * z, -34 * z, 8 * z, -13 * z);
    ctx.quadraticCurveTo(3 * z, -11 * z, 0, -13 * z);
    ctx.closePath(); ctx.fill();
    // Head and hood.
    ctx.fillStyle = '#eec39a';
    ctx.beginPath(); ctx.arc(1.5 * z, -41 * z, 6.4 * z, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = this.shade(color.startsWith('#') ? color : '#5b4a8a', 0.8);
    ctx.beginPath();
    ctx.arc(0, -42 * z, 7.6 * z, Math.PI * 0.95, Math.PI * 2.05);
    ctx.quadraticCurveTo(8 * z, -36 * z, 4 * z, -35 * z);
    ctx.lineTo(-5 * z, -35 * z);
    ctx.quadraticCurveTo(-8 * z, -37 * z, -7.6 * z, -42 * z);
    ctx.fill();
    ctx.restore();
    if (name && dist(x, y, state.player.x, state.player.y) < 15) {
      ctx.font = `600 ${12 * z}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(24,28,40,0.66)';
      const wdt = ctx.measureText(name).width + 14 * z;
      ctx.beginPath(); ctx.roundRect(p.x - wdt / 2, p.y - 70 * z, wdt, 19 * z, 7 * z); ctx.fill();
      ctx.fillStyle = '#f4e7c8';
      ctx.fillText(name, p.x, p.y - 56.5 * z);
    }
  }

  drawKeeper(state) {
    const p = state.player;
    this.drawPerson(state, p.x, p.y, '#2e6f8f', p.walkPhase, p.facing);
    // The keeper's hand lantern, swinging as they walk.
    const ctx = this.ctx;
    const z = state.camera.zoom;
    const base = this.project(state, p.x, p.y, 0);
    const lx = base.x + p.facing * 15 * z;
    const ly = base.y - 24 * z + Math.sin(p.walkPhase * 0.9) * 2.4 * z;
    const night = 1 - daylightAt(state.hour);
    const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, (30 + night * 56) * z);
    glow.addColorStop(0, `rgba(255,205,110,${0.5 + night * 0.45})`);
    glow.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lx - 90 * z, ly - 90 * z, 180 * z, 180 * z);
    ctx.strokeStyle = '#4a3a2c'; ctx.lineWidth = 2 * z;
    ctx.beginPath(); ctx.moveTo(base.x + p.facing * 7 * z, base.y - 32 * z); ctx.lineTo(lx, ly - 8 * z); ctx.stroke();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.ellipse(lx, ly, 5.5 * z, 7.5 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a4a2f'; ctx.lineWidth = 1.6 * z;
    ctx.beginPath(); ctx.ellipse(lx, ly, 5.5 * z, 7.5 * z, 0, 0, Math.PI * 2); ctx.stroke();
    // Channel ring while lighting a beacon.
    if (state.channel) {
      const c = this.project(state, p.x, p.y, 0);
      ctx.strokeStyle = 'rgba(255,214,110,0.9)'; ctx.lineWidth = 4 * z;
      ctx.beginPath();
      ctx.arc(c.x, c.y - 26 * z, 26 * z, -Math.PI / 2, -Math.PI / 2 + state.channel.progress * Math.PI * 2);
      ctx.stroke();
    }
  }

  drawCart(state, x, y, angle, speed, driven = false) {
    const ctx = this.ctx;
    const z = state.camera.zoom;
    this.shadow(state, x, y, 26);
    const p = this.project(state, x, y, 0);
    // Screen direction of travel from the world heading.
    const dirX = Math.cos(angle) - Math.sin(angle);
    const dirY = (Math.cos(angle) + Math.sin(angle)) * 0.5;
    const flip = dirX < 0 ? -1 : 1;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(flip, 1);
    const tilt = clamp(dirY * 0.06, -0.08, 0.08) * flip;
    ctx.rotate(tilt);
    // Wheels with spokes, turning with speed.
    const wheel = (wx, r) => {
      ctx.strokeStyle = '#5d4230'; ctx.lineWidth = 4 * z;
      ctx.beginPath(); ctx.arc(wx, -r, r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2.2 * z;
      for (let i = 0; i < 4; i++) {
        const a = this.time * speed * 1.4 + i * Math.PI / 4;
        ctx.beginPath();
        ctx.moveTo(wx - Math.cos(a) * r, -r - Math.sin(a) * r);
        ctx.lineTo(wx + Math.cos(a) * r, -r + Math.sin(a) * r);
        ctx.stroke();
      }
      ctx.fillStyle = '#8a6a48';
      ctx.beginPath(); ctx.arc(wx, -r, 3.4 * z, 0, Math.PI * 2); ctx.fill();
    };
    wheel(-24 * z, 13 * z);
    wheel(24 * z, 15 * z);
    // Wooden bed and side rails.
    ctx.fillStyle = '#8a6a48';
    ctx.beginPath(); ctx.roundRect(-34 * z, -34 * z, 68 * z, 15 * z, 4 * z); ctx.fill();
    ctx.fillStyle = '#a87f52';
    ctx.fillRect(-34 * z, -40 * z, 68 * z, 7 * z);
    ctx.strokeStyle = 'rgba(70,50,34,0.7)'; ctx.lineWidth = 1.6 * z;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo((-28 + i * 11) * z, -39 * z);
      ctx.lineTo((-28 + i * 11) * z, -21 * z);
      ctx.stroke();
    }
    // Canopy over the bench.
    ctx.fillStyle = '#2e8f86';
    ctx.beginPath();
    ctx.moveTo(-30 * z, -42 * z);
    ctx.quadraticCurveTo(0, -78 * z, 32 * z, -42 * z);
    ctx.quadraticCurveTo(0, -56 * z, -30 * z, -42 * z);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(-30 * z, -42 * z);
    ctx.quadraticCurveTo(-8 * z, -72 * z, 8 * z, -66 * z);
    ctx.quadraticCurveTo(-10 * z, -54 * z, -30 * z, -42 * z);
    ctx.fill();
    ctx.strokeStyle = '#5d4230'; ctx.lineWidth = 3 * z;
    ctx.beginPath(); ctx.moveTo(-28 * z, -42 * z); ctx.lineTo(-28 * z, -30 * z); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(30 * z, -42 * z); ctx.lineTo(30 * z, -30 * z); ctx.stroke();
    // Cargo: crates and a spare lantern.
    ctx.fillStyle = '#b5542f';
    ctx.fillRect(-26 * z, -52 * z, 15 * z, 13 * z);
    ctx.fillStyle = '#d9b45e';
    ctx.fillRect(-12 * z, -49 * z, 12 * z, 10 * z);
    if (driven) {
      // The keeper at the reins.
      ctx.fillStyle = '#2e6f8f';
      ctx.beginPath();
      ctx.moveTo(8 * z, -40 * z);
      ctx.quadraticCurveTo(9 * z, -60 * z, 16 * z, -62 * z);
      ctx.quadraticCurveTo(23 * z, -60 * z, 23 * z, -40 * z);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#eec39a';
      ctx.beginPath(); ctx.arc(17 * z, -66 * z, 6 * z, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#245a73';
      ctx.beginPath(); ctx.arc(16 * z, -67 * z, 7 * z, Math.PI, Math.PI * 2); ctx.fill();
    }
    // Mast lantern: the cart's headlamp after dark.
    const night = 1 - daylightAt(state.hour);
    const lx = 38 * z, ly = -56 * z;
    ctx.strokeStyle = '#5d4230'; ctx.lineWidth = 2.6 * z;
    ctx.beginPath(); ctx.moveTo(32 * z, -40 * z); ctx.lineTo(lx, ly + 6 * z); ctx.stroke();
    const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, (26 + night * 70) * z);
    glow.addColorStop(0, `rgba(255,205,110,${0.45 + night * 0.5})`);
    glow.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lx - 100 * z, ly - 100 * z, 200 * z, 200 * z);
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.ellipse(lx, ly, 6 * z, 8 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a4a2f'; ctx.lineWidth = 1.6 * z;
    ctx.beginPath(); ctx.ellipse(lx, ly, 6 * z, 8 * z, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  drawWisp(state, wisp) {
    const ctx = this.ctx;
    const z = state.camera.zoom;
    const p = this.project(state, wisp.x, wisp.y, 16 + Math.sin(this.time * 3 + wisp.seed * 8) * 4);
    const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 30 * z);
    glow.addColorStop(0, 'rgba(170,160,255,0.85)');
    glow.addColorStop(1, 'rgba(120,100,230,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - 32 * z, p.y - 32 * z, 64 * z, 64 * z);
    ctx.fillStyle = '#cfc6ff';
    ctx.beginPath(); ctx.arc(p.x, p.y, 7 * z, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a2450';
    ctx.beginPath(); ctx.arc(p.x - 2.6 * z, p.y - 1 * z, 1.6 * z, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x + 2.6 * z, p.y - 1 * z, 1.6 * z, 0, Math.PI * 2); ctx.fill();
    // Trailing tail.
    ctx.strokeStyle = 'rgba(170,160,255,0.6)'; ctx.lineWidth = 3 * z; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + 6 * z);
    ctx.quadraticCurveTo(p.x + Math.sin(this.time * 6 + wisp.seed) * 8 * z, p.y + 16 * z, p.x, p.y + 26 * z);
    ctx.stroke();
  }

  drawParticles(state) {
    const ctx = this.ctx;
    for (const pt of state.particles) {
      const p = this.project(state, pt.x, pt.y, pt.lift);
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, pt.size * state.camera.zoom, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawNight(state, w, h) {
    const day = daylightAt(state.hour);
    const darkness = clamp((0.55 - day) / 0.55, 0, 1) * 0.52;
    if (darkness <= 0.01) return;
    const ctx = this.ctx;
    ctx.fillStyle = `rgba(16,22,48,${darkness})`;
    ctx.fillRect(0, 0, w, h);
    // Warm pools of light punched back through the dark.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pool = (x, y, r, alpha) => {
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, `rgba(255,190,100,${alpha})`);
      g.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    const p = this.project(state, state.player.x, state.player.y, 14);
    pool(p.x, p.y, 190 * state.camera.zoom, 0.17 * darkness * 2);
    BEACONS.forEach((b, i) => {
      if (!state.quests.beaconsLit[i]) return;
      if (dist(b.x, b.y, state.camera.x, state.camera.y) > 70) return;
      const bp = this.project(state, b.x, b.y, 60);
      pool(bp.x, bp.y, 240 * state.camera.zoom, 0.16 * darkness * 2);
    });
    ctx.restore();
  }

  drawVignette(w, h) {
    const ctx = this.ctx;
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
    g.addColorStop(0, 'rgba(10,14,24,0)');
    g.addColorStop(1, 'rgba(10,14,24,0.34)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}
