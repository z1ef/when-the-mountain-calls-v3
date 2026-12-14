// actors.js — the creatures of the pass and how they hunt.
// The heart of the game's tactics: every dangerous creature telegraphs its
// next move. A troll paints the ground it will slam, a wolf marks where it
// will pounce, a cultist draws its aim, the Beast shows its charge lane.
// The player always moves with that knowledge — the choice is what to do
// about it: step out, shoot, snare, smoke, or take the hit to gain ground.

import { W, H } from './config.js';
import { tileAt, inBounds } from './world.js';

export const ENEMIES = {
  wolf: {
    glyph: 'w', name: 'Wolf', hp: 6, dmg: 2, color: '#c8ccd4',
    blurb: 'Hunts in a pack (+1 damage beside another wolf). Pounces in a straight line.',
  },
  troll: {
    glyph: 'O', name: 'Troll', hp: 12, dmg: 3, color: '#8fd14f',
    blurb: 'Slow. Paints a 3x3 slam zone a turn ahead — 5 damage if you stay in it. Then it lumbers: one safe turn to strike.',
  },
  cultist: {
    glyph: 'c', name: 'Cultist', hp: 5, dmg: 2, color: '#ff7ad9',
    blurb: 'Keeps its distance and draws an aim line; the shot lands where the line was.',
  },
  bat: {
    glyph: 'b', name: 'Cave Bat', hp: 3, dmg: 1, color: '#b48ce8',
    blurb: 'Fast and erratic. Two fluttering steps a turn.',
  },
  wraith: {
    glyph: 'W', name: 'Wraith', hp: 6, dmg: 3, color: '#9fe8ff',
    blurb: 'Walks the changed pass. Drains 3 and heals if it stays beside you.',
  },
  guardian: {
    glyph: 'G', name: 'Stone Guardian', hp: 16, dmg: 3, color: '#d8c9a3',
    blurb: 'Arrows glance off stone. Its slam falls in a cross.',
  },
  beast: {
    glyph: 'B', name: 'Beast of the Pass', hp: 22, dmg: 4, color: '#ff5147',
    blurb: 'Charges down a marked lane for 6. Silver cuts it; steel barely does.',
  },
};

let nextId = 1;

export function makeEnemy(type, x, y) {
  const def = ENEMIES[type];
  return {
    id: nextId++,
    type,
    x, y,
    hp: def.hp,
    maxHp: def.hp,
    intent: null, // {kind, tiles:[{x,y}], label} — what it will do next turn
    rooted: 0,    // turns a snare holds it
    slow: false,  // trolls and guardians move every other turn
    hitFlash: 0,  // turns left showing a hit marker
  };
}

const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Bresenham line of sight between two tiles (mountains and pines block). */
export function hasLos(region, x0, y0, x1, y1) {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (x !== x1 || y !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === x1 && y === y1) break;
    const t = tileAt(region, x, y);
    if (t === 'mountain' || t === 'pine' || t === 'rock') return false;
  }
  return true;
}

export function lineTiles(x0, y0, x1, y1) {
  const tiles = [];
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (x !== x1 || y !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    tiles.push({ x, y });
  }
  return tiles;
}

/** BFS distance field from a point over tiles `passable(x, y)` accepts. */
export function distanceField(passable, sx, sy) {
  const dist = new Map([[`${sx},${sy}`, 0]]);
  const queue = [{ x: sx, y: sy }];
  while (queue.length) {
    const { x, y } = queue.shift();
    const d = dist.get(`${x},${y}`);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny) || dist.has(`${nx},${ny}`) || !passable(nx, ny)) continue;
      dist.set(`${nx},${ny}`, d + 1);
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

/** One greedy step from `from` toward the lowest distance in the field. */
export function stepToward(field, from, occupied) {
  let best = null;
  let bestD = field.get(`${from.x},${from.y}`) ?? Infinity;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const nx = from.x + dx;
    const ny = from.y + dy;
    if (!inBounds(nx, ny) || occupied(nx, ny)) continue;
    const d = field.get(`${nx},${ny}`);
    if (d !== undefined && d < bestD) {
      bestD = d;
      best = { x: nx, y: ny };
    }
  }
  return best;
}

