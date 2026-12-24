// Lantern Vale: The Nine Beacons — game state and the main loop.
// Walk or drive across five districts, talk to the vale folk, light the
// nine beacons, run parcels, dodge night wisps, and ring in the festival.

import { WORLD, BEACONS, VILLAGES, DISTRICTS, NPCS } from './config.js';
import { buildProps, buildHouses, buildCollectibles, blockedAt, roadDistance, dist, clamp, mulberry32 } from './world.js';
import { createQuestState, currentQuest, questTarget, advanceQuests, litCount, offerParcel, parcelTarget } from './quests.js';
import { Input } from './input.js';
import { ValeAudio } from './audio.js';
import { Renderer, daylightAt } from './render.js';
import { buildMinimapCanvas, drawHud, drawBigMap, drawTitle, drawHelp, drawFestival, drawPause } from './hud.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = new Input(canvas);
const audio = new ValeAudio();
const renderer = new Renderer(canvas);
const minimap = buildMinimapCanvas();
const rng = mulberry32(987654);

function fitCanvas() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  canvas.style.width = `${Math.floor(1280 * scale)}px`;
  canvas.style.height = `${Math.floor(720 * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function freshState() {
  const collectibles = buildCollectibles();
  return {
    mode: 'title', // title | play | map | help | pause | festival
    hour: WORLD.startHour,
    elapsed: 0,
    camera: { x: 52, y: 170, zoom: 1.02 },
    player: {
      x: 50, y: 172, facing: 1, facingX: 1, facingY: 0.4, angle: 0.4,
      speed: 0, walkPhase: 0, oil: 100, stamina: 100, inCart: false,
      stepTimer: 0, hurtCooldown: 0,
    },
    cart: { x: 55.5, y: 173.5, angle: 0.6 },
    props: buildProps(),
    houses: buildHouses(),
    collectibles,
    npcs: NPCS.map((def, i) => {
      const village = VILLAGES.find((v) => v.id === def.village);
      return {
        ...def, homeX: village.x, homeY: village.y,
        x: village.x + Math.cos(i * 2.4) * 4.5,
        y: village.y + Math.sin(i * 2.4) * 3.6,
        walkPhase: rng() * 9, facing: 1, wanderTimer: rng() * 4,
        tx: village.x, ty: village.y, lineIndex: 0,
      };
    }),
    wisps: [],
    particles: [],
    quests: createQuestState(),
    routeMarker: null,
    questTargetPos: null,
    prompt: null,
    dialogue: null,
    toast: null,
    banner: null,
    channel: null,
    district: null,
    festivalShown: false,
    saveTimer: 0,
  };
}

let state = freshState();
let clock = 0;
let lastStamp = performance.now();

function toast(text, seconds = 3.2) {
  state.toast = { text, until: clock + seconds };
}

function banner(title, sub) {
  state.banner = { title, sub, until: clock + 3.4 };
}

function burst(x, y, color, count = 26, lift = 30) {
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const speed = 1.5 + rng() * 4.5;
    state.particles.push({
      x, y, lift: lift + rng() * 14,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      vlift: 12 + rng() * 30,
      life: 0.9 + rng() * 0.9, maxLife: 1.8,
      size: 2 + rng() * 3.2, color,
    });
  }
}

function nearestBeacon(maxDist) {
  let best = null, bestD = maxDist;
  BEACONS.forEach((b, i) => {
    const d = dist(state.player.x, state.player.y, b.x, b.y);
    if (d < bestD) { bestD = d; best = { ...b, index: i }; }
  });
  return best;
}

function nearestNpc(maxDist) {
  let best = null, bestD = maxDist;
  for (const npc of state.npcs) {
    const d = dist(state.player.x, state.player.y, npc.x, npc.y);
    if (d < bestD) { bestD = d; best = npc; }
  }
  return best;
}

function nearVillage(maxDist) {
  let best = null, bestD = maxDist;
  for (const v of VILLAGES) {
    const d = dist(state.player.x, state.player.y, v.x, v.y);
    if (d < bestD) { bestD = d; best = v; }
  }
  return best;
}

function lightBeacon(beacon) {
  const q = state.quests;
  q.beaconsLit[beacon.index] = true;
  state.player.oil = 100;
  audio.beaconLit();
  burst(beacon.x, beacon.y, '#ffb84d', 70, 90);
  burst(beacon.x, beacon.y, '#fff0be', 40, 110);
  toast(`♜ ${beacon.name} is lit · ${litCount(q)}/9`, 4);
  const events = [];
  advanceQuests(q, events);
  if (events.length) setTimeout(() => audio.questDone(), 450);
  if (litCount(q) === BEACONS.length) {
    banner('All Nine Beacons Burn', 'Return to Lanternheart for the festival');
  }
  saveGame();
}

function talkTo(npc) {
  audio.talk();
  const q = state.quests;
  let line = npc.lines[npc.lineIndex % npc.lines.length];
  npc.lineIndex++;
  if (npc.role === 'elder' && q.mainIndex === 0) {
    q.mainIndex = 1;
    line = 'There you are, keeper. Light the Emberfield Beacon first — follow the golden marker.';
    toast('✦ New task: First Light');
    audio.questDone();
    advanceQuests(q, []); // beacons lit before this chat still count
  }
  if (npc.role === 'merchant' && !q.parcel && q.parcelCooldown <= 0) {
    const parcel = offerParcel(q, rng);
    if (parcel) {
      const from = VILLAGES.find((v) => v.id === parcel.def.from);
      line = `A parcel waits in ${from.name}: ${parcel.def.item}. ${parcel.def.pay} coin if you are quick!`;
      toast('▣ Parcel run offered — follow the marker', 4);
    }
  }
  if (npc.role === 'child' && q.lanterns >= 5) {
    line = 'You found all five! ♪ Nine lights, nine roads, home we go… ♪';
  }
  state.dialogue = { name: npc.name, color: npc.color, line, npc };
}

function interact() {
  const q = state.quests;
  if (state.dialogue) {
    const npc = state.dialogue.npc;
    state.dialogue = null;
    if (npc && npc.lineIndex < npc.lines.length && rng() < 0.0) talkTo(npc);
    return;
  }
  const beacon = nearestBeacon(5.2);
  if (beacon && !q.beaconsLit[beacon.index] && !state.player.inCart) {
    state.channel = { beacon, name: beacon.name, progress: 0 };
    return;
  }
  const npc = nearestNpc(4.2);
  if (npc && !state.player.inCart) { talkTo(npc); return; }
  // Parcel pickup and delivery happen at village plazas.
  if (q.parcel) {
    const target = parcelTarget(q);
    if (dist(state.player.x, state.player.y, target.x, target.y) < 7) {
      if (q.parcel.stage === 'pickup') {
        q.parcel.stage = 'deliver';
        q.parcel.timer = q.parcel.def.limit;
        toast(`▣ Collected ${q.parcel.def.item} — deliver to ${target.label === '' ? '' : VILLAGES.find((v) => v.id === q.parcel.def.to).name}`);
        audio.pickup();
      } else {
        const pay = q.parcel.timer > 0 ? q.parcel.def.pay : Math.floor(q.parcel.def.pay / 2);
        q.coins += pay;
        q.parcelsDone++;
        q.parcel = null;
        q.parcelCooldown = 45;
        toast(`▣ Parcel delivered · +${pay} coin`);
        audio.coin();
        burst(state.player.x, state.player.y, '#ffd66e', 24, 26);
      }
      return;
    }
  }
  if (beacon && q.beaconsLit[beacon.index]) {
    state.player.oil = 100;
    toast('Lamp oil refilled at the beacon');
    audio.pickup();
  }
}

function toggleCart() {
  const p = state.player;
  if (p.inCart) {
    p.inCart = false;
    state.cart = { x: p.x, y: p.y, angle: p.angle };
    p.x += Math.cos(p.angle + Math.PI / 2) * 2.2;
    p.y += Math.sin(p.angle + Math.PI / 2) * 2.2;
    toast('Stepped down from the lantern cart');
  } else if (dist(p.x, p.y, state.cart.x, state.cart.y) < 5) {
    p.inCart = true;
    p.x = state.cart.x;
    p.y = state.cart.y;
    p.angle = state.cart.angle;
    toast('Driving the lantern cart — roads are fast');
    audio.wheelTick();
  }
}

function updatePlayer(dt) {
  const p = state.player;
  const move = input.moveVector();
  const onRoad = roadDistance(p.x, p.y) < 1.5;
  let speed = 0;
  if (move.active && !state.dialogue && !state.channel) {
    const sprinting = !p.inCart && input.down('shift') && p.stamina > 1;
    if (p.inCart) speed = onRoad ? 17.5 : 10.5;
    else speed = (sprinting ? 9.6 : 6.4) * (onRoad ? 1.18 : 1);
    if (sprinting) p.stamina = Math.max(0, p.stamina - dt * 26);
    const nx = p.x + move.x * speed * dt;
    const ny = p.y + move.y * speed * dt;
    // Slide along obstacles axis by axis so corners never trap the keeper.
    if (!blockedAt(nx, p.y, state.houses)) p.x = nx;
    if (!blockedAt(p.x, ny, state.houses)) p.y = ny;
    p.facingX = move.x;
    p.facingY = move.y;
    p.angle = Math.atan2(move.y, move.x);
    p.facing = (move.x - move.y) < 0 ? -1 : 1;
    p.walkPhase += dt * (p.inCart ? 4 : sprinting ? 13 : 9.5);
    p.stepTimer -= dt * speed;
    if (p.stepTimer <= 0) {
      p.stepTimer = p.inCart ? 4.4 : 2.1;
      if (p.inCart) audio.wheelTick(); else audio.step(onRoad);
      if (p.inCart && speed > 12) {
        state.particles.push({
          x: p.x - move.x * 1.6, y: p.y - move.y * 1.6, lift: 2,
          vx: -move.x * 1.2, vy: -move.y * 1.2, vlift: 5,
          life: 0.55, maxLife: 0.55, size: 3.4, color: 'rgba(220,200,160,0.8)',
        });
      }
    }
  } else if (!input.down('shift')) {
    p.stamina = Math.min(100, p.stamina + dt * 17);
  }
  p.speed += (speed - p.speed) * Math.min(1, dt * 7);
  if (p.inCart) state.cart = { x: p.x, y: p.y, angle: p.angle };
  // Lamp oil drains in the dark, refills in villages and at lit beacons.
  const night = 1 - daylightAt(state.hour);
  if (night > 0.55) p.oil = Math.max(0, p.oil - dt * 0.85);
  const village = nearVillage(11);
  if (village) p.oil = Math.min(100, p.oil + dt * 14);
  const beacon = nearestBeacon(6);
  if (beacon && state.quests.beaconsLit[beacon.index]) p.oil = Math.min(100, p.oil + dt * 20);
  if (p.oil <= 0) {
    // The dark walks you home: wake at the nearest lit beacon or Emberfield.
    const lit = BEACONS.filter((b, i) => state.quests.beaconsLit[i]);
    const home = lit.length ? lit[0] : { x: 52, y: 170 };
    p.x = home.x + 3; p.y = home.y + 3;
    p.oil = 65;
    p.inCart = false;
    state.cart = { x: p.x + 3, y: p.y + 1, angle: 0.6 };
    banner('Your lantern went out', 'You wake where the light still burns');
    audio.wispHit();
  }
  p.hurtCooldown = Math.max(0, p.hurtCooldown - dt);
}

function updateNpcs(dt) {
  for (const npc of state.npcs) {
    npc.wanderTimer -= dt;
    if (npc.wanderTimer <= 0) {
      npc.wanderTimer = 3 + rng() * 5;
      npc.tx = npc.homeX + (rng() - 0.5) * 15;
      npc.ty = npc.homeY + (rng() - 0.5) * 12;
    }
    const d = dist(npc.x, npc.y, npc.tx, npc.ty);
    if (d > 0.4 && !(state.dialogue && state.dialogue.npc === npc)) {
      const step = Math.min(d, dt * 1.7);
      npc.x += ((npc.tx - npc.x) / d) * step;
      npc.y += ((npc.ty - npc.y) / d) * step;
      npc.walkPhase += dt * 7;
      npc.facing = (npc.tx - npc.x) - (npc.ty - npc.y) < 0 ? -1 : 1;
    }
  }
}

function updateWisps(dt) {
  const night = daylightAt(state.hour) < 0.22;
  const p = state.player;
  if (night && state.wisps.length < 4 && rng() < dt * 0.14) {
    const a = rng() * Math.PI * 2;
    state.wisps.push({
      x: p.x + Math.cos(a) * 30, y: p.y + Math.sin(a) * 30,
      seed: rng() * 10, speed: 3.4 + rng() * 1.6,
    });
  }
  if (!night) state.wisps = state.wisps.filter((w) => dist(w.x, w.y, p.x, p.y) > 8);
  for (const wisp of state.wisps) {
    const d = dist(wisp.x, wisp.y, p.x, p.y) || 1;
    const litSafe = BEACONS.some((b, i) => state.quests.beaconsLit[i] && dist(wisp.x, wisp.y, b.x, b.y) < 13);
    const dir = litSafe ? -1 : 1;
    wisp.x += ((p.x - wisp.x) / d) * wisp.speed * dir * dt + Math.sin(clock * 2 + wisp.seed) * dt * 1.4;
    wisp.y += ((p.y - wisp.y) / d) * wisp.speed * dir * dt + Math.cos(clock * 1.7 + wisp.seed) * dt * 1.4;
    if (d < 1.7 && p.hurtCooldown <= 0) {
      p.oil = Math.max(0, p.oil - 16);
      p.hurtCooldown = 1.6;
      audio.wispHit();
      toast('A wisp stole your lamp oil!');
      burst(p.x, p.y, '#b7a8ff', 18, 24);
      wisp.x -= ((p.x - wisp.x) / d) * 9;
      wisp.y -= ((p.y - wisp.y) / d) * 9;
    }
  }
  state.wisps = state.wisps.filter((w) => dist(w.x, w.y, p.x, p.y) < 70);
}

function updateCollectibles() {
  const p = state.player;
  for (const shard of state.collectibles.shards) {
    if (!shard.taken && dist(p.x, p.y, shard.x, shard.y) < 2.1) {
      shard.taken = true;
      state.quests.shards++;
      audio.pickup();
      burst(shard.x, shard.y, '#bfe9ff', 20, 18);
      toast(`◆ Sky shard ${state.quests.shards}/24`);
    }
  }
  for (const lantern of state.collectibles.lanterns) {
    if (!lantern.taken && dist(p.x, p.y, lantern.x, lantern.y) < 2.4) {
      lantern.taken = true;
      state.quests.lanterns++;
      audio.pickup();
      burst(lantern.x, lantern.y, '#ffb84d', 24, 20);
      toast(`✦ Pip's paper lantern ${state.quests.lanterns}/5`);
    }
  }
}

