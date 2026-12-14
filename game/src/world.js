// world.js — builds the nine connected regions of the pass from the seed,
// and later rebuilds them changed for the journey back.
// A region is a W x H grid of terrain keys plus the things standing on it:
// exits to its neighbours, pickups, traps, and (for the quest) the tablet,
// the shrine or the relic ledge. Generation always carves a walkable path
// from the region's heart to every exit and every placed thing, so no seed
// can wall the player out of the quest.

import { W, H, REGIONS } from './config.js';

const key = (x, y) => `${x},${y}`;

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < W && y < H;
}

function neighboursOf(index) {
  const me = REGIONS[index];
  const out = [];
  REGIONS.forEach((r, i) => {
    if (i === index) return;
    const dx = r.gx - me.gx;
    const dy = r.gy - me.gy;
    if (Math.abs(dx) + Math.abs(dy) === 1) {
      out.push({ to: i, dir: dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N' });
    }
  });
  return out;
}

function emptyRegion(index) {
  return {
    index,
    tiles: Array.from({ length: H }, () => Array(W).fill('floor')),
    exits: {}, // dir -> {x, y, to}
    items: new Map(), // "x,y" -> item id
    traps: new Set(), // "x,y" snares the player laid
    shrine: null, // {x, y, burning, burned}
    relicAt: null, // {x, y}
    changed: false,
  };
}

function set(region, x, y, tile) {
  if (inBounds(x, y)) region.tiles[y][x] = tile;
}

export function tileAt(region, x, y) {
  return inBounds(x, y) ? region.tiles[y][x] : 'mountain';
}

/** Carve an L-shaped walkable path so two points are always connected. */
function carvePath(region, x0, y0, x1, y1, rng) {
  let x = x0;
  let y = y0;
  const horizFirst = rng.chance(0.5);
  const stepX = () => { x += Math.sign(x1 - x); soften(region, x, y); };
  const stepY = () => { y += Math.sign(y1 - y); soften(region, x, y); };
  if (horizFirst) {
    while (x !== x1) stepX();
    while (y !== y1) stepY();
  } else {
    while (y !== y1) stepY();
    while (x !== x1) stepX();
  }
  soften(region, x1, y1);
}

// Turn a blocking tile on a carved path into plain ground (never exits).
function soften(region, x, y) {
  const t = tileAt(region, x, y);
  if (['mountain', 'pine', 'rock', 'water', 'cliff'].includes(t)) set(region, x, y, 'path');
}

function scatter(region, rng) {
  const weights = REGIONS[region.index].scatter;
  const kinds = Object.entries(weights);
  const total = kinds.reduce((s, [, w]) => s + w, 0);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (region.tiles[y][x] !== 'floor') continue;
      if (!rng.chance(0.30)) continue;
      let roll = rng.next() * total;
      for (const [kind, w] of kinds) {
        roll -= w;
        if (roll <= 0) {
          set(region, x, y, kind);
          break;
        }
      }
    }
  }
}

function buildRegion(index, rng, quest) {
  const region = emptyRegion(index);
  // Mountain rim.
  for (let x = 0; x < W; x++) { set(region, x, 0, 'mountain'); set(region, x, H - 1, 'mountain'); }
  for (let y = 0; y < H; y++) { set(region, 0, y, 'mountain'); set(region, W - 1, y, 'mountain'); }
  // Exits on the rim, toward each neighbouring region.
  for (const { to, dir } of neighboursOf(index)) {
    let x;
    let y;
    if (dir === 'N') { x = rng.range(8, W - 9); y = 0; }
    if (dir === 'S') { x = rng.range(8, W - 9); y = H - 1; }
    if (dir === 'W') { x = 0; y = rng.range(5, H - 6); }
    if (dir === 'E') { x = W - 1; y = rng.range(5, H - 6); }
    set(region, x, y, 'exit');
    region.exits[dir] = { x, y, to };
  }
  // Region character.
  if (index === 2) {
    // River Ford: a river down the middle, one plank bridge across.
    const riverX = rng.range(17, 21);
    const bridgeY = rng.range(7, H - 8);
    for (let y = 1; y < H - 1; y++) {
      set(region, riverX, y, 'water');
      set(region, riverX + 1, y, 'water');
    }
    set(region, riverX, bridgeY, 'bridge');
    set(region, riverX + 1, bridgeY, 'bridge');
    region.riverX = riverX;
    region.bridgeY = bridgeY;
  }
  scatter(region, rng);
  // The heart of the region and paths to every exit.
  const cx = Math.floor(W / 2);
  const cy = Math.floor(H / 2);
  set(region, cx, cy, 'floor');
  for (const exit of Object.values(region.exits)) {
    carvePath(region, cx, cy, exit.x, exit.y, rng);
    set(region, exit.x, exit.y, 'exit');
  }
  // Quest furniture.
  if (index === quest.tabletRegion) {
    const spot = openSpot(region, rng, 6);
    set(region, spot.x, spot.y, 'tablet');
    carvePath(region, cx, cy, spot.x, spot.y, rng);
    set(region, spot.x, spot.y, 'tablet');
  }
  if (index === quest.targetRegion && quest.type === 'curse') {
    const spot = openSpot(region, rng, 8);
    set(region, spot.x, spot.y, 'shrine');
    region.shrine = { x: spot.x, y: spot.y, burnTurns: 0, burned: false };
    carvePath(region, cx, cy, spot.x + 1, spot.y, rng);
    set(region, spot.x, spot.y, 'shrine');
  }
  if (index === quest.targetRegion && quest.type === 'relic') {
    // A ledge: the relic ringed by cliff faces, one face climbable by rope.
    const spot = openSpot(region, rng, 8);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        set(region, spot.x + dx, spot.y + dy, 'cliff');
      }
    }
    set(region, spot.x, spot.y, 'relic');
    region.relicAt = { x: spot.x, y: spot.y };
    carvePath(region, cx, cy, spot.x - 2, spot.y, rng);
  }
  if (index === 0) {
    // The way home: a beacon tile that only matters on the return leg.
    set(region, 4, H - 3, 'home');
    carvePath(region, cx, cy, 4, H - 3, rng);
    set(region, 4, H - 3, 'home');
    region.homeAt = { x: 4, y: H - 3 };
  }
  placeItems(region, rng, quest);
  return region;
}

