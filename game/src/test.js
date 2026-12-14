// test.js — a self-test bot, run only with ?test=1.
// It plays the real engine with no cheats: pathfinds to the tablet, the
// gear and the quest, fights what blocks it, respects telegraphed danger,
// and walks the changed pass home. If the bot can finish a seed, the seed
// is finishable; the result is written into the page for headless checks.

import { Game } from './game.js';
import { REGIONS } from './config.js';
import { distanceField, stepToward, hasLos } from './actors.js';
import { tileAt } from './world.js';

const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

function regionPath(game, toRegion) {
  // BFS over the 3x3 region graph.
  const prev = new Map([[game.regionIndex, null]]);
  const queue = [game.regionIndex];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === toRegion) break;
    for (const exit of Object.values(game.regions[cur].exits)) {
      if (!prev.has(exit.to)) {
        prev.set(exit.to, cur);
        queue.push(exit.to);
      }
    }
  }
  if (!prev.has(toRegion)) return null;
  const path = [];
  let cur = toRegion;
  while (cur !== null && cur !== game.regionIndex) {
    path.unshift(cur);
    cur = prev.get(cur);
  }
  return path;
}

function stepTowardTile(game, tx, ty) {
  const p = game.player;
  // Weighted Dijkstra from the target: painted danger and a big foe's
  // reach cost extra, so the bot routes around them instead of through.
  const penalty = new Map();
  const addPenalty = (x, y, n) => penalty.set(`${x},${y}`, (penalty.get(`${x},${y}`) ?? 0) + n);
  for (const e of game.enemies) {
    if (e.intent) for (const t of e.intent.tiles) addPenalty(t.x, t.y, 8);
    if (['troll', 'guardian', 'beast'].includes(e.type)) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) addPenalty(e.x + dx, e.y + dy, 4);
      }
    }
  }
  penalty.delete(`${tx},${ty}`);
  const passable = (x, y) => (game.playerPassable(x, y) && tileAt(game.region, x, y) !== 'exit') || (x === tx && y === ty);
  const dist = new Map([[`${tx},${ty}`, 0]]);
  const queue = [{ x: tx, y: ty, d: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.d - b.d);
    const cur = queue.shift();
    if (cur.d > (dist.get(`${cur.x},${cur.y}`) ?? Infinity)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!passable(nx, ny)) continue;
      const nd = cur.d + 1 + (penalty.get(`${nx},${ny}`) ?? 0);
      if (nd < (dist.get(`${nx},${ny}`) ?? Infinity)) {
        dist.set(`${nx},${ny}`, nd);
        queue.push({ x: nx, y: ny, d: nd });
      }
    }
  }
  const step = stepToward(dist, p, () => false);
  if (step) return { type: 'move', dx: step.x - p.x, dy: step.y - p.y };
  return null;
}

function dangerKinds(game) {
  const p = game.player;
  const kinds = new Set();
  for (const e of game.enemies) {
    if (e.intent?.tiles.some((t) => t.x === p.x && t.y === p.y)) kinds.add(e.intent.kind);
  }
  return kinds;
}

function shootable(game) {
  const p = game.player;
  if (!p.gear.has('bow') || p.arrows <= 0) return null;
  return game.enemies
    .filter((e) => e.type !== 'guardian' && Math.abs(e.x - p.x) + Math.abs(e.y - p.y) <= 7 && hasLos(game.region, p.x, p.y, e.x, e.y))
    .sort((a, b) => (Math.abs(a.x - p.x) + Math.abs(a.y - p.y)) - (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)))[0] ?? null;
}

function goTo(game, regionIndex, tx, ty) {
  if (game.regionIndex !== regionIndex) {
    const path = regionPath(game, regionIndex);
    if (!path || !path.length) return { type: 'wait' };
    const nextRegion = path[0];
    const exit = Object.values(game.region.exits).find((e) => e.to === nextRegion);
    return stepTowardTile(game, exit.x, exit.y) ?? { type: 'wait' };
  }
  return stepTowardTile(game, tx, ty) ?? { type: 'wait' };
}

function findTile(game, regionIndex, tile) {
  const region = game.regions[regionIndex];
  for (let y = 0; y < region.tiles.length; y++) {
    for (let x = 0; x < region.tiles[y].length; x++) {
      if (region.tiles[y][x] === tile) return { x, y };
    }
  }
  return null;
}

