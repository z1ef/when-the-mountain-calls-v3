// gear.js — the equipment that decides what the mountain lets you do.
// Each piece opens one named gate: a terrain, a darkness, or the quest
// itself. Consumables (arrows, potions, smoke, snares) are counted on the
// player; the lasting gear below is a set the player either carries or not.

export const GEAR = {
  silver: {
    glyph: '/',
    name: 'Silver Blade',
    effect: 'Melee 4 — and 6 against the Beast, where steel does 1.',
    short: 'melee 4 · 6 vs Beast',
    color: '#e8f2ff',
  },
  rope: {
    glyph: 'r',
    name: 'Climbing Rope',
    effect: 'Cross rivers and climb cliff faces (|).',
    short: 'rivers & cliff faces',
    color: '#e0a458',
  },
  torch: {
    glyph: 'i',
    name: 'Torch',
    effect: 'Lights the dark cave wide — and burns a cursed shrine.',
    short: 'cave light · burns shrines',
    color: '#ffb03a',
  },
  crampons: {
    glyph: 'c',
    name: 'Crampons',
    effect: 'Scree (:) stops biting; ice (*) stops sliding you.',
    short: 'grip scree & ice',
    color: '#bfe9ff',
  },
  bow: {
    glyph: 'b',
    name: 'Short Bow',
    effect: 'Press f to shoot the nearest foe in sight (uses an arrow).',
    short: '[f] shoot foes in sight',
    color: '#c99a5b',
  },
};

export const CONSUMABLES = {
  arrow: { glyph: '/', name: 'Arrows', color: '#d8c9a3' },
  potion: { glyph: '!', name: 'Healing Draught', color: '#ff6b81' },
  smoke: { glyph: '~', name: 'Smoke Bomb', color: '#b8c4d4' },
  snare: { glyph: 'x', name: 'Snare Kit', color: '#ffd94d' },
};

/** Item ids that sit on the floor as pickups, gear and consumables alike. */
export function itemDef(id) {
  return GEAR[id] ?? CONSUMABLES[id] ?? null;
}

export function isGear(id) {
  return Object.prototype.hasOwnProperty.call(GEAR, id);
}