/**
 * Work out what an enemy will do on its next turn, given the player.
 * The returned intent is what the renderer paints and what the turn
 * engine executes — one source of truth for the telegraph.
 */
export function planIntent(enemy, player, region, confused) {
  if (confused || enemy.rooted > 0) return null;
  if ((enemy.cooldown ?? 0) > 0) return null; // still lumbering after a slam
  const dist = chebyshev(enemy, player);
  switch (enemy.type) {
    case 'troll': {
      if (dist > 2) return null;
      const tiles = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = enemy.x + dx;
          const y = enemy.y + dy;
          if (inBounds(x, y)) tiles.push({ x, y });
        }
      }
      return { kind: 'slam', tiles, label: 'TROLL slams the red zone next turn — get out of it!' };
    }
    case 'guardian': {
      if (dist > 2) return null;
      const tiles = [{ x: enemy.x, y: enemy.y }];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const x = enemy.x + dx;
        const y = enemy.y + dy;
        if (inBounds(x, y)) tiles.push({ x, y });
      }
      return { kind: 'slam', tiles, label: 'GUARDIAN slams its cross next turn — step off the arms!' };
    }
    case 'wolf': {
      const sameRow = enemy.y === player.y;
      const sameCol = enemy.x === player.x;
      const gap = manhattan(enemy, player);
      if ((sameRow || sameCol) && gap >= 2 && gap <= 3 && hasLos(region, enemy.x, enemy.y, player.x, player.y)) {
        const tx = player.x + Math.sign(enemy.x - player.x);
        const ty = player.y + Math.sign(enemy.y - player.y);
        return {
          kind: 'pounce',
          tiles: [{ x: tx, y: ty }],
          label: 'WOLF pounces to the ! tile next turn — sidestep, snare it, or strike first.',
        };
      }
      return null;
    }
    case 'cultist': {
      const gap = manhattan(enemy, player);
      if (gap >= 3 && gap <= 6 && hasLos(region, enemy.x, enemy.y, player.x, player.y)) {
        return {
          kind: 'aim',
          tiles: lineTiles(enemy.x, enemy.y, player.x, player.y),
          label: 'CULTIST aims down the dotted line — break the line or take 3.',
        };
      }
      return null;
    }
    case 'wraith': {
      if (dist === 1) {
        return {
          kind: 'drain',
          tiles: [{ x: player.x, y: player.y }],
          label: 'WRAITH drains you next turn if you stay beside it — move away!',
        };
      }
      return null;
    }
    case 'beast': {
      const sameRow = enemy.y === player.y;
      const sameCol = enemy.x === player.x;
      const gap = manhattan(enemy, player);
      if ((sameRow || sameCol) && gap >= 3 && gap <= 7 && hasLos(region, enemy.x, enemy.y, player.x, player.y)) {
        return {
          kind: 'charge',
          tiles: lineTiles(enemy.x, enemy.y, player.x, player.y),
          label: 'THE BEAST charges down the red lane next turn — leave the lane, snare it, or smoke!',
        };
      }
      return null;
    }
    default:
      return null;
  }
}

/** Which creatures a region holds, by region and quest. */
export function spawnForRegion(regionIndex, quest, rng, phase) {
  const list = [];
  const add = (type, n) => { for (let i = 0; i < n; i++) list.push(type); };
  if (regionIndex === 0) {
    return list; // Base Camp stays safe: home is home.
  }
  if (regionIndex === 5) add('bat', 3);
  else if (regionIndex === 1) add('wolf', 2);
  else if (regionIndex === 2) { add('wolf', 1); add('cultist', 1); }
  else if (regionIndex === 3) { add('wolf', 2); add('troll', 1); }
  else if (regionIndex === 4) { add('troll', 1); add('cultist', 1); }
  else if (regionIndex === 6) { add('wolf', 1); add('troll', 1); }
  else if (regionIndex === 7) { add('cultist', 2); }
  else if (regionIndex === 8) { add('troll', 1); add('cultist', 1); }
  if (regionIndex === quest.targetRegion) {
    if (quest.type === 'beast') list.push('beast');
    if (quest.type === 'relic') list.push('guardian');
    if (quest.type === 'curse') add('cultist', 1);
  }
  if (phase === 'return') add('wraith', 1);
  return rng.shuffle(list);
}