function findItem(game, regionIndex, id) {
  for (const [k, v] of game.regions[regionIndex].items) {
    if (v === id) {
      const [x, y] = k.split(',').map(Number);
      return { x, y };
    }
  }
  return null;
}

function inDanger(game) {
  const p = game.player;
  return game.enemies.some((e) => e.intent?.tiles.some((t) => t.x === p.x && t.y === p.y));
}

function dodge(game) {
  const p = game.player;
  const danger = new Set();
  for (const e of game.enemies) {
    if (e.intent) for (const t of e.intent.tiles) danger.add(`${t.x},${t.y}`);
  }
  // Sidestep toward the threat, not away from the fight: the safe tile
  // nearest the foe that painted the danger.
  const threat = game.enemies
    .filter((e) => e.intent)
    .sort((a, b) => chebyshev(a, p) - chebyshev(b, p))[0] ?? game.enemies[0];
  const options = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
    .map(([dx, dy]) => ({ dx, dy, x: p.x + dx, y: p.y + dy }))
    .filter(({ x, y }) => game.playerPassable(x, y) && !game.enemyAt(x, y) && !danger.has(`${x},${y}`));
  if (!options.length) return null;
  if (threat) {
    // A drain is escaped by distance; other telegraphs by sidestepping close.
    const draining = game.enemies.some((e) => e.intent?.kind === 'drain');
    options.sort((a, b) => draining
      ? chebyshev(b, threat) - chebyshev(a, threat)
      : chebyshev(a, threat) - chebyshev(b, threat));
  }
  const { dx, dy } = options[0];
  return { type: 'move', dx, dy };
}