function updateDistrict() {
  let best = null, bestD = Infinity;
  for (const d of DISTRICTS) {
    const dd = dist(state.player.x, state.player.y, d.x, d.y);
    if (dd < d.r && dd < bestD) { bestD = dd; best = d; }
  }
  const id = best ? best.id : 'wild';
  if (id !== state.district) {
    const first = state.district === null;
    state.district = id;
    if (!first && best) banner(best.name, best.blurb);
  }
}

function updatePrompt() {
  const p = state.player;
  state.prompt = null;
  if (state.dialogue || state.channel) return;
  const beacon = nearestBeacon(5.2);
  if (beacon && !state.quests.beaconsLit[beacon.index]) {
    state.prompt = p.inCart ? 'Step down (F) to light the beacon' : `E · Light ${beacon.name}`;
    return;
  }
  const npc = nearestNpc(4.2);
  if (npc && !p.inCart) { state.prompt = `E · Talk to ${npc.name}`; return; }
  if (state.quests.parcel) {
    const target = parcelTarget(state.quests);
    if (dist(p.x, p.y, target.x, target.y) < 7) {
      state.prompt = state.quests.parcel.stage === 'pickup'
        ? `E · Collect ${state.quests.parcel.def.item}`
        : `E · Deliver ${state.quests.parcel.def.item}`;
      return;
    }
  }
  if (!p.inCart && dist(p.x, p.y, state.cart.x, state.cart.y) < 5) {
    state.prompt = 'F · Drive the lantern cart';
  } else if (p.inCart && beacon && state.quests.beaconsLit[beacon.index]) {
    state.prompt = 'Lamp oil refilling…';
  }
}

