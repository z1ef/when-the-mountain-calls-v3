// game.js — the turn engine. One keyboard turn at a time:
// the player acts, telegraphed intents land, creatures move and strike,
// then new intents are painted for the next decision. This module is pure
// logic — no DOM, no canvas — so the same engine runs in the browser, in
// the staged screenshots, and in the self-test bot.

import { W, H, REGIONS, TERRAIN, PLAYER } from './config.js';
import { makeRng } from './random.js';
import { buildWorld, changePass, tileAt, inBounds } from './world.js';
import { makeQuest } from './quest.js';
import { ENEMIES, makeEnemy, planIntent, hasLos, distanceField, stepToward, spawnForRegion } from './actors.js';
import { GEAR, CONSUMABLES, isGear } from './gear.js';

const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const key = (x, y) => `${x},${y}`;
const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export class Game {
  constructor(seed) {
    this.seed = seed;
    this.rng = makeRng(seed);
    const seedNumber = typeof seed === 'number' ? seed : [...String(seed)].reduce((s, c) => s + c.charCodeAt(0), 0);
    this.quest = makeQuest(this.rng, seedNumber);
    this.regions = buildWorld(this.rng, this.quest);
    this.regionIndex = 0;
    this.visited = new Set([0]);
    this.enemiesByRegion = new Map();
    this.turn = 0;
    this.kills = 0;
    this.phase = 'out'; // out -> return -> won | dead
    this.logLines = [];
    this.banner = null;
    this.smokeTurns = 0;
    this.burnTurns = 0;
    this.player = {
      x: 8, y: H - 5,
      hp: PLAYER.hp, maxHp: PLAYER.hp,
      gear: new Set(),
      arrows: PLAYER.startArrows,
      potions: PLAYER.startPotions,
      smoke: PLAYER.startSmoke,
      snares: PLAYER.startSnares,
      facing: { dx: 1, dy: 0 },
    };
    const start = this.findOpen(this.region, 8, H - 5);
    this.player.x = start.x;
    this.player.y = start.y;
    this.enemiesFor(0);
    this.log(`Seed ${seed} — ${this.quest.def.intro}`);
    this.log('A clue tablet (A) stands somewhere in the low pass. Rumours point elsewhere.');
    this.log('Move with arrows / WASD. Red marks are danger next turn. Press ? for help.');
    this.setBanner(this.quest.def.title, this.quest.def.intro, 6);
    this.refreshIntents();
  }

  get region() {
    return this.regions[this.regionIndex];
  }

  get enemies() {
    return this.enemiesByRegion.get(this.regionIndex) ?? [];
  }

  log(text) {
    this.logLines.push(text);
    if (this.logLines.length > 40) this.logLines.shift();
  }

  setBanner(title, sub, turns = 4) {
    this.banner = { title, sub, untilTurn: this.turn + turns };
  }

  // ---- tiles ------------------------------------------------------------

  playerPassable(x, y) {
    if (!inBounds(x, y)) return false;
    const t = tileAt(this.region, x, y);
    if (TERRAIN[t].walk) return true;
    if (t === 'water' && this.player.gear.has('rope')) return true;
    if (t === 'cliff' && this.player.gear.has('rope')) return true;
    return false;
  }

  enemyPassable(region, x, y) {
    if (!inBounds(x, y)) return false;
    const t = tileAt(region, x, y);
    return TERRAIN[t].walk && t !== 'exit' && t !== 'home';
  }

  enemyAt(x, y) {
    return this.enemies.find((e) => e.x === x && e.y === y) ?? null;
  }

  findOpen(region, nearX, nearY) {
    for (let r = 0; r < Math.max(W, H); r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = nearX + dx;
          const y = nearY + dy;
          if (inBounds(x, y) && TERRAIN[tileAt(region, x, y)].walk && !this.enemyAt(x, y)) return { x, y };
        }
      }
    }
    return { x: nearX, y: nearY };
  }

  // ---- spawning -----------------------------------------------------------

  enemiesFor(regionIndex) {
    if (!this.enemiesByRegion.has(regionIndex)) {
      const region = this.regions[regionIndex];
      const types = spawnForRegion(regionIndex, this.quest, this.rng, this.phase === 'return' ? 'return' : 'out');
      const list = [];
      for (const type of types) {
        const spot = this.spawnSpot(region, list);
        if (spot) list.push(makeEnemy(type, spot.x, spot.y));
      }
      // The Beast keeps its den in the region's far corner.
      if (regionIndex === this.quest.targetRegion && this.quest.type === 'beast') {
        const beast = list.find((e) => e.type === 'beast');
        if (beast) {
          const den = this.findOpen(region, W - 6, 4);
          beast.x = den.x;
          beast.y = den.y;
        }
      }
      if (regionIndex === this.quest.targetRegion && this.quest.type === 'relic' && region.relicAt) {
        const guardian = list.find((e) => e.type === 'guardian');
        if (guardian) {
          const post = this.findOpen(region, region.relicAt.x - 3, region.relicAt.y);
          guardian.x = post.x;
          guardian.y = post.y;
        }
      }
      this.enemiesByRegion.set(regionIndex, list);
    }
    return this.enemiesByRegion.get(regionIndex);
  }

  spawnSpot(region, placed) {
    // A creature must be able to reach the region's heart, or it would
    // stand in a rock pocket forever, hunting nothing.
    const reach = distanceField(
      (x, y) => this.enemyPassable(region, x, y),
      Math.floor(W / 2), Math.floor(H / 2),
    );
    for (let tries = 0; tries < 120; tries++) {
      const x = this.rng.range(2, W - 3);
      const y = this.rng.range(2, H - 3);
      if (!this.enemyPassable(region, x, y)) continue;
      if (!reach.has(key(x, y))) continue;
      if (region.index === this.regionIndex && chebyshev({ x, y }, this.player) < 8) continue;
      if (placed.some((e) => e.x === x && e.y === y)) continue;
      return { x, y };
    }
    return null;
  }

  // ---- player actions -----------------------------------------------------

  /** Run one player action. Returns true when a turn was spent. */
  act(action) {
    if (this.phase === 'won' || this.phase === 'dead') return false;
    let spent = false;
    switch (action.type) {
      case 'move': spent = this.movePlayer(action.dx, action.dy); break;
      case 'shoot': spent = this.shoot(); break;
      case 'snare': spent = this.laySnare(); break;
      case 'smoke': spent = this.throwSmoke(); break;
      case 'potion': spent = this.drinkPotion(); break;
      case 'burn': spent = this.burnShrine(); break;
      case 'wait': spent = true; this.log('You hold still and watch the pass.'); break;
      default: return false;
    }
    if (!spent) return false;
    if (action.type !== 'burn') this.burnTurns = 0;
    this.enemyPhase();
    this.turn++;
    if (this.smokeTurns > 0) this.smokeTurns--;
    for (const e of this.enemies) if (e.hitFlash > 0) e.hitFlash--;
    this.refreshIntents();
    return true;
  }

  movePlayer(dx, dy) {
    const p = this.player;
    p.facing = { dx, dy };
    const nx = p.x + dx;
    const ny = p.y + dy;
    const foe = this.enemyAt(nx, ny);
    if (foe) {
      this.melee(foe);
      return true;
    }
    if (!this.playerPassable(nx, ny)) {
      const t = tileAt(this.region, nx, ny);
      if (t === 'water') this.log('The river is too deep here. A rope would get you across.');
      else if (t === 'cliff') this.log('A cliff face. You would need a rope to climb it.');
      else if (t === 'shrine') this.log(this.player.gear.has('torch')
        ? 'The cursed shrine. Stand beside it and press b to burn it — hold 2 turns.'
        : 'The cursed shrine. Its curse feeds on darkness; you need open flame.');
      return false;
    }
    p.x = nx;
    p.y = ny;
    this.afterStep(dx, dy);
    return true;
  }

  afterStep(dx, dy) {
    const p = this.player;
    const region = this.region;
    const t = tileAt(region, p.x, p.y);
    if (t === 'exit') {
      this.crossExit();
      return;
    }
    if (t === 'scree' && !p.gear.has('crampons')) {
      this.hurtPlayer(1, 'Loose scree cuts your boots (-1). Crampons would grip here.');
    }
    if (t === 'ice' && !p.gear.has('crampons')) {
      const sx = p.x + dx;
      const sy = p.y + dy;
      if (this.playerPassable(sx, sy) && !this.enemyAt(sx, sy) && tileAt(region, sx, sy) !== 'exit') {
        p.x = sx;
        p.y = sy;
        this.log('The ice slides you a step further. Crampons would hold.');
        this.afterStep(0, 0);
        return;
      }
    }
    if (t === 'tablet' && !this.quest.clueRead) {
      this.quest.clueRead = true;
      this.log(`Tablet: ${this.quest.clueText}`);
      this.setBanner('CLUE FOUND', this.quest.clueText, 6);
    }
    if (t === 'home') {
      if (this.phase === 'return') {
        this.phase = 'won';
        this.setBanner('QUEST COMPLETE', 'You crossed back through the changed pass.', 999);
        this.log('You step home. The mountain lets you go.');
        return;
      }
      this.log('The way home. It will matter once the quest is settled.');
    }
    if (t === 'relic' && this.quest.type === 'relic' && !this.quest.settled) {
      this.settleQuest('You lift the Sun Relic from its ledge.');
      return;
    }
    const itemId = region.items.get(key(p.x, p.y));
    if (itemId) {
      region.items.delete(key(p.x, p.y));
      this.takeItem(itemId);
    }
    if (region.shrine && !region.shrine.burned && chebyshev(p, region.shrine) === 1) {
      this.log(this.player.gear.has('torch')
        ? 'Beside the shrine. Press b to burn it — hold your ground 2 turns.'
        : 'Beside the shrine, but you carry no flame.');
    }
  }

  takeItem(id) {
    const p = this.player;
    if (isGear(id)) {
      p.gear.add(id);
      this.log(`You take the ${GEAR[id].name}. ${GEAR[id].effect}`);
      this.setBanner(`GEAR FOUND — ${GEAR[id].name.toUpperCase()}`, GEAR[id].effect, 5);
    } else if (id === 'arrow') {
      p.arrows += 3;
      this.log('You gather 3 arrows.');
    } else if (id === 'potion') {
      p.potions++;
      this.log('You take a Healing Draught (q to drink).');
    } else if (id === 'smoke') {
      p.smoke++;
      this.log('You take a Smoke Bomb (t to throw).');
    } else if (id === 'snare') {
      p.snares++;
      this.log('You take a Snare Kit (x to lay).');
    }
  }

  crossExit() {
    const region = this.region;
    const exit = Object.entries(region.exits).find(([, e]) => e.x === this.player.x && e.y === this.player.y);
    if (!exit) return;
    const [dir, e] = exit;
    const dest = this.regions[e.to];
    const backDir = { N: 'S', S: 'N', E: 'W', W: 'E' }[dir];
    const back = dest.exits[backDir];
    this.regionIndex = e.to;
    this.visited.add(e.to);
    this.enemiesFor(e.to);
    const inward = { N: [0, 1], S: [0, -1], E: [-1, 0], W: [1, 0] }[backDir];
    let spot = this.findOpen(dest, back.x + inward[0], back.y + inward[1]);
    // Never strand the traveller in a pocket whose only way out is the
    // exit tile itself: the landing spot must reach the region's heart
    // without stepping on a pass.
    const reach = distanceField(
      (x, y) => this.playerPassable(x, y) && tileAt(dest, x, y) !== 'exit',
      Math.floor(W / 2), Math.floor(H / 2),
    );
    if (!reach.has(key(spot.x, spot.y))) spot = this.findOpen(dest, Math.floor(W / 2), Math.floor(H / 2));
    this.player.x = spot.x;
    this.player.y = spot.y;
    this.log(`You cross into ${REGIONS[e.to].name} (region ${e.to + 1}/9).`);
    this.setBanner(`${REGIONS[e.to].name.toUpperCase()} — REGION ${e.to + 1}/9`,
      this.phase === 'return' ? 'The changed pass. Base Camp lies south-west.' : this.quest.def.title, 3);
  }

  melee(foe) {
    const p = this.player;
    let dmg = PLAYER.melee;
    if (p.gear.has('silver')) dmg = foe.type === 'beast' ? PLAYER.silverVsBeast : PLAYER.silverMelee;
    if (foe.type === 'beast' && !p.gear.has('silver')) dmg = 1;
    this.damageEnemy(foe, dmg, foe.type === 'beast' && !p.gear.has('silver')
      ? 'Your steel barely scratches the Beast (1). Silver would cut it.'
      : `You strike the ${ENEMIES[foe.type].name} for ${dmg}.`);
  }

  shoot() {
    const p = this.player;
    if (!p.gear.has('bow')) { this.log('You carry no bow.'); return false; }
    if (p.arrows <= 0) { this.log('No arrows left.'); return false; }
    const targets = this.enemies
      .filter((e) => manhattan(e, p) <= PLAYER.bowRange + 1 && hasLos(this.region, p.x, p.y, e.x, e.y))
      .sort((a, b) => manhattan(a, p) - manhattan(b, p));
    if (!targets.length) { this.log('No foe in sight to shoot.'); return false; }
    const foe = targets[0];
    p.arrows--;
    if (foe.type === 'guardian') {
      foe.hitFlash = 2;
      this.log('Your arrow glances off the Guardian\'s stone hide (0).');
      return true;
    }
    const dmg = foe.type === 'beast' ? 2 : PLAYER.bow;
    this.damageEnemy(foe, dmg, `Your arrow bites the ${ENEMIES[foe.type].name} for ${dmg}.`);
    return true;
  }

  laySnare() {
    const p = this.player;
    if (p.snares <= 0) { this.log('No snare kits left.'); return false; }
    let tx = p.x + p.facing.dx;
    let ty = p.y + p.facing.dy;
    if (!this.enemyPassable(this.region, tx, ty) || this.enemyAt(tx, ty)) { tx = p.x; ty = p.y; }
    this.region.traps.add(key(tx, ty));
    p.snares--;
    this.log('You lay a snare. Whatever steps there takes 5 and is held.');
    return true;
  }

  throwSmoke() {
    const p = this.player;
    if (p.smoke <= 0) { this.log('No smoke bombs left.'); return false; }
    p.smoke--;
    this.smokeTurns = 3;
    for (const e of this.enemies) e.intent = null;
    this.log('Smoke billows out. For 3 turns nothing can aim, pounce or charge.');
    return true;
  }

  drinkPotion() {
    const p = this.player;
    if (p.potions <= 0) { this.log('No draughts left.'); return false; }
    if (p.hp >= p.maxHp) { this.log('You are unhurt; save the draught.'); return false; }
    p.potions--;
    p.hp = Math.min(p.maxHp, p.hp + PLAYER.potionHeal);
    this.log(`You drink. Wounds close (+${PLAYER.potionHeal}).`);
    return true;
  }

  burnShrine() {
    const region = this.region;
    if (!region.shrine || region.shrine.burned) { this.log('Nothing here to burn.'); return false; }
    if (!this.player.gear.has('torch')) { this.log('You carry no flame. The curse feeds on darkness.'); return false; }
    if (chebyshev(this.player, region.shrine) !== 1) { this.log('Stand beside the shrine to burn it.'); return false; }
    this.burnTurns++;
    if (this.burnTurns >= 2) {
      region.shrine.burned = true;
      this.settleQuest('The shrine catches and burns clean.');
    } else {
      this.log('Flame takes hold of the shrine (1/2). Hold your ground one more turn!');
    }
    return true;
  }

  damageEnemy(foe, dmg, line) {
    foe.hp -= dmg;
    foe.hitFlash = 2;
    if (foe.hp <= 0) {
      this.enemiesByRegion.set(this.regionIndex, this.enemies.filter((e) => e !== foe));
      this.kills++;
      this.log(`The ${ENEMIES[foe.type].name} falls.`);
      if (foe.type === 'beast' && this.quest.type === 'beast' && !this.quest.settled) {
        this.settleQuest(this.quest.def.doneLine);
      }
    } else {
      this.log(`${line} (${foe.hp} HP left)`);
    }
  }

  hurtPlayer(dmg, line) {
    if (this.phase === 'dead' || this.phase === 'won') return;
    const p = this.player;
    p.hp -= dmg;
    if (line) this.log(line);
    if (p.hp <= 0 && this.phase !== 'dead') {
      p.hp = 0;
      this.phase = 'dead';
      this.setBanner('THE MOUNTAIN KEEPS YOU', `You fell in ${REGIONS[this.regionIndex].name} on turn ${this.turn}.`, 999);
      this.log('Darkness. The pass keeps another traveller.');
    }
  }

  settleQuest(line) {
    this.quest.settled = true;
    this.phase = 'return';
    this.log(line);
    // A breath of relief before the hard road home.
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 6);
    this.log('For one breath the mountain relents (+6 HP). Then it changes the pass.');
    changePass(this.regions, this.rng);
    // Wraiths walk the changed pass, including regions already cleared.
    for (const region of this.regions) {
      if (region.index === 0) continue; // Base Camp stays safe.
      const list = this.enemiesFor(region.index);
      const spot = this.spawnSpot(region, list);
      if (spot) list.push(makeEnemy('wraith', spot.x, spot.y));
    }
    this.setBanner('THE PASS HAS CHANGED', 'Rockslides, broken bridges, wraiths. Cross back to Base Camp (>) — south-west.', 7);
    this.log('Rockslides fall. The ford bridge is gone. Something cold walks the pass now.');
  }

  // ---- enemy phase --------------------------------------------------------

  refreshIntents() {
    if (this.phase === 'won' || this.phase === 'dead') return;
    const confused = this.smokeTurns > 0;
    for (const e of this.enemies) {
      if ((e.cooldown ?? 0) > 0) e.cooldown--;
      e.intent = planIntent(e, this.player, this.region, confused);
    }
  }

  enemyPhase() {
    if (this.phase === 'won' || this.phase === 'dead') return;
    const p = this.player;
    const region = this.region;
    const moved = new Set();
    // 1. Telegraphed intents land.
    for (const e of [...this.enemies]) {
      if (!e.intent) continue;
      const intent = e.intent;
      e.intent = null;
      if (e.rooted > 0) continue; // a sprung snare interrupts the telegraph
      if (intent.kind === 'slam') {
        moved.add(e.id);
        e.cooldown = 2; // it lumbers for a turn before it can slam again
        if (intent.tiles.some((t) => t.x === p.x && t.y === p.y)) {
          this.hurtPlayer(5, `The ${ENEMIES[e.type].name}'s slam lands (5). The red zone was the warning.`);
        } else {
          this.log(`The ${ENEMIES[e.type].name} slams empty stone.`);
        }
      } else if (intent.kind === 'pounce') {
        moved.add(e.id);
        const t = intent.tiles[0];
        if (this.enemyPassable(region, t.x, t.y) && !this.enemyAt(t.x, t.y) && !(t.x === p.x && t.y === p.y)) {
          e.x = t.x;
          e.y = t.y;
          this.checkTrap(e);
        }
        if (chebyshev(e, p) === 1) this.hurtPlayer(3, 'The wolf\'s pounce tears into you (3).');
      } else if (intent.kind === 'aim') {
        moved.add(e.id);
        if (intent.tiles.some((t) => t.x === p.x && t.y === p.y)) {
          this.hurtPlayer(3, 'The cultist\'s shot finds you (3). The dotted line was true.');
        } else {
          this.log('The cultist\'s shot cracks past where you stood.');
        }
      } else if (intent.kind === 'drain') {
        moved.add(e.id);
        if (chebyshev(e, p) === 1) {
          e.hp = Math.min(e.maxHp, e.hp + 2);
          this.hurtPlayer(3, 'The wraith drains your warmth (3) and knits itself whole.');
        }
      } else if (intent.kind === 'charge') {
        moved.add(e.id);
        let hit = false;
        for (const t of intent.tiles) {
          if (t.x === p.x && t.y === p.y) { hit = true; break; }
          if (!this.enemyPassable(region, t.x, t.y) || this.enemyAt(t.x, t.y)) break;
          e.x = t.x;
          e.y = t.y;
          if (this.checkTrap(e)) break;
        }
        if (hit) this.hurtPlayer(6, 'The Beast\'s charge smashes into you (6). The lane was marked.');
        else this.log('The Beast thunders down the empty lane.');
      }
      if (this.phase === 'dead') return;
    }
    // 2. Movement and ordinary strikes.
    const field = distanceField(
      (x, y) => this.enemyPassable(region, x, y) || (x === p.x && y === p.y),
      p.x, p.y,
    );
    for (const e of [...this.enemies]) {
      if (moved.has(e.id)) continue;
      if (e.rooted > 0) {
        e.rooted--;
        if (chebyshev(e, p) === 1) this.strike(e);
        continue;
      }
      const dist = chebyshev(e, p);
      if (this.smokeTurns > 0) {
        this.wander(e);
        continue;
      }
      if (dist === 1) {
        this.strike(e);
        continue;
      }
      if ((e.type === 'troll' || e.type === 'guardian') && this.turn % 2 === 1) continue;
      if (e.type === 'cultist' && dist < 4) {
        this.retreat(e);
        continue;
      }
      if (e.type === 'cultist' && dist <= 5) continue; // holds and aims next
      const steps = e.type === 'bat' ? 2 : 1;
      for (let s = 0; s < steps; s++) {
        if (chebyshev(e, p) === 1) break;
        const next = stepToward(field, e, (x, y) => this.enemyAt(x, y) !== null || (x === p.x && y === p.y));
        if (!next) break;
        e.x = next.x;
        e.y = next.y;
        if (this.checkTrap(e)) break;
      }
      if (e.type === 'bat' && chebyshev(e, p) === 1) this.strike(e);
      if (this.phase === 'dead') return;
    }
  }

  strike(e) {
    let dmg = ENEMIES[e.type].dmg;
    if (e.type === 'wolf') {
      const pack = this.enemies.filter((o) => o !== e && o.type === 'wolf' && chebyshev(o, e) === 1).length;
      dmg += Math.min(1, pack);
    }
    this.hurtPlayer(dmg, `The ${ENEMIES[e.type].name} hits you (${dmg}).`);
  }

  retreat(e) {
    const p = this.player;
    let best = null;
    let bestD = manhattan(e, p);
    for (const [dx, dy] of DIRS8) {
      const nx = e.x + dx;
      const ny = e.y + dy;
      if (!this.enemyPassable(this.region, nx, ny) || this.enemyAt(nx, ny)) continue;
      const d = manhattan({ x: nx, y: ny }, p);
      if (d > bestD) { bestD = d; best = { x: nx, y: ny }; }
    }
    if (best) {
      e.x = best.x;
      e.y = best.y;
      this.checkTrap(e);
    }
  }

  wander(e) {
    const [dx, dy] = DIRS8[this.rng.int(8)];
    const nx = e.x + dx;
    const ny = e.y + dy;
    if (this.enemyPassable(this.region, nx, ny) && !this.enemyAt(nx, ny) && !(nx === this.player.x && ny === this.player.y)) {
      e.x = nx;
      e.y = ny;
      this.checkTrap(e);
    }
  }

  /** Returns true when the trap sprang. */
  checkTrap(e) {
    const k = key(e.x, e.y);
    if (!this.region.traps.has(k)) return false;
    this.region.traps.delete(k);
    e.rooted = 2;
    this.damageEnemy(e, 5, `The snare snaps on the ${ENEMIES[e.type].name} (5) and holds it.`);
    return true;
  }
}