export function runBot(seed, maxTurns = 4000) {
  const game = new Game(seed);
  const quest = game.quest;
  let turns = 0;
  const history = [];
  while (game.phase !== 'won' && game.phase !== 'dead' && turns < maxTurns) {
    turns++;
    const p = game.player;
    history.push(`${game.regionIndex}:${p.x},${p.y}`);
    if (history.length > 16) history.shift();
    const stalled = history.filter((h) => h === history[history.length - 1]).length >= 4;
    const shrine = game.regions[quest.targetRegion].shrine;
    const cultistWatching = game.enemies.some(
      (e) => e.type === 'cultist' && hasLos(game.region, e.x, e.y, p.x, p.y),
    );
    const burning = quest.type === 'curse' && shrine && game.regionIndex === quest.targetRegion
      && chebyshev(p, shrine) === 1 && p.gear.has('torch') && !shrine.burned
      && (game.burnTurns >= 1 || !cultistWatching);
    // Survival first (but finish a burn that is one turn from done).
    if ((p.hp <= 16 || (game.phase === 'return' && p.hp < 24)) && p.potions > 0 && !(burning && game.burnTurns >= 1 && p.hp > 6)) {
      game.act({ type: 'potion' });
      continue;
    }
    // Smoke the shrine guard before starting a burn under their eyes.
    if (quest.type === 'curse' && shrine && game.regionIndex === quest.targetRegion
      && chebyshev(p, shrine) === 1 && p.gear.has('torch') && !shrine.burned
      && cultistWatching && p.smoke > 0 && game.burnTurns === 0) {
      game.act({ type: 'smoke' });
      continue;
    }
    // Hold the burn: only heavy telegraphs move the bot off the shrine.
    if (burning) {
      const kinds = dangerKinds(game);
      const heavy = kinds.has('slam') || kinds.has('charge') || kinds.has('pounce');
      if (!heavy) { game.act({ type: 'burn' }); continue; }
    }
    const adjacent = game.enemies.filter((e) => chebyshev(e, p) === 1);
    const beast = game.enemies.find((e) => e.type === 'beast');
    if (inDanger(game)) {
      const kinds = dangerKinds(game);
      const target = shootable(game);
      if (kinds.has('aim') && kinds.size === 1 && target) { game.act({ type: 'shoot' }); continue; }
      // No shot available: advance on the cultist, off its line, instead
      // of dancing at the edge of its range forever.
      if (kinds.has('aim') && kinds.size === 1 && p.hp > 12) {
        const aimer = game.enemies.find((e) => e.intent?.kind === 'aim');
        if (aimer) {
          const advance = stepTowardTile(game, aimer.x, aimer.y);
          if (advance) { game.act(advance); continue; }
        }
      }
      // Beside a slammer with a snare in hand: lay it, take the slam,
      // step out — it lumbers onto the snare and loses its next telegraph.
      const slammer = game.enemies.find(
        (e) => e.intent?.kind === 'slam' && chebyshev(e, p) === 1,
      );
      if (slammer && slammer.hp <= 4) {
        game.act({ type: 'move', dx: slammer.x - p.x, dy: slammer.y - p.y });
        continue;
      }
      if (slammer && p.snares > 0 && p.hp > 10 && slammer.rooted === 0) {
        game.act({ type: 'snare' });
        continue;
      }
      const d = dodge(game);
      if (d) { game.act(d); continue; }
      if (p.smoke > 0) { game.act({ type: 'smoke' }); continue; }
    }
    // Fight what is beside us (the Beast above all) — but kite the big
    // ones when hurt: snare, step back, and let the bow work.
    const bigAdjacent = adjacent.find((e) => ['troll', 'guardian', 'beast'].includes(e.type));
    if (bigAdjacent && p.snares > 0 && bigAdjacent.rooted === 0 && p.hp < 24) {
      game.act({ type: 'snare' });
      continue;
    }
    if (bigAdjacent && p.hp < 18 && p.arrows > 0 && bigAdjacent.type !== 'guardian') {
      const away = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
        .map(([dx, dy]) => ({ dx, dy, d: chebyshev({ x: p.x + dx, y: p.y + dy }, bigAdjacent) }))
        .filter(({ dx, dy }) => game.playerPassable(p.x + dx, p.y + dy) && !game.enemyAt(p.x + dx, p.y + dy))
        .sort((a, b) => b.d - a.d)[0];
      if (away) { game.act({ type: 'move', dx: away.dx, dy: away.dy }); continue; }
    }
    if (beast && chebyshev(beast, p) === 1) {
      game.act({ type: 'move', dx: beast.x - p.x, dy: beast.y - p.y });
      continue;
    }
    if (adjacent.length && !(game.phase === 'return' && p.hp < 14)) {
      const foe = adjacent.sort((a, b) => a.hp - b.hp)[0];
      game.act({ type: 'move', dx: foe.x - p.x, dy: foe.y - p.y });
      continue;
    }
    // Shoot telegraphing or ranged foes before they close in.
    const target = shootable(game);
    if (target && (target.intent || target.type === 'cultist' || target.type === 'beast' || stalled
      || (p.arrows >= 2 && chebyshev(target, p) <= 5))) {
      game.act({ type: 'shoot' });
      continue;
    }
    // A big foe is close but rocks break the shot: step to a firing angle.
    const bigNear = game.enemies.find(
      (e) => ['troll', 'beast'].includes(e.type) && chebyshev(e, p) <= 4 && chebyshev(e, p) >= 2,
    );
    if (bigNear && p.arrows > 0 && p.gear.has('bow')) {
      const angle = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
        .map(([dx, dy]) => ({ dx, dy, x: p.x + dx, y: p.y + dy }))
        .find(({ x, y }) => game.playerPassable(x, y) && !game.enemyAt(x, y)
          && chebyshev({ x, y }, bigNear) >= 2 && hasLos(game.region, x, y, bigNear.x, bigNear.y));
      if (angle) { game.act({ type: 'move', dx: angle.dx, dy: angle.dy }); continue; }
      const closing = stepTowardTile(game, bigNear.x, bigNear.y);
      if (closing) { game.act(closing); continue; }
    }
    // Top up health from a draught lying in this region — unless a big
    // foe is standing over it.
    if (p.hp < 24) {
      const draught = findItem(game, game.regionIndex, 'potion');
      const guarded = draught && game.enemies.some(
        (e) => ['troll', 'guardian', 'beast'].includes(e.type) && chebyshev(e, draught) <= 1,
      );
      if (draught && !guarded) { game.act(stepTowardTile(game, draught.x, draught.y) ?? { type: 'wait' }); continue; }
    }
    if (stalled) {
      const options = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
        .filter(([dx, dy]) => game.playerPassable(p.x + dx, p.y + dy));
      if (options.length) {
        const [dx, dy] = options[game.rng.int(options.length)];
        game.act({ type: 'move', dx, dy });
        continue;
      }
    }
    // Objectives, in order.
    if (!quest.clueRead) {
      const tablet = findTile(game, quest.tabletRegion, 'tablet');
      if (tablet) { game.act(goTo(game, quest.tabletRegion, tablet.x, tablet.y)); continue; }
    }
    // Arm up in the low pass before chasing the quest gear.
    let arming = null;
    for (const [gearId, region] of [['bow', 1], ['torch', 1], ['rope', 2], ['crampons', 3]]) {
      if (!p.gear.has(gearId)) {
        const spot = findItem(game, region, gearId);
        if (spot) { arming = goTo(game, region, spot.x, spot.y); break; }
      }
    }
    if (arming) { game.act(arming); continue; }
    if (!p.gear.has(quest.def.gearId)) {
      const spot = findItem(game, quest.gearRegion, quest.def.gearId)
        ?? findItem(game, game.regionIndex, quest.def.gearId);
      if (spot) {
        const region = findItem(game, quest.gearRegion, quest.def.gearId) ? quest.gearRegion : game.regionIndex;
        game.act(goTo(game, region, spot.x, spot.y));
        continue;
      }
    }
    if (!quest.settled) {
      if (quest.type === 'beast') {
        if (game.regionIndex === quest.targetRegion && beast) {
          if (p.gear.has('bow') && p.arrows > 0 && chebyshev(beast, p) > 2) {
            const before = beast.hp;
            game.act({ type: 'shoot' });
            if (beast.hp < before) continue;
          }
          game.act(stepTowardTile(game, beast.x, beast.y) ?? { type: 'wait' });
          continue;
        }
        game.act(goTo(game, quest.targetRegion, 20, 11));
        continue;
      }
      if (quest.type === 'relic') {
        const relic = findTile(game, quest.targetRegion, 'relic');
        if (relic) { game.act(goTo(game, quest.targetRegion, relic.x, relic.y)); continue; }
      }
      if (quest.type === 'curse') {
        const shrine = game.regions[quest.targetRegion].shrine;
        if (shrine) {
          if (game.regionIndex === quest.targetRegion && chebyshev(p, shrine) === 1) {
            game.act({ type: 'burn' });
            continue;
          }
          // Approach from whichever shrine-side tile is nearest and safe.
          let approach = { x: shrine.x + 1, y: shrine.y };
          if (game.regionIndex === quest.targetRegion) {
            const danger = new Set();
            for (const e of game.enemies) {
              if (e.intent) for (const t of e.intent.tiles) danger.add(`${t.x},${t.y}`);
            }
            const candidates = [];
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
              const cx = shrine.x + dx;
              const cy = shrine.y + dy;
              if (game.playerPassable(cx, cy) && !game.enemyAt(cx, cy)) {
                candidates.push({ x: cx, y: cy, safe: !danger.has(`${cx},${cy}`) });
              }
            }
            candidates.sort((a, b) => (b.safe - a.safe)
              || (Math.abs(a.x - p.x) + Math.abs(a.y - p.y)) - (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)));
            if (candidates.length) approach = candidates[0];
          }
          game.act(goTo(game, quest.targetRegion, approach.x, approach.y));
          continue;
        }
      }
    }
    if (quest.settled) {
      const home = game.regions[0].homeAt;
      // Grab the rope on the way back if the ford needs it.
      if (!p.gear.has('rope')) {
        const rope = findItem(game, 2, 'rope');
        if (rope && game.regionIndex >= 2) { game.act(goTo(game, 2, rope.x, rope.y)); continue; }
      }
      game.act(goTo(game, 0, home.x, home.y));
      continue;
    }
    game.act({ type: 'wait' });
  }
  return {
    seed,
    quest: quest.type,
    target: REGIONS[quest.targetRegion].name,
    outcome: game.phase,
    turns: game.turn,
    kills: game.kills,
    hp: game.player.hp,
    clueRead: quest.clueRead,
    settled: quest.settled,
    region: REGIONS[game.regionIndex].name,
  };
}

export function runSelfTest(seeds) {
  return seeds.map((seed) => runBot(seed));
}