function saveGame() {
  try {
    const q = state.quests;
    localStorage.setItem('lantern-vale-save', JSON.stringify({
      beaconsLit: q.beaconsLit, mainIndex: q.mainIndex, shards: q.shards,
      lanterns: q.lanterns, coins: q.coins, parcelsDone: q.parcelsDone,
      x: state.player.x, y: state.player.y,
    }));
  } catch (err) { /* storage may be unavailable; the vale plays on */ }
}

function loadGame() {
  try {
    const raw = localStorage.getItem('lantern-vale-save');
    if (!raw) return;
    const save = JSON.parse(raw);
    Object.assign(state.quests, {
      beaconsLit: save.beaconsLit, mainIndex: save.mainIndex,
      shards: save.shards, lanterns: save.lanterns,
      coins: save.coins, parcelsDone: save.parcelsDone,
    });
    state.player.x = save.x;
    state.player.y = save.y;
    state.camera.x = save.x;
    state.camera.y = save.y;
  } catch (err) { /* a fresh vale is a fine vale */ }
}

function startPlay() {
  audio.ensure();
  state.mode = 'play';
  if (state.elapsed === 0) banner('Emberfield', 'Find Elder Mira — follow the golden marker');
}

function handleKeys() {
  if (state.mode === 'title') {
    if (input.justPressed('enter', ' ') || input.mouse.clicked) startPlay();
    return;
  }
  if (state.mode === 'festival') {
    if (input.justPressed('enter')) state.mode = 'play';
    if (input.justPressed('r')) restart();
    return;
  }
  if (input.justPressed('m')) {
    state.mode = state.mode === 'map' ? 'play' : 'map';
    return;
  }
  if (input.justPressed('h')) {
    state.mode = state.mode === 'help' ? 'play' : 'help';
    return;
  }
  if (input.justPressed('p') || (input.justPressed('escape') && state.mode !== 'play')) {
    state.mode = state.mode === 'pause' ? 'play' : state.mode === 'play' ? 'pause' : 'play';
    return;
  }
  if (state.mode !== 'play') return;
  if (input.justPressed('r')) { restart(); return; }
  if (input.justPressed('e')) interact();
  if (input.justPressed('f')) toggleCart();
  if (input.mouse.clicked) {
    const target = renderer.unproject(state, input.mouse.x, input.mouse.y);
    if (target.x > 2 && target.y > 2 && target.x < WORLD.size - 2 && target.y < WORLD.size - 2) {
      state.routeMarker = { x: target.x, y: target.y, label: 'Route marker' };
      toast('Route marker set — follow the dotted path', 2.2);
    }
  }
  if (input.justPressed('c')) state.routeMarker = null;
}

