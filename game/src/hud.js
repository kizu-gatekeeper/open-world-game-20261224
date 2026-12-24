// Heads-up display: compass, quest tracker, minimap, bars, dialogue,
// toasts, the full vale map, and the title / pause / festival screens.
// The minimap terrain is pre-rendered once from the same heightfield the
// world uses, so the map always matches the ground.

import { WORLD, PALETTE, BEACONS, VILLAGES, ROADS, LANDMARKS, CONTROLS } from './config.js';
import { tileColor, dist, clamp } from './world.js';
import { currentQuest, questTarget, litCount, parcelTarget, scoreOf, rankOf } from './quests.js';
import { daylightAt } from './render.js';

export function buildMinimapCanvas() {
  const size = 240;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  for (let y = 0; y < WORLD.size; y++) {
    for (let x = 0; x < WORLD.size; x++) {
      ctx.fillStyle = tileColor(x, y);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.strokeStyle = 'rgba(244,231,200,0.85)';
  ctx.lineWidth = 1.6;
  for (const road of ROADS) {
    ctx.beginPath();
    road.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
  }
  return canvas;
}

function panel(ctx, x, y, w, h, alpha = 0.78) {
  ctx.fillStyle = `rgba(22,27,40,${alpha})`;
  ctx.strokeStyle = 'rgba(242,181,68,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = PALETTE.parchment, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, state, minimap, time) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  drawCompass(ctx, state, w);
  drawQuestTracker(ctx, state, time);
  drawMinimap(ctx, state, minimap, w, h, time);
  drawBars(ctx, state, h);
  drawCounters(ctx, state, w, h);
  if (state.prompt) drawPrompt(ctx, state, w, h);
  if (state.dialogue) drawDialogue(ctx, state, w, h);
  if (state.toast && state.toast.until > time) drawToast(ctx, state, w, time);
  if (state.banner && state.banner.until > time) drawBanner(ctx, state, w, h, time);
  if (state.channel) drawChannelBar(ctx, state, w, h);
}

function drawCompass(ctx, state, w) {
  const cx = w / 2, cy = 34, half = 230;
  panel(ctx, cx - half, 12, half * 2, 44, 0.62);
  // Heading: screen-up is world north-west, so rotate the rose to match.
  const heading = Math.atan2(state.player.facingY, state.player.facingX);
  const points = [
    ['N', -Math.PI / 2], ['NE', -Math.PI / 4], ['E', 0], ['SE', Math.PI / 4],
    ['S', Math.PI / 2], ['SW', 3 * Math.PI / 4], ['W', Math.PI], ['NW', -3 * Math.PI / 4],
  ];
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - half + 6, 16, half * 2 - 12, 36, 9);
  ctx.clip();
  for (const [label, angle] of points) {
    let rel = angle - heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const x = cx + (rel / (Math.PI / 2)) * half * 0.92;
    if (x < cx - half + 14 || x > cx + half - 14) continue;
    text(ctx, label, x, 42, label.length === 1 ? 19 : 13,
      label === 'N' ? PALETTE.gold : 'rgba(244,231,200,0.85)', 'center', 700);
    ctx.fillStyle = 'rgba(244,231,200,0.5)';
    ctx.fillRect(x - 1, 47, 2, 6);
  }
  // Quest marker rides the compass so the route is always findable.
  const target = state.routeMarker || questTarget(state.quests);
  const toTarget = Math.atan2(target.y - state.player.y, target.x - state.player.x);
  let rel = toTarget - heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const mx = cx + clamp(rel / (Math.PI / 2), -1, 1) * half * 0.92;
  ctx.fillStyle = '#ffd66e';
  ctx.beginPath();
  ctx.moveTo(mx, 20); ctx.lineTo(mx + 7, 30); ctx.lineTo(mx, 40); ctx.lineTo(mx - 7, 30);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  const hour = Math.floor(state.hour);
  const minute = Math.floor((state.hour - hour) * 60);
  const clock = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  text(ctx, daylightAt(state.hour) > 0.25 ? `☀ ${clock}` : `☾ ${clock}`, cx + half + 66, 42, 17, PALETTE.parchment, 'center');
}

function drawQuestTracker(ctx, state, time) {
  const quest = currentQuest(state.quests);
  const target = questTarget(state.quests);
  const d = Math.round(dist(state.player.x, state.player.y, target.x, target.y) * 12);
  panel(ctx, 18, 18, 348, state.quests.parcel ? 148 : 108);
  text(ctx, '✦ ' + quest.title, 36, 50, 21, PALETTE.gold, 'left', 700);
  text(ctx, quest.text, 36, 76, 16.5);
  text(ctx, `◆ ${target.label} · ${d} m`, 36, 102, 15, '#ffd66e');
  if (state.quests.parcel) {
    const parcel = state.quests.parcel;
    const pt = parcelTarget(state.quests);
    const verb = parcel.stage === 'pickup' ? 'Collect' : 'Deliver';
    text(ctx, `▣ ${verb} ${parcel.def.item}`, 36, 128, 15.5, '#a8e0d8');
    const urgent = parcel.timer < 30 && Math.sin(time * 6) > 0;
    text(ctx, `   ${pt.label} · ${Math.ceil(parcel.timer)}s · ${parcel.def.pay} coin`,
      36, 150, 14.5, urgent ? '#ff9a7a' : 'rgba(244,231,200,0.85)');
  }
}

function drawMinimap(ctx, state, minimap, w, h, time) {
  const r = 92;
  const cx = w - r - 22, cy = r + 22;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const scale = 0.52; // world tiles per minimap pixel, zoomed to the area
  const view = r * 2 * scale;
  ctx.fillStyle = '#2c4638';
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(minimap,
    state.player.x - view / 2, state.player.y - view / 2, view, view,
    cx - r, cy - r, r * 2, r * 2);
  const toMap = (x, y) => ({
    x: cx + (x - state.player.x) / scale,
    y: cy + (y - state.player.y) / scale,
  });
  for (const v of VILLAGES) {
    const p = toMap(v.x, v.y);
    if (dist(p.x, p.y, cx, cy) > r - 6) continue;
    ctx.fillStyle = '#f4e7c8';
    ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
  }
  BEACONS.forEach((b, i) => {
    const p = toMap(b.x, b.y);
    if (dist(p.x, p.y, cx, cy) > r - 6) return;
    ctx.fillStyle = state.quests.beaconsLit[i] ? '#ffb84d' : 'rgba(30,36,52,0.9)';
    ctx.strokeStyle = '#ffd66e'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  });
  const target = state.routeMarker || questTarget(state.quests);
  const tp = toMap(target.x, target.y);
  const clamped = dist(tp.x, tp.y, cx, cy) > r - 12;
  const angle = Math.atan2(tp.y - cy, tp.x - cx);
  const mx = clamped ? cx + Math.cos(angle) * (r - 14) : tp.x;
  const my = clamped ? cy + Math.sin(angle) * (r - 14) : tp.y;
  ctx.fillStyle = '#ffd66e';
  const pulse = 1 + Math.sin(time * 4) * 0.18;
  ctx.beginPath();
  ctx.moveTo(mx, my - 8 * pulse); ctx.lineTo(mx + 6 * pulse, my);
  ctx.lineTo(mx, my + 8 * pulse); ctx.lineTo(mx - 6 * pulse, my);
  ctx.closePath(); ctx.fill();
  // Keeper arrow, pointing the way they face.
  const heading = Math.atan2(state.player.facingY, state.player.facingX);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(heading + Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1d2433'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(242,181,68,0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  text(ctx, 'M · vale map', cx, cy + r + 24, 14, 'rgba(244,231,200,0.9)', 'center');
}

function drawBars(ctx, state, h) {
  const x = 22, y = h - 96;
  panel(ctx, x - 6, y - 16, 268, 92, 0.66);
  const bar = (label, value, color, yy) => {
    text(ctx, label, x + 6, yy + 5, 14.5);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.roundRect(x + 74, yy - 8, 168, 14, 7); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x + 74, yy - 8, 168 * clamp(value, 0, 1), 14, 7);
    ctx.fill();
  };
  bar('Lamp oil', state.player.oil / 100, state.player.oil < 25 ? '#ff7a3c' : '#f2b544', y + 6);
  bar('Stamina', state.player.stamina / 100, '#7db35f', y + 34);
  const mode = state.player.inCart ? 'Lantern cart · F to step down' : 'On foot · F for the cart';
  text(ctx, mode, x + 6, y + 64, 14.5, 'rgba(244,231,200,0.9)');
}

function drawCounters(ctx, state, w, h) {
  const q = state.quests;
  panel(ctx, w - 318, h - 74, 296, 56, 0.66);
  text(ctx, `♜ ${litCount(q)}/9 beacons`, w - 296, h - 38, 17, '#ffd66e', 'left', 700);
  text(ctx, `◆ ${q.shards}/24`, w - 150, h - 38, 17, '#bfe9ff', 'left', 700);
  text(ctx, `● ${q.coins}`, w - 78, h - 38, 17, PALETTE.gold, 'left', 700);
}

function drawPrompt(ctx, state, w, h) {
  const label = state.prompt;
  ctx.font = "600 19px Georgia, serif";
  const wdt = ctx.measureText(label).width + 44;
  panel(ctx, w / 2 - wdt / 2, h - 118, wdt, 44, 0.85);
  text(ctx, label, w / 2, h - 89, 19, PALETTE.parchment, 'center');
}

function drawDialogue(ctx, state, w, h) {
  const d = state.dialogue;
  panel(ctx, w / 2 - 380, h - 218, 760, 118, 0.9);
  ctx.fillStyle = d.color;
  ctx.beginPath(); ctx.arc(w / 2 - 332, h - 159, 27, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#eec39a';
  ctx.beginPath(); ctx.arc(w / 2 - 332, h - 166, 13, 0, Math.PI * 2); ctx.fill();
  text(ctx, d.name, w / 2 - 292, h - 182, 20, PALETTE.gold, 'left', 700);
  text(ctx, d.line, w / 2 - 292, h - 148, 19);
  text(ctx, 'E · continue', w / 2 + 352, h - 116, 14, 'rgba(244,231,200,0.75)', 'right');
}

function drawToast(ctx, state, w, time) {
  const fade = clamp((state.toast.until - time) / 0.6, 0, 1);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.font = "700 22px Georgia, serif";
  const wdt = ctx.measureText(state.toast.text).width + 52;
  panel(ctx, w / 2 - wdt / 2, 128, wdt, 50, 0.88);
  text(ctx, state.toast.text, w / 2, 161, 22, '#ffd66e', 'center', 700);
  ctx.restore();
}

function drawBanner(ctx, state, w, h, time) {
  const left = state.banner.until - time;
  const alpha = clamp(Math.min(left / 0.8, (3.4 - left) / 0.5), 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  text(ctx, state.banner.title, w / 2, h * 0.24, 52, PALETTE.parchment, 'center', 700);
  text(ctx, state.banner.sub, w / 2, h * 0.24 + 38, 20, '#ffd66e', 'center');
  ctx.restore();
}

function drawChannelBar(ctx, state, w, h) {
  panel(ctx, w / 2 - 190, h - 176, 380, 46, 0.85);
  text(ctx, `Lighting ${state.channel.name}…`, w / 2, h - 158, 16.5, PALETTE.parchment, 'center');
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(w / 2 - 164, h - 148, 328, 11, 6); ctx.fill();
  ctx.fillStyle = '#ffb84d';
  ctx.beginPath(); ctx.roundRect(w / 2 - 164, h - 148, 328 * state.channel.progress, 11, 6); ctx.fill();
}

export function drawBigMap(ctx, state, minimap, time) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(12,16,28,0.82)';
  ctx.fillRect(0, 0, w, h);
  const size = Math.min(h - 158, 640);
  const x0 = w / 2 - size / 2, y0 = h / 2 - size / 2 + 16;
  panel(ctx, x0 - 18, y0 - 58, size + 36, size + 92, 0.92);
  text(ctx, 'The Lantern Vale', w / 2, y0 - 24, 30, PALETTE.gold, 'center', 700);
  ctx.drawImage(minimap, x0, y0, size, size);
  ctx.strokeStyle = 'rgba(242,181,68,0.7)'; ctx.lineWidth = 2;
  ctx.strokeRect(x0, y0, size, size);
  const toMap = (x, y) => ({ x: x0 + (x / WORLD.size) * size, y: y0 + (y / WORLD.size) * size });
  for (const v of VILLAGES) {
    const p = toMap(v.x, v.y);
    ctx.fillStyle = '#f4e7c8';
    ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
    text(ctx, v.name, p.x + 9, p.y + 5, 15.5, PALETTE.parchment, 'left', 700);
  }
  BEACONS.forEach((b, i) => {
    const p = toMap(b.x, b.y);
    const lit = state.quests.beaconsLit[i];
    ctx.fillStyle = lit ? '#ffb84d' : 'rgba(30,36,52,0.95)';
    ctx.strokeStyle = '#ffd66e'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (lit) {
      ctx.fillStyle = '#fff0be';
      ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
    }
  });
  for (const lm of LANDMARKS) {
    const p = toMap(lm.x, lm.y);
    ctx.fillStyle = '#a8e0d8';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 6); ctx.lineTo(p.x + 5, p.y); ctx.lineTo(p.x, p.y + 6); ctx.lineTo(p.x - 5, p.y);
    ctx.closePath(); ctx.fill();
    text(ctx, lm.name, p.x + 8, p.y + 16, 12.5, 'rgba(200,232,226,0.92)');
  }
  const target = state.routeMarker || questTarget(state.quests);
  const tp = toMap(target.x, target.y);
  const pp = toMap(state.player.x, state.player.y);
  ctx.strokeStyle = 'rgba(255,214,110,0.85)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([3, 7]);
  ctx.lineDashOffset = -time * 22;
  ctx.beginPath(); ctx.moveTo(pp.x, pp.y); ctx.lineTo(tp.x, tp.y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffd66e';
  ctx.beginPath();
  ctx.moveTo(tp.x, tp.y - 11); ctx.lineTo(tp.x + 8, tp.y); ctx.lineTo(tp.x, tp.y + 11); ctx.lineTo(tp.x - 8, tp.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1d2433'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(pp.x, pp.y, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  text(ctx, `Beacons lit ${litCount(state.quests)}/9 · shards ${state.quests.shards}/24 · M or Esc to close`,
    w / 2, y0 + size + 30, 16, 'rgba(244,231,200,0.92)', 'center');
}

export function drawTitle(ctx, state, time) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(16,22,44,0.18)');
  grad.addColorStop(0.55, 'rgba(16,22,44,0.42)');
  grad.addColorStop(1, 'rgba(10,14,28,0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'LANTERN VALE', w / 2, h * 0.3, 84, '#fff3d6', 'center', 700);
  text(ctx, '· The Nine Beacons ·', w / 2, h * 0.3 + 52, 30, PALETTE.gold, 'center');
  text(ctx, 'Cross the vale on foot or by lantern cart. Relight all nine beacons,',
    w / 2, h * 0.3 + 104, 21, PALETTE.parchment, 'center');
  text(ctx, 'run parcels between villages, and gather the fallen sky shards.',
    w / 2, h * 0.3 + 134, 21, PALETTE.parchment, 'center');
  const pulse = 0.75 + Math.sin(time * 3) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  panel(ctx, w / 2 - 170, h * 0.62, 340, 62, 0.9);
  text(ctx, '▶  Begin the keeping', w / 2, h * 0.62 + 41, 25, '#ffd66e', 'center', 700);
  ctx.restore();
  text(ctx, 'WASD walk · F cart · E interact · click sets a route · M map',
    w / 2, h * 0.62 + 104, 17, 'rgba(244,231,200,0.92)', 'center');
}

export function drawHelp(ctx) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(12,16,28,0.78)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 320, h / 2 - 280, 640, 560, 0.95);
  text(ctx, 'Keeping the Vale', w / 2, h / 2 - 226, 34, PALETTE.gold, 'center', 700);
  const lines = [
    'Light all nine beacons, then return to Lanternheart',
    'for the Festival of Nine Lights.',
    '',
    'Roads are faster than wild ground, especially by cart.',
    'Your lamp oil drains after dark; beacons and villages refill it.',
    'Wisps hunt at night and steal oil. Outrun them or stay lit.',
    'Sella in Lanternheart offers parcel runs for coin.',
    'Sky shards (24) and Pip\u2019s paper lanterns (5) reward detours.',
  ];
  lines.forEach((line, i) => text(ctx, line, w / 2, h / 2 - 182 + i * 27, 18, PALETTE.parchment, 'center'));
  CONTROLS.forEach(([key, action], i) => {
    const y = h / 2 + 62 + i * 27;
    text(ctx, key, w / 2 - 40, y, 17, '#ffd66e', 'right', 700);
    text(ctx, action, w / 2 - 16, y, 17);
  });
  text(ctx, 'H or Esc to close', w / 2, h / 2 + 252, 15, 'rgba(244,231,200,0.8)', 'center');
}