function openSpot(region, rng, margin) {
  for (let tries = 0; tries < 200; tries++) {
    const x = rng.range(margin, W - 1 - margin);
    const y = rng.range(3, H - 4);
    if (region.tiles[y][x] === 'floor' || region.tiles[y][x] === 'path') return { x, y };
  }
  return { x: Math.floor(W / 2), y: Math.floor(H / 2) };
}

function dropItem(region, rng, id, margin = 4) {
  const spot = openSpot(region, rng, margin);
  region.items.set(key(spot.x, spot.y), id);
  carvePath(region, Math.floor(W / 2), Math.floor(H / 2), spot.x, spot.y, rng);
  if (!region.items.has(key(spot.x, spot.y))) region.items.set(key(spot.x, spot.y), id);
}

function placeItems(region, rng, quest) {
  const i = region.index;
  if (i === quest.gearRegion) dropItem(region, rng, quest.def.gearId, 6);
  if (i === 1) {
    dropItem(region, rng, 'bow');
    if (quest.def.gearId !== 'torch') dropItem(region, rng, 'torch');
  }
  if (i === 2) {
    // The rope waits by the ford: the way back will need it.
    const y = region.bridgeY ?? 10;
    const x = Math.max(2, (region.riverX ?? 18) - 3);
    set(region, x, y, 'floor');
    region.items.set(key(x, y), 'rope');
  }
  if (i === 3) dropItem(region, rng, 'crampons');
  // Consumables sprinkled through the pass. Draughts wait at fixed
  // waypoints so a careful traveller can always plan a heal.
  if ([1, 4, 7].includes(i) || rng.chance(0.55)) dropItem(region, rng, 'potion');
  if (i === 1 || rng.chance(0.7)) dropItem(region, rng, 'arrow');
  if (rng.chance(0.45)) dropItem(region, rng, 'smoke');
  if (rng.chance(0.45)) dropItem(region, rng, 'snare');
}

/** Build all nine regions for a run. */
export function buildWorld(rng, quest) {
  return REGIONS.map((_, i) => buildRegion(i, rng, quest));
}

/**
 * The pass, changed: once the quest is settled the mountain rearranges
 * itself for the walk home — rockslides fall, the ford bridge breaks,
 * snow and ice spread, and every region is marked changed. Paths to the
 * exits are re-carved so the way home is harder, never impossible.
 */
export function changePass(regions, rng) {
  for (const region of regions) {
    region.changed = true;
    // Rockslide: boulders fall across the region's heart.
    const cx = Math.floor(W / 2) + rng.range(-4, 4);
    const cy = Math.floor(H / 2) + rng.range(-3, 3);
    for (let n = 0; n < 9; n++) {
      const x = cx + rng.range(-4, 4);
      const y = cy + rng.range(-3, 3);
      const t = tileAt(region, x, y);
      if (t === 'floor' || t === 'path') set(region, x, y, 'rock');
    }
    // Snow settles: open ground in the high regions turns to ice.
    if (region.index >= 3) {
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          if (region.tiles[y][x] === 'floor' && rng.chance(0.14)) set(region, x, y, 'ice');
        }
      }
    }
    // The ford bridge breaks; the rope by the ford is the way across now.
    if (region.index === 2 && region.riverX !== undefined) {
      set(region, region.riverX, region.bridgeY, 'water');
      set(region, region.riverX + 1, region.bridgeY, 'water');
      if (![...region.items.values()].includes('rope')) {
        const x = Math.max(2, region.riverX - 3);
        set(region, x, region.bridgeY, 'floor');
        region.items.set(key(x, region.bridgeY), 'rope');
      }
    }
    // Keep the way home open: re-carve heart-to-exit paths.
    for (const exit of Object.values(region.exits)) {
      carvePath(region, Math.floor(W / 2), Math.floor(H / 2), exit.x, exit.y, rng);
      set(region, exit.x, exit.y, 'exit');
    }
    if (region.homeAt) {
      carvePath(region, Math.floor(W / 2), Math.floor(H / 2), region.homeAt.x, region.homeAt.y, rng);
      set(region, region.homeAt.x, region.homeAt.y, 'home');
    }
  }
}