function restart() {
  try { localStorage.removeItem('lantern-vale-save'); } catch (err) { /* ignore */ }
  state = freshState();
  state.mode = 'play';
  banner('Emberfield', 'A new keeping begins');
}

function update(dt) {
  clock += dt;
  if (state.shot) {
    // Screenshot scenes hold their staged moment; only particles drift.
    for (const pt of state.particles) { pt.life -= dt; pt.lift += pt.vlift * dt; }
    state.particles = state.particles.filter((pt) => pt.life > 0);
    input.endFrame();
    return;
  }
  handleKeys();
  if (state.mode === 'play') {
    state.elapsed += dt;
    state.hour = (state.hour + dt * (24 / WORLD.dayLength)) % 24;
    updatePlayer(dt);
    updateNpcs(dt);
    updateWisps(dt);
    updateCollectibles();
    updateDistrict();
    updatePrompt();
    // Beacon lighting channel: hold still beside the tower.
    if (state.channel) {
      const move = input.moveVector();
      if (move.active) {
        state.channel = null;
        toast('Lighting interrupted');
      } else {
        state.channel.progress += dt / 2.6;
        if (Math.floor(state.channel.progress * 8) !== Math.floor((state.channel.progress - dt / 2.6) * 8)) {
          audio.channelTick(state.channel.progress);
        }
        if (state.channel.progress >= 1) {
          const beacon = state.channel.beacon;
          state.channel = null;
          lightBeacon(beacon);
        }
      }
    }
    const q = state.quests;
    if (q.parcel && q.parcel.stage === 'deliver') q.parcel.timer -= dt;
    q.parcelCooldown = Math.max(0, q.parcelCooldown - dt);
    // Festival: all nine lit and the keeper stands in Lanternheart.
    if (!q.finished && litCount(q) === BEACONS.length && q.mainIndex >= 10
      && dist(state.player.x, state.player.y, 120, 120) < 12) {
      q.finished = true;
      q.finishedAt = state.elapsed;
      state.mode = 'festival';
      audio.festival();
      for (let i = 0; i < 6; i++) {
        burst(112 + rng() * 16, 112 + rng() * 16,
          ['#ffb84d', '#e8879a', '#7fd4c9', '#f2d06b'][i % 4], 46, 90 + rng() * 60);
      }
      saveGame();
    }
    if (state.routeMarker && dist(state.player.x, state.player.y, state.routeMarker.x, state.routeMarker.y) < 2.4) {
      state.routeMarker = null;
      toast('Arrived at your route marker', 2);
    }
    state.saveTimer -= dt;
    if (state.saveTimer <= 0) { state.saveTimer = 12; saveGame(); }
    audio.updateAmbient(dt, daylightAt(state.hour) < 0.25);
  }
  // Camera glides after the keeper, looking a little ahead of travel.
  const lookX = state.player.x + state.player.facingX * 3.2;
  const lookY = state.player.y + state.player.facingY * 3.2;
  const follow = state.mode === 'title' ? 0.35 : 1 - Math.pow(0.0015, dt);
  state.camera.x += (lookX - state.camera.x) * follow;
  state.camera.y += (lookY - state.camera.y) * follow;
  state.camera.zoom += ((state.player.inCart ? 0.88 : 1.04) - state.camera.zoom) * Math.min(1, dt * 2.2);
  state.questTargetPos = state.quests.parcel ? parcelTarget(state.quests) : questTarget(state.quests);
  for (const pt of state.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.lift += pt.vlift * dt;
    pt.vlift -= 34 * dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  input.endFrame();
}

function frame(stamp) {
  const dt = clamp((stamp - lastStamp) / 1000, 0.001, 0.05);
  lastStamp = stamp;
  update(dt);
  renderer.draw(state, state.mode === 'pause' ? 0 : dt);
  if (state.mode === 'title') drawTitle(ctx, state, clock);
  else {
    drawHud(ctx, state, minimap, clock);
    if (state.mode === 'map') drawBigMap(ctx, state, minimap, clock);
    if (state.mode === 'help') drawHelp(ctx);
    if (state.mode === 'pause') drawPause(ctx);
    if (state.mode === 'festival') drawFestival(ctx, state, state.quests.finishedAt || state.elapsed);
  }
  requestAnimationFrame(frame);
}

// Screenshot scenes: real renders of the game in staged states, reached
// with #shot=cover / village / cart / map / night in the address bar.
function applyShotScene(name) {
  const q = state.quests;
  state.mode = 'play';
  state.shot = true;
  if (name === 'cover') {
    state.hour = 17.6;
    q.beaconsLit = [true, true, false, false, true, false, false, false, false];
    q.mainIndex = 6; q.shards = 7; q.coins = 85; q.parcelsDone = 2;
    state.player.x = 130; state.player.y = 134;
    state.player.inCart = true; state.player.angle = 0.8; state.player.speed = 9;
    state.player.facingX = 0.7; state.player.facingY = 0.72; state.player.facing = 1;
    state.cart = { x: 130, y: 134, angle: 0.8 };
    state.camera.zoom = 0.85;
    state.routeMarker = { x: 156, y: 196, label: 'Mirrorlake Beacon' };
    burst(120, 104, '#ffb84d', 30, 96);
  } else if (name === 'village') {
    state.hour = 10.4;
    q.mainIndex = 1;
    state.player.x = 52; state.player.y = 174;
    state.player.facingX = 0.7; state.player.facingY = -0.7;
    const mira = state.npcs[0];
    mira.x = 55; mira.y = 171;
    state.dialogue = { name: mira.name, color: mira.color, line: mira.lines[0], npc: mira };
  } else if (name === 'cart') {
    state.hour = 15.2;
    q.beaconsLit = [true, true, true, false, false, false, false, false, false];
    q.mainIndex = 4; q.shards = 11; q.coins = 140;
    q.parcel = { def: { from: 'lanternheart', to: 'mirrorlake', item: 'a box of festival ribbons', pay: 40, limit: 180 }, stage: 'deliver', timer: 132 };
    state.player.x = 142; state.player.y = 138;
    state.player.inCart = true; state.player.angle = 0.85; state.player.speed = 14;
    state.player.facingX = 0.66; state.player.facingY = 0.75; state.player.facing = 1;
    state.cart = { x: 142, y: 138, angle: 0.85 };
  } else if (name === 'map') {
    state.hour = 12.1;
    q.beaconsLit = [true, true, true, true, true, false, false, false, false];
    q.mainIndex = 6; q.shards = 13; q.coins = 210; q.lanterns = 3;
    state.player.x = 120; state.player.y = 120;
    state.mode = 'map';
  } else if (name === 'night') {
    state.hour = 21.4;
    q.beaconsLit = [true, true, true, true, true, true, false, false, false];
    q.mainIndex = 7; q.shards = 16; q.coins = 260;
    state.player.x = 122; state.player.y = 112;
    state.player.facingX = 0.8; state.player.facingY = -0.6;
    state.wisps = [
      { x: 132, y: 104, seed: 2, speed: 4 },
      { x: 112, y: 100, seed: 5, speed: 4 },
    ];
  }
  state.camera.x = state.player.x;
  state.camera.y = state.player.y;
  if (name === 'cover') { state.camera.x = 126; state.camera.y = 124; }
  state.district = 'shot';
  state.questTargetPos = questTarget(q);
}

const shotMatch = window.location.hash.match(/shot=(\w+)/);
if (shotMatch) applyShotScene(shotMatch[1]);
else loadGame();

requestAnimationFrame(frame);
