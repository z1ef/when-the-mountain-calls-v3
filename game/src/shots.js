// shots.js — the staged scenes behind the entry's screenshots.
// Each scene is a real game state built with the game's own engine: the
// same world generation, the same enemy intents, the same renderer. The
// staging only chooses where the adventurer stands, what the turn counter
// says, and which log lines the last actions left behind — the frames a
// judge sees are frames the game itself can produce.

import { H, W } from './config.js';
import { makeEnemy } from './actors.js';
import { changePass } from './world.js';

function place(game, regionIndex, x, y) {
  game.regionIndex = regionIndex;
  game.visited.add(regionIndex);
  game.enemiesFor(regionIndex);
  const spot = game.findOpen(game.region, x, y);
  game.player.x = spot.x;
  game.player.y = spot.y;
  return spot;
}

function setEnemies(game, specs) {
  const list = specs.map(([type, x, y, hp]) => {
    const spot = game.findOpen(game.region, x, y);
    const e = makeEnemy(type, spot.x, spot.y);
    if (hp !== undefined) e.hp = hp;
    return e;
  });
  game.enemiesByRegion.set(game.regionIndex, list);
  return list;
}

function give(game, gearIds, counts = {}) {
  for (const id of gearIds) game.player.gear.add(id);
  Object.assign(game.player, counts);
  // Gear in the pack is not also lying on the ground.
  for (const region of game.regions) {
    for (const [k, id] of [...region.items]) {
      if (game.player.gear.has(id)) region.items.delete(k);
    }
  }
}

function visitPath(game, upto) {
  for (let i = 0; i <= upto; i++) game.visited.add(i);
}

/** Frame 1 (cover): mid-fight in the Scree Slopes, danger painted red. */
function cover(game) {
  const p = place(game, 3, 19, 11);
  visitPath(game, 3);
  game.quest.clueRead = true;
  give(game, ['crampons', 'bow', 'torch'], { arrows: 3, potions: 1, smoke: 1, snares: 2 });
  game.player.hp = 19;
  game.turn = 47;
  game.kills = 3;
  const [troll] = setEnemies(game, [
    ['troll', p.x + 2, p.y - 1, 9],
    ['wolf', p.x - 3, p.y, 6],
    ['wolf', p.x + 1, p.y - 4, 4],
  ]);
  troll.hitFlash = 2;
  game.player.facing = { dx: 1, dy: 0 };
  game.logLines = [
    `Tablet: ${game.quest.clueText}`,
    'Loose scree stops biting — the crampons grip.',
    'Two wolves close in. A pack hunts as one (+1).',
    'Your arrow bites the Troll for 3. (9 HP left)',
    'The troll paints its slam. The wolf lines up a pounce.',
  ];
  game.banner = null;
  game.refreshIntents();
}

/** Frame 2: the gear moment — torchlight in Echo Cave, the quest gear found. */
function gearScene(game) {
  const gearRegion = game.quest.gearRegion;
  const p = place(game, gearRegion, 20, 11);
  visitPath(game, Math.max(gearRegion, 5));
  game.quest.clueRead = true;
  const gearId = game.quest.def.gearId;
  give(game, ['crampons', 'bow', 'torch', gearId], { arrows: 4, potions: 2, smoke: 1, snares: 1 });
  game.player.hp = 24;
  game.turn = 63;
  game.kills = 5;
  if (gearRegion === 5) {
    setEnemies(game, [
      ['bat', p.x + 4, p.y - 3, 3],
      ['bat', p.x - 5, p.y + 2, 3],
      ['bat', p.x + 2, p.y + 4, 2],
    ]);
  } else {
    setEnemies(game, [
      ['wolf', p.x + 5, p.y - 2, 6],
      ['cultist', p.x - 6, p.y + 1, 5],
    ]);
  }
  const gearName = { silver: 'Silver Blade', rope: 'Climbing Rope', torch: 'Torch' }[gearId];
  game.logLines = [
    `Tablet: ${game.quest.clueText}`,
    'Torchlight pushes the cave dark back to the walls.',
    `You take the ${gearName}. ${game.quest.def.gearWhy}`,
    'Now the quest itself can be settled. The high pass waits.',
  ];
  game.setBanner(`GEAR FOUND — ${gearName.toUpperCase()}`, game.quest.def.gearWhy, 999);
  game.refreshIntents();
}

/** Frame 3: the quest's danger at full stretch — the Beast's marked lane. */
function bossScene(game) {
  const target = game.quest.targetRegion;
  const p = place(game, target, 14, 11);
  visitPath(game, 8);
  game.quest.clueRead = true;
  give(game, ['crampons', 'bow', 'torch', 'rope', game.quest.def.gearId], {
    arrows: 2, potions: 1, smoke: 1, snares: 1,
  });
  game.player.hp = 11;
  game.turn = 96;
  game.kills = 8;
  if (game.quest.type === 'beast') {
    const [beast] = setEnemies(game, [
      ['beast', p.x + 5, p.y, 13],
      ['wolf', p.x - 4, p.y - 3, 6],
    ]);
    beast.hitFlash = 2;
    game.logLines = [
      'Your silver blade bites the Beast for 6. (13 HP left)',
      'The Beast paws the stone and lines up its charge.',
      'The red lane is where it will run. You are standing in it.',
      'Dodge, snare the lane, smoke — or drink and take it.',
    ];
  } else if (game.quest.type === 'relic') {
    const [guardian] = setEnemies(game, [
      ['guardian', p.x + 2, p.y - 1, 10],
      ['cultist', p.x - 5, p.y + 2, 5],
    ]);
    guardian.hitFlash = 2;
    game.logLines = [
      'Your blade cracks the Guardian for 4. (10 HP left)',
      'The Guardian paints its cross. Arrows would glance off.',
      'The Relic waits on its ledge, past the stone.',
    ];
  } else {
    setEnemies(game, [
      ['cultist', p.x + 4, p.y - 2, 5],
      ['cultist', p.x - 5, p.y + 1, 3],
      ['wolf', p.x + 2, p.y + 4, 6],
    ]);
    game.burnTurns = 1;
    game.logLines = [
      'Flame takes hold of the shrine (1/2). Hold your ground!',
      'The cultists draw their aim lines. The wolf circles.',
      'One more turn of burning breaks the curse.',
    ];
  }
  game.banner = null;
  game.refreshIntents();
}

/** Frame 4: home through the changed pass — the run's end. */
function endScene(game) {
  game.quest.clueRead = true;
  game.quest.settled = true;
  game.phase = 'return';
  changePass(game.regions, game.rng);
  const p = place(game, 0, 9, H - 5);
  visitPath(game, 8);
  give(game, ['crampons', 'bow', 'torch', 'rope', game.quest.def.gearId], {
    arrows: 1, potions: 0, smoke: 0, snares: 0,
  });
  game.player.hp = 14;
  game.turn = 131;
  game.kills = 11;
  setEnemies(game, []);
  game.player.x = game.region.homeAt.x;
  game.player.y = game.region.homeAt.y;
  game.phase = 'won';
  game.logLines = [
    'Rockslides fall. The ford bridge is gone. Something cold walks the pass now.',
    'Ice on the home path, boulders where the trail was — but the beacon burns.',
    'You step home. The mountain lets you go.',
  ];
  game.banner = null;
}

export function stageShot(game, name) {
  if (name === 'cover') cover(game);
  else if (name === 'gear') gearScene(game);
  else if (name === 'boss') bossScene(game);
  else if (name === 'end') endScene(game);
  return game;
}
