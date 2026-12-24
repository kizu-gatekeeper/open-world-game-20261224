// Lantern Vale: The Nine Beacons — shared constants and world data.
// An original open-world game: cross a lantern-lit vale on foot or by cart,
// relight the nine beacon towers, run parcels, and gather sky shards.

export const WORLD = {
  size: 240,          // the vale is 240 x 240 tiles
  tileW: 46,          // isometric tile width in pixels at zoom 1
  tileH: 23,          // isometric tile height in pixels at zoom 1
  dayLength: 300,     // seconds for one full day/night cycle
  startHour: 9.2,     // the vale wakes in soft morning light
};

export const PALETTE = {
  ink: '#1d2433',
  parchment: '#f4e7c8',
  gold: '#f2b544',
  ember: '#ff7a3c',
  teal: '#2e8f86',
  plum: '#5b4a8a',
  rose: '#d96a7b',
  skyDay: ['#8ec9e8', '#cfe9f2', '#f7e3b8'],
  skyDusk: ['#3c4a7a', '#b96a7b', '#f2a65a'],
  skyNight: ['#10182e', '#1d2a4a', '#33477a'],
};

export const DISTRICTS = [
  { id: 'emberfield', name: 'Emberfield', x: 52, y: 168, r: 42, blurb: 'Wheat, windmills and the first lantern.' },
  { id: 'pinewatch', name: 'Pinewatch', x: 58, y: 62, r: 44, blurb: 'Pine woods where the wisps nest.' },
  { id: 'mirrorlake', name: 'Mirrorlake', x: 168, y: 176, r: 46, blurb: 'Still water, reed docks and ferry bells.' },
  { id: 'cinderpeak', name: 'Cinderpeak', x: 182, y: 58, r: 46, blurb: 'Ash slopes under the old caldera.' },
  { id: 'lanternheart', name: 'Lanternheart', x: 120, y: 118, r: 40, blurb: 'The market town at the crossing of roads.' },
];

export const BEACONS = [
  { id: 0, name: 'Emberfield Beacon', x: 44, y: 158, district: 'emberfield' },
  { id: 1, name: 'Windmill Beacon', x: 72, y: 188, district: 'emberfield' },
  { id: 2, name: 'Pinewatch Beacon', x: 48, y: 52, district: 'pinewatch' },
  { id: 3, name: 'Stone Circle Beacon', x: 88, y: 78, district: 'pinewatch' },
  { id: 4, name: 'Lanternheart Beacon', x: 120, y: 104, district: 'lanternheart' },
  { id: 5, name: 'Mirrorlake Beacon', x: 156, y: 196, district: 'mirrorlake' },
  { id: 6, name: 'Ferry Bell Beacon', x: 196, y: 158, district: 'mirrorlake' },
  { id: 7, name: 'Cinderpeak Beacon', x: 196, y: 44, district: 'cinderpeak' },
  { id: 8, name: 'Caldera Beacon', x: 158, y: 84, district: 'cinderpeak' },
];

export const VILLAGES = [
  { id: 'emberfield', name: 'Emberfield', x: 52, y: 170, houses: 9, roof: '#b5542f', wall: '#e8d3a8' },
  { id: 'pinewatch', name: 'Pinewatch', x: 60, y: 64, houses: 8, roof: '#3f6b4f', wall: '#d9c49a' },
  { id: 'lanternheart', name: 'Lanternheart', x: 120, y: 120, houses: 14, roof: '#5b4a8a', wall: '#efe0bd' },
  { id: 'mirrorlake', name: 'Mirrorlake', x: 170, y: 178, houses: 9, roof: '#2e6f8f', wall: '#e6d7b4' },
  { id: 'cinderpeak', name: 'Cinderpeak Camp', x: 184, y: 60, houses: 7, roof: '#7a3b2e', wall: '#cbb59a' },
];

// Roads connect every village and beacon: the route network of the vale.
export const ROADS = [
  [[52, 170], [70, 150], [96, 132], [120, 120]],
  [[120, 120], [104, 92], [80, 74], [60, 64]],
  [[120, 120], [144, 140], [170, 178]],
  [[120, 120], [148, 98], [184, 60]],
  [[52, 170], [44, 158]],
  [[52, 170], [62, 182], [72, 188]],
  [[60, 64], [48, 52]],
  [[80, 74], [88, 78]],
  [[120, 120], [120, 104]],
  [[170, 178], [156, 196]],
  [[170, 178], [188, 166], [196, 158]],
  [[184, 60], [196, 44]],
  [[148, 98], [158, 84]],
  [[60, 64], [96, 52], [140, 48], [184, 60]],
  [[52, 170], [92, 196], [132, 198], [170, 178]],
];

