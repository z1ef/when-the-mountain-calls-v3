// config.js — shared constants: board size, terrain table, region list, palette.
// Everything visual or numeric that more than one module needs lives here so
// world generation, the turn engine and the renderer agree on one vocabulary.

export const W = 40; // tiles across one region
export const H = 22; // tiles down one region

// Terrain: glyph drawn on the map, whether feet may enter it, and the two
// colours the renderer uses (tile tint + glyph ink). `gate` names the gear
// that changes the tile's behaviour, when one does.
export const TERRAIN = {
  floor:    { glyph: '·', walk: true,  bg: '#171a21', fg: '#2c333f' },
  path:     { glyph: '·', walk: true,  bg: '#23201a', fg: '#6b5f45' },
  mountain: { glyph: '^', walk: false, bg: '#20242e', fg: '#9aa7bd' },
  pine:     { glyph: 'T', walk: false, bg: '#12241a', fg: '#3fae6a' },
  rock:     { glyph: 'o', walk: false, bg: '#1d1f26', fg: '#8d93a5' },
  water:    { glyph: '~', walk: false, bg: '#0d2b45', fg: '#4db2ff', gate: 'rope' },
  bridge:   { glyph: '=', walk: true,  bg: '#2b2118', fg: '#c99a5b' },
  scree:    { glyph: ':', walk: true,  bg: '#26221a', fg: '#c9b083', gate: 'crampons' },
  ice:      { glyph: '*', walk: true,  bg: '#1a2c38', fg: '#bfe9ff', gate: 'crampons' },
  cliff:    { glyph: '|', walk: false, bg: '#241d16', fg: '#e0a458', gate: 'rope' },
  exit:     { glyph: '+', walk: true,  bg: '#2e2a12', fg: '#ffd94d' },
  home:     { glyph: '>', walk: true,  bg: '#12351f', fg: '#7dff9a' },
  tablet:   { glyph: 'A', walk: true,  bg: '#0f2e33', fg: '#5ff2e0' },
  shrine:   { glyph: 'S', walk: false, bg: '#33142b', fg: '#ff7ad9' },
  relic:    { glyph: '$', walk: true,  bg: '#33270d', fg: '#ffcf3f' },
};

// The nine regions of the pass, laid out as a 3x3 grid. Index 0 is Base
// Camp in the south-west; index 8 is the Summit Seat in the north-east.
// `gx`/`gy` are grid coordinates (gy 0 = north row). `scatter` weights the
// obstacle terrain sprinkled into the region; `dark` regions are lit only
// around the player unless a torch is carried.
export const REGIONS = [
  { name: 'Base Camp',      short: 'CAMP',   gx: 0, gy: 2, scatter: { pine: 5, rock: 2 },            dark: false },
  { name: 'Pinewood Ascent', short: 'PINES', gx: 1, gy: 2, scatter: { pine: 16, rock: 3 },           dark: false },
  { name: 'River Ford',     short: 'RIVER',  gx: 2, gy: 2, scatter: { pine: 6, rock: 4 },            dark: false },
  { name: 'Scree Slopes',   short: 'SCREE',  gx: 0, gy: 1, scatter: { rock: 9, scree: 14 },          dark: false },
  { name: 'The High Col',   short: 'COL',    gx: 1, gy: 1, scatter: { rock: 8, scree: 6, ice: 4 },   dark: false },
  { name: 'Echo Cave',      short: 'CAVE',   gx: 2, gy: 1, scatter: { rock: 18, mountain: 4 },       dark: true },
  { name: 'Icefall',        short: 'ICE',    gx: 0, gy: 0, scatter: { ice: 16, rock: 5 },            dark: false },
  { name: 'Shrine Hollow',  short: 'SHRINE', gx: 1, gy: 0, scatter: { pine: 8, rock: 6 },            dark: false },
  { name: 'Summit Seat',    short: 'SUMMIT', gx: 2, gy: 0, scatter: { rock: 10, ice: 6, scree: 5 },  dark: false },
];

export const PLAYER = {
  hp: 34,
  melee: 3,        // bare-hands-and-steel damage
  silverMelee: 4,  // with the Silver Blade
  silverVsBeast: 6,
  bow: 3,
  bowRange: 6,
  potionHeal: 14,
  startArrows: 4,
  startPotions: 2,
  startSmoke: 1,
  startSnares: 1,
};

export const PALETTE = {
  page: '#0b0e13',
  panel: '#11151d',
  panelEdge: '#2a3242',
  ink: '#e8e4d8',
  dim: '#9aa3b2',
  faint: '#5d6675',
  gold: '#ffcf3f',
  quest: '#ffb03a',
  danger: '#ff5147',
  dangerBg: 'rgba(255,60,50,0.28)',
  good: '#7dff9a',
  clue: '#5ff2e0',
  hero: '#ffe95e',
  heroBg: '#4a3d08',
};