export function drawFestival(ctx, state, elapsed) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(12,16,28,0.62)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 360, h / 2 - 262, 720, 524, 0.94);
  text(ctx, '✦ Festival of Nine Lights ✦', w / 2, h / 2 - 196, 38, PALETTE.gold, 'center', 700);
  text(ctx, 'Every beacon burns. The vale remembers the road home.',
    w / 2, h / 2 - 152, 20, PALETTE.parchment, 'center');
  const q = state.quests;
  const score = scoreOf(q, elapsed);
  const rows = [
    ['Beacons lit', `${litCount(q)} / 9`],
    ['Sky shards', `${q.shards} / 24`],
    ['Paper lanterns', `${q.lanterns} / 5`],
    ['Parcels delivered', `${q.parcelsDone}`],
    ['Coin earned', `${q.coins}`],
    ['Time keeping', `${Math.floor(elapsed / 60)}m ${String(Math.floor(elapsed % 60)).padStart(2, '0')}s`],
  ];
  rows.forEach(([label, value], i) => {
    const y = h / 2 - 96 + i * 38;
    text(ctx, label, w / 2 - 220, y, 20);
    text(ctx, value, w / 2 + 220, y, 20, '#ffd66e', 'right', 700);
  });
  text(ctx, `Score ${score.toLocaleString('en-US')}`, w / 2, h / 2 + 168, 34, '#fff3d6', 'center', 700);
  text(ctx, rankOf(score), w / 2, h / 2 + 206, 22, PALETTE.gold, 'center');
  text(ctx, 'Enter · keep wandering the vale      R · begin again',
    w / 2, h / 2 + 244, 16, 'rgba(244,231,200,0.9)', 'center');
}

export function drawPause(ctx) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(12,16,28,0.55)';
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'Paused', w / 2, h / 2 - 10, 46, PALETTE.parchment, 'center', 700);
  text(ctx, 'P or Esc to resume', w / 2, h / 2 + 34, 18, 'rgba(244,231,200,0.9)', 'center');
}
