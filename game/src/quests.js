// The keeper's task list: a main chain that tours the whole vale, plus
// repeatable parcel runs and two collection hunts. The win condition is
// plain: all nine beacons lit, then the festival begins.

import { BEACONS, VILLAGES, PARCELS } from './config.js';

export const MAIN_QUESTS = [
  { id: 'wake', title: 'The Dark Vale', text: 'Speak with Elder Mira in Emberfield', target: { x: 52, y: 170 } },
  { id: 'first', title: 'First Light', text: 'Light the Emberfield Beacon', beacon: 0 },
  { id: 'wheat', title: 'Wheat and Wheels', text: 'Light the Windmill Beacon', beacon: 1 },
  { id: 'pines', title: 'Into the Pines', text: 'Light the Pinewatch Beacon', beacon: 2 },
  { id: 'circle', title: 'The Humming Circle', text: 'Light the Stone Circle Beacon', beacon: 3 },
  { id: 'heart', title: 'Heart of the Vale', text: 'Light the Lanternheart Beacon', beacon: 4 },
  { id: 'mirror', title: 'Twice the Sky', text: 'Light the Mirrorlake Beacon', beacon: 5 },
  { id: 'ferry', title: 'The Ferry Bell', text: 'Light the Ferry Bell Beacon', beacon: 6 },
  { id: 'ash', title: 'Ash and Glass', text: 'Light the Cinderpeak Beacon', beacon: 7 },
  { id: 'caldera', title: 'The Highest Light', text: 'Light the Caldera Beacon', beacon: 8 },
  { id: 'festival', title: 'Festival of Nine Lights', text: 'Return to Lanternheart and ring in the festival', target: { x: 120, y: 120 } },
];

export function createQuestState() {
  return {
    mainIndex: 0,
    beaconsLit: new Array(BEACONS.length).fill(false),
    shards: 0,
    lanterns: 0,
    coins: 0,
    parcelsDone: 0,
    parcel: null,        // { def, stage: 'pickup' | 'deliver', timer }
    parcelCooldown: 0,
    finished: false,
    startedAt: 0,
    finishedAt: 0,
  };
}

export function currentQuest(q) {
  return MAIN_QUESTS[Math.min(q.mainIndex, MAIN_QUESTS.length - 1)];
}

export function questTarget(q) {
  const quest = currentQuest(q);
  if (quest.beacon !== undefined) {
    const b = BEACONS[quest.beacon];
    return { x: b.x, y: b.y, label: b.name };
  }
  return { ...quest.target, label: quest.title };
}

// Advance the main chain whenever its condition is already satisfied, so
// lighting beacons out of order is rewarded instead of punished.
export function advanceQuests(q, events) {
  let moved = true;
  while (moved && q.mainIndex < MAIN_QUESTS.length - 1) {
    moved = false;
    const quest = MAIN_QUESTS[q.mainIndex];
    if (quest.beacon !== undefined && q.beaconsLit[quest.beacon]) {
      q.mainIndex++;
      moved = true;
      events.push({ type: 'quest', quest: currentQuest(q) });
    }
  }
}

export function litCount(q) {
  return q.beaconsLit.filter(Boolean).length;
}

export function villageById(id) {
  return VILLAGES.find((v) => v.id === id);
}

export function offerParcel(q, rng) {
  if (q.parcel || q.parcelCooldown > 0) return null;
  const def = PARCELS[Math.floor(rng() * PARCELS.length)];
  q.parcel = { def, stage: 'pickup', timer: def.limit };
  return q.parcel;
}

export function parcelTarget(q) {
  if (!q.parcel) return null;
  const id = q.parcel.stage === 'pickup' ? q.parcel.def.from : q.parcel.def.to;
  const v = villageById(id);
  return { x: v.x, y: v.y, label: v.name, stage: q.parcel.stage };
}

export function scoreOf(q, elapsedSeconds) {
  const beaconPoints = litCount(q) * 1000;
  const shardPoints = q.shards * 60;
  const lanternPoints = q.lanterns * 250;
  const parcelPoints = q.parcelsDone * 300;
  const coinPoints = q.coins * 2;
  const timeBonus = q.finished ? Math.max(0, 3000 - Math.floor(elapsedSeconds) * 2) : 0;
  return beaconPoints + shardPoints + lanternPoints + parcelPoints + coinPoints + timeBonus;
}

export function rankOf(score) {
  if (score >= 14000) return 'Keeper of the Nine Lights';
  if (score >= 11000) return 'Master Lantern Keeper';
  if (score >= 9000) return 'Beacon Warden';
  if (score >= 6000) return 'Road Keeper';
  if (score >= 3000) return 'Lantern Bearer';
  return 'Wandering Spark';
}