export const LANDMARKS = [
  { id: 'windmill', name: 'Old Windmill', x: 66, y: 182, kind: 'windmill' },
  { id: 'circle', name: 'Stone Circle', x: 88, y: 84, kind: 'circle' },
  { id: 'castle', name: 'Vale Castle', x: 128, y: 108, kind: 'castle' },
  { id: 'dock', name: 'Ferry Dock', x: 188, y: 170, kind: 'dock' },
  { id: 'caldera', name: 'The Caldera', x: 206, y: 34, kind: 'caldera' },
  { id: 'falls', name: 'Lantern Falls', x: 104, y: 44, kind: 'falls' },
  { id: 'arch', name: 'Pilgrim Arch', x: 102, y: 140, kind: 'arch' },
  { id: 'market', name: 'Night Market', x: 114, y: 126, kind: 'market' },
];

export const NPCS = [
  { name: 'Elder Mira', village: 'emberfield', color: '#8a4a6b', role: 'elder',
    lines: ['The nine beacons went dark in one night, keeper.',
            'Light them all and the vale will remember the road home.',
            'Take the lantern cart by the stable. Roads are kind to wheels.'] },
  { name: 'Bram the Miller', village: 'emberfield', color: '#b5542f', role: 'villager',
    lines: ['Windmill sails turn best at dawn, mark my words.',
            'Sky shards fell in the wheat again. Shiny little things.'] },
  { name: 'Wren', village: 'pinewatch', color: '#3f6b4f', role: 'scout',
    lines: ['Wisps drift out of the pines after dark. Keep your oil full.',
            'The stone circle hums when a beacon wakes. I have heard it.'] },
  { name: 'Old Tam', village: 'pinewatch', color: '#5a6b7a', role: 'villager',
    lines: ['I carved these road lamps when I was your age.',
            'Pinewatch to Lanternheart: half a day on foot, a blink by cart.'] },
  { name: 'Sella', village: 'lanternheart', color: '#5b4a8a', role: 'merchant',
    lines: ['Parcels, keeper! Villages pay coin for a fast pair of wheels.',
            'Bring me sky shards and I will trade you lamp oil and luck.'] },
  { name: 'Pip', village: 'lanternheart', color: '#d96a7b', role: 'child',
    lines: ['I lost five paper lanterns somewhere in the vale!',
            'If you find them all I will teach you the festival song.'] },
  { name: 'Ferryman Io', village: 'mirrorlake', color: '#2e6f8f', role: 'ferryman',
    lines: ['Mirrorlake shows you the sky twice. Mind the reeds.',
            'The ferry bell beacon guides boats home through fog.'] },
  { name: 'Ashka', village: 'cinderpeak', color: '#7a3b2e', role: 'smith',
    lines: ['Cinderpeak ash makes the strongest lantern glass.',
            'The caldera beacon is the highest. Save it for a clear night.'] },
];

export const PARCELS = [
  { from: 'lanternheart', to: 'emberfield', item: 'a crate of lamp glass', pay: 30, limit: 150 },
  { from: 'emberfield', to: 'pinewatch', item: 'a sack of mill flour', pay: 35, limit: 170 },
  { from: 'pinewatch', to: 'lanternheart', item: 'a bundle of pine resin', pay: 35, limit: 170 },
  { from: 'lanternheart', to: 'mirrorlake', item: 'a box of festival ribbons', pay: 40, limit: 180 },
  { from: 'mirrorlake', to: 'cinderpeak', item: 'a jar of lake pearls', pay: 55, limit: 220 },
  { from: 'cinderpeak', to: 'lanternheart', item: 'an ingot of lantern steel', pay: 55, limit: 220 },
];

export const CONTROLS = [
  ['W A S D / arrows', 'walk or drive'],
  ['Shift', 'sprint on foot'],
  ['E', 'talk, light a beacon, pick up'],
  ['F', 'enter or leave the lantern cart'],
  ['Click', 'set a route marker'],
  ['M', 'open the vale map'],
  ['H', 'help'], ['P', 'pause'], ['R', 'restart the vale'],
];
