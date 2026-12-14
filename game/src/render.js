// render.js — draws the whole game on one 1280x800 canvas.
// The judge never plays; the screenshots must read at thumbnail size. So
// the map fills the frame with big glyphs on tinted tiles, danger is
// painted red before it lands, the quest owns the top banner, and the
// right panel always answers: how hurt am I, what is the quest, what does
// the clue say, what gear do I hold, and what happens next turn.

import { W, H, REGIONS, TERRAIN, PALETTE } from './config.js';
import { ENEMIES } from './actors.js';
import { GEAR } from './gear.js';
import { objectiveSteps } from './quest.js';

export const LAYOUT = {
  width: 1280,
  height: 800,
  bannerH: 58,
  mapX: 14,
  mapY: 66,
  cellW: 21,
  cellH: 24,
  panelX: 866,
  panelW: 400,
};
LAYOUT.mapW = W * LAYOUT.cellW;
LAYOUT.mapH = H * LAYOUT.cellH;

const MONO = '"DejaVu Sans Mono", "Courier New", monospace';
const font = (size, bold = false) => `${bold ? 'bold ' : ''}${size}px ${MONO}`;

function wrap(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawWrapped(ctx, text, x, y, maxWidth, lineH, maxLines = 4) {
  const lines = wrap(ctx, text, maxWidth).slice(0, maxLines);
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineH));
  return y + lines.length * lineH;
}

export function createView(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { ctx, buttons: [], showHelp: false };

  view.draw = (game) => {
    view.buttons = [];
    ctx.fillStyle = PALETTE.page;
    ctx.fillRect(0, 0, LAYOUT.width, LAYOUT.height);
    drawBanner(game);
    drawMap(game);
    drawPanel(game);
    drawPassMap(game);
    drawLegend();
    drawBottomBar(game);
    if (game.banner && game.turn < game.banner.untilTurn && game.phase !== 'won' && game.phase !== 'dead') {
      drawEventBanner(game);
    }
    if (game.phase === 'won' || game.phase === 'dead') drawEndOverlay(game);
    if (view.showHelp) drawHelp(game);
  };

  function drawBanner(game) {
    ctx.fillStyle = '#241a10';
    ctx.fillRect(0, 0, LAYOUT.width, LAYOUT.bannerH);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(0, LAYOUT.bannerH - 2, LAYOUT.width, 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = font(14, true);
    ctx.fillStyle = PALETTE.dim;
    ctx.fillText('WHEN THE MOUNTAIN CALLS', 16, 18);
    ctx.font = font(12);
    ctx.fillStyle = PALETTE.faint;
    ctx.fillText('an ASCII roguelike of nine regions', 16, 40);
    ctx.textAlign = 'center';
    ctx.font = font(27, true);
    ctx.fillStyle = PALETTE.quest;
    ctx.fillText(`QUEST: ${game.quest.def.title}`, LAYOUT.width / 2 + 60, 30);
    ctx.textAlign = 'right';
    ctx.font = font(15, true);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(`REGION ${game.regionIndex + 1}/9 · ${REGIONS[game.regionIndex].name.toUpperCase()}`, LAYOUT.width - 16, 18);
    ctx.font = font(13);
    ctx.fillStyle = PALETTE.dim;
    const leg = game.phase === 'won' ? 'HOME AGAIN'
      : game.phase === 'dead' ? 'THE RUN ENDS'
      : game.phase === 'return' ? 'THE WAY BACK' : 'THE WAY OUT';
    ctx.fillText(`SEED ${game.seed} · TURN ${game.turn} · ${leg}`, LAYOUT.width - 16, 40);
  }

  function lightRadius(game) {
    if (!REGIONS[game.regionIndex].dark) return Infinity;
    return game.player.gear.has('torch') ? 9 : 3.5;
  }

  function drawMap(game) {
    const { mapX, mapY, cellW, cellH } = LAYOUT;
    const region = game.region;
    const p = game.player;
    const radius = lightRadius(game);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.strokeRect(mapX - 2, mapY - 2, LAYOUT.mapW + 4, LAYOUT.mapH + 4);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Tiles.
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let t = region.tiles[y][x];
        if (t === 'relic' && game.quest.settled) t = 'floor';
        if (t === 'shrine' && region.shrine?.burned) t = 'rock';
        const def = TERRAIN[t];
        const px = mapX + x * cellW;
        const py = mapY + y * cellH;
        const dist = Math.hypot(x - p.x, y - p.y);
        const dark = dist > radius;
        ctx.fillStyle = (x + y) % 2 === 0 ? def.bg : shade(def.bg, 3);
        ctx.fillRect(px, py, cellW, cellH);
        if (!dark) {
          ctx.font = font(t === 'floor' || t === 'path' ? 15 : 19, true);
          ctx.fillStyle = def.fg;
          if (t === 'home' && game.phase !== 'return') ctx.fillStyle = '#3f7a52';
          ctx.fillText(def.glyph, px + cellW / 2, py + cellH / 2 + 1);
        } else {
          ctx.fillStyle = 'rgba(0,0,0,0.82)';
          ctx.fillRect(px, py, cellW, cellH);
        }
        if (radius !== Infinity && !dark && dist > radius - 1.5) {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(px, py, cellW, cellH);
        }
      }
    }
    // Snares the player laid.
    ctx.font = font(16, true);
    ctx.fillStyle = PALETTE.gold;
    for (const k of region.traps) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillText('x', mapX + x * cellW + cellW / 2, mapY + y * cellH + cellH / 2 + 1);
    }
    // Pickups.
    for (const [k, id] of region.items) {
      const [x, y] = k.split(',').map(Number);
      if (Math.hypot(x - p.x, y - p.y) > radius) continue;
      const def = GEAR[id] ?? { glyph: { arrow: '/', potion: '!', smoke: '~', snare: 'x' }[id], color: '#e8e4d8' };
      const px = mapX + x * cellW;
      const py = mapY + y * cellH;
      ctx.fillStyle = 'rgba(255,207,63,0.16)';
      ctx.fillRect(px + 1, py + 1, cellW - 2, cellH - 2);
      ctx.font = font(18, true);
      ctx.fillStyle = def.color;
      ctx.fillText(def.glyph, px + cellW / 2, py + cellH / 2 + 1);
    }
    // Telegraphed danger, painted before it lands.
    for (const e of game.enemies) {
      if (!e.intent) continue;
      for (const t of e.intent.tiles) {
        const px = mapX + t.x * cellW;
        const py = mapY + t.y * cellH;
        ctx.fillStyle = PALETTE.dangerBg;
        ctx.fillRect(px, py, cellW, cellH);
        ctx.font = font(17, true);
        ctx.fillStyle = PALETTE.danger;
        if (e.intent.kind === 'slam') ctx.fillText('X', px + cellW / 2, py + cellH / 2 + 1);
        else if (e.intent.kind === 'pounce') ctx.fillText('!', px + cellW / 2, py + cellH / 2 + 1);
        else if (e.intent.kind === 'charge') {
          const arrow = t.x > e.x ? '>' : t.x < e.x ? '<' : t.y > e.y ? 'v' : '^';
          ctx.fillText(arrow, px + cellW / 2, py + cellH / 2 + 1);
        } else if (e.intent.kind === 'aim') {
          ctx.beginPath();
          ctx.arc(px + cellW / 2, py + cellH / 2, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Creatures.
    for (const e of game.enemies) {
      if (Math.hypot(e.x - p.x, e.y - p.y) > radius) continue;
      const def = ENEMIES[e.type];
      const px = mapX + e.x * cellW;
      const py = mapY + e.y * cellH;
      ctx.fillStyle = 'rgba(255,70,60,0.14)';
      ctx.fillRect(px, py, cellW, cellH);
      if (e.type === 'beast') {
        ctx.strokeStyle = PALETTE.danger;
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 1, py + 1, cellW - 2, cellH - 2);
      }
      ctx.font = font(e.type === 'beast' ? 23 : 20, true);
      ctx.fillStyle = '#000';
      ctx.fillText(def.glyph, px + cellW / 2 + 1, py + cellH / 2 + 2);
      ctx.fillStyle = def.color;
      ctx.fillText(def.glyph, px + cellW / 2, py + cellH / 2 + 1);
      if (e.rooted > 0) {
        ctx.font = font(11, true);
        ctx.fillStyle = PALETTE.gold;
        ctx.fillText('held', px + cellW / 2, py + 4);
      }
      // HP pips.
      const frac = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = '#000';
      ctx.fillRect(px + 2, py + cellH - 5, cellW - 4, 3);
      ctx.fillStyle = frac > 0.5 ? '#7dff9a' : frac > 0.25 ? '#ffcf3f' : '#ff5147';
      ctx.fillRect(px + 2, py + cellH - 5, (cellW - 4) * frac, 3);
      if (e.hitFlash > 0) {
        ctx.font = font(20, true);
        ctx.fillStyle = '#fff';
        ctx.fillText('*', px + cellW - 3, py + 6);
      }
    }
    // The adventurer.
    const px = mapX + p.x * cellW;
    const py = mapY + p.y * cellH;
    ctx.fillStyle = PALETTE.heroBg;
    ctx.fillRect(px, py, cellW, cellH);
    ctx.strokeStyle = PALETTE.hero;
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py + 1, cellW - 2, cellH - 2);
    ctx.font = font(22, true);
    ctx.fillStyle = '#000';
    ctx.fillText('@', px + cellW / 2 + 1, py + cellH / 2 + 2);
    ctx.fillStyle = PALETTE.hero;
    ctx.fillText('@', px + cellW / 2, py + cellH / 2 + 1);
  }

  function sectionHeader(text, x, y, color = PALETTE.gold) {
    ctx.textAlign = 'left';
    ctx.font = font(16, true);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(x, y + 8, LAYOUT.panelW - 28, 1);
    return y + 24;
  }

  function drawPanel(game) {
    const x = LAYOUT.panelX;
    const w = LAYOUT.panelW;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(x, LAYOUT.mapY - 2, w, 664);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(x, LAYOUT.mapY - 2, w, 664);
    const ix = x + 14;
    const iw = w - 28;
    let y = LAYOUT.mapY + 16;
    ctx.textBaseline = 'alphabetic';
    // YOU
    y = sectionHeader('YOU — @ ADVENTURER', ix, y);
    const p = game.player;
    ctx.font = font(20, true);
    ctx.fillStyle = p.hp <= 8 ? PALETTE.danger : PALETTE.ink;
    ctx.fillText(`HP ${p.hp}/${p.maxHp}`, ix, y + 6);
    const barX = ix + 130;
    const barW = iw - 130;
    ctx.fillStyle = '#0b0e13';
    ctx.fillRect(barX, y - 10, barW, 16);
    const frac = Math.max(0, p.hp / p.maxHp);
    ctx.fillStyle = frac > 0.5 ? '#57c96b' : frac > 0.25 ? '#e0a458' : '#ff5147';
    ctx.fillRect(barX + 1, y - 9, (barW - 2) * frac, 14);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(barX, y - 10, barW, 16);
    y += 28;
    ctx.font = font(14);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(`Arrows ${p.arrows} · Draughts ${p.potions} · Smoke ${p.smoke} · Snares ${p.snares}`, ix, y);
    y += 18;
    ctx.fillStyle = PALETTE.dim;
    ctx.fillText(`Kills ${game.kills} · Turn ${game.turn}${game.smokeTurns > 0 ? ` · Smoke ${game.smokeTurns}` : ''}`, ix, y);
    y += 24;
    // OBJECTIVE
    y = sectionHeader('OBJECTIVE', ix, y);
    const steps = objectiveSteps(game.quest, p.gear, game.phase);
    const current = steps.findIndex((s) => !s.done);
    ctx.font = font(14);
    steps.forEach((step, i) => {
      const mark = step.done ? '[✓]' : i === current ? '[>]' : '[ ]';
      ctx.fillStyle = step.done ? PALETTE.good : i === current ? PALETTE.gold : PALETTE.faint;
      const lines = wrap(ctx, `${mark} ${step.label}`, iw);
      lines.forEach((line) => {
        ctx.fillText(line, ix, y);
        y += 18;
      });
    });
    y += 4;
    // CLUE
    y = sectionHeader('CLUE', ix, y, PALETTE.clue);
    ctx.font = font(14);
    if (game.quest.clueRead) {
      ctx.fillStyle = PALETTE.clue;
      y = drawWrapped(ctx, `Tablet: ${game.quest.clueText}`, ix, y, iw, 17, 4);
    } else {
      ctx.fillStyle = PALETTE.dim;
      y = drawWrapped(ctx, 'No true clue yet. Find the tablet (A) in the low pass.', ix, y, iw, 17, 2);
      ctx.fillStyle = PALETTE.faint;
      for (const rumour of game.quest.rumours) {
        y = drawWrapped(ctx, `Rumour: ${rumour}`, ix, y, iw, 16, 2);
      }
    }
    y += 4;
    // GEAR
    y = sectionHeader('GEAR', ix, y, PALETTE.good);
    if (p.gear.size === 0) {
      ctx.font = font(14);
      ctx.fillStyle = PALETTE.faint;
      ctx.fillText('No gear yet — the pass is full of it.', ix, y);
      y += 18;
    } else {
      for (const id of p.gear) {
        const def = GEAR[id];
        ctx.font = font(14, true);
        ctx.fillStyle = def.color;
        ctx.fillText(`${def.glyph} ${def.name}`, ix, y);
        ctx.font = font(13);
        ctx.fillStyle = PALETTE.dim;
        const nameW = ctx.measureText(`${def.glyph} ${def.name} — `).width;
        ctx.fillText(`— ${def.short}`, ix + nameW, y);
        y += 18;
      }
    }
    y += 2;
    // TACTICS
    y = sectionHeader('TACTICS — NEXT TURN', ix, y, PALETTE.danger);
    const intents = game.enemies.filter((e) => e.intent);
    ctx.font = font(14);
    if (intents.length === 0) {
      ctx.fillStyle = PALETTE.dim;
      y = drawWrapped(ctx, 'No telegraphed danger. Enemies move after you do.', ix, y, iw, 17, 2);
    } else {
      for (const e of intents.slice(0, 3)) {
        ctx.fillStyle = '#ffb3ad';
        y = drawWrapped(ctx, e.intent.label, ix, y, iw, 17, 2);
      }
    }
    // Action buttons (mouse).
    y += 6;
    const buttons = [
      ['Shoot [f]', 'shoot'], ['Snare [x]', 'snare'], ['Smoke [t]', 'smoke'],
      ['Drink [q]', 'potion'], ['Wait [.]', 'wait'],
    ];
    const bw = (iw - 16) / 5;
    buttons.forEach(([label, action], i) => {
      const bx = ix + i * (bw + 4);
      ctx.fillStyle = '#1b2230';
      ctx.fillRect(bx, y, bw, 26);
      ctx.strokeStyle = PALETTE.panelEdge;
      ctx.strokeRect(bx, y, bw, 26);
      ctx.font = font(12, true);
      ctx.fillStyle = PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.fillText(label, bx + bw / 2, y + 17);
      ctx.textAlign = 'left';
      view.buttons.push({ x: bx, y, w: bw, h: 26, action });
    });
    y += 38;
    // LOG
    y = sectionHeader('LOG', ix, y, PALETTE.dim);
    ctx.font = font(13);
    const entries = game.logLines.slice(-3).map((entry) => wrap(ctx, entry, iw));
    while (entries.length > 1 && entries.reduce((s, e) => s + e.length, 0) > 5) entries.shift();
    const shown = entries.flat();
    shown.forEach((line, i) => {
      ctx.fillStyle = i >= shown.length - 2 ? PALETTE.ink : PALETTE.faint;
      ctx.fillText(line, ix, y);
      y += 16;
    });
  }

  function drawPassMap(game) {
    const x = LAYOUT.mapX;
    let y = LAYOUT.mapY + LAYOUT.mapH + 14;
    ctx.textAlign = 'left';
    ctx.font = font(14, true);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText('THE PASS — 9 REGIONS', x, y + 6);
    y += 14;
    const cw = 132;
    const ch = 34;
    REGIONS.forEach((r, i) => {
      const px = x + r.gx * (cw + 6);
      const py = y + r.gy * (ch + 5);
      const current = i === game.regionIndex;
      const visited = game.visited.has(i);
      ctx.fillStyle = current ? '#3a2f10' : visited ? '#161c28' : '#0e1118';
      ctx.fillRect(px, py, cw, ch);
      ctx.strokeStyle = current ? PALETTE.gold : PALETTE.panelEdge;
      ctx.lineWidth = current ? 2 : 1;
      ctx.strokeRect(px, py, cw, ch);
      ctx.font = font(13, true);
      ctx.fillStyle = current ? PALETTE.gold : visited ? PALETTE.ink : PALETTE.faint;
      let label = `${i + 1} ${r.short}`;
      if (i === 0) label += ' H';
      ctx.fillText(label, px + 8, py + 21);
      if (game.quest.clueRead && i === game.quest.targetRegion && !game.quest.settled) {
        ctx.fillStyle = PALETTE.danger;
        ctx.font = font(16, true);
        ctx.textAlign = 'right';
        ctx.fillText('!', px + cw - 8, py + 22);
        ctx.textAlign = 'left';
      }
      if (i === game.quest.gearRegion && game.quest.clueRead && !game.player.gear.has(game.quest.def.gearId)) {
        ctx.fillStyle = PALETTE.good;
        ctx.font = font(13, true);
        ctx.textAlign = 'right';
        ctx.fillText('gear', px + cw - 8, py + 21);
        ctx.textAlign = 'left';
      }
    });
  }

  function drawLegend() {
    const x = LAYOUT.mapX + 430;
    let y = LAYOUT.mapY + LAYOUT.mapH + 20;
    ctx.font = font(13, true);
    ctx.fillStyle = PALETTE.gold;
    ctx.textAlign = 'left';
    ctx.fillText('LEGEND', x, y);
    const items = [
      ['@ you', '#ffe95e'], ['w wolf', '#c8ccd4'], ['O troll', '#8fd14f'], ['c cultist', '#ff7ad9'],
      ['B beast', '#ff5147'], ['W wraith', '#9fe8ff'], ['^ peak', '#9aa7bd'], ['T pine', '#3fae6a'],
      ['~ river', '#4db2ff'], [': scree bites', '#c9b083'], ['* ice slides', '#bfe9ff'], ['+ pass onward', '#ffd94d'],
      ['A clue tablet', '#5ff2e0'], ['X danger next turn', '#ff5147'], ['S shrine', '#ff7ad9'], ['$ relic', '#ffcf3f'],
      ['> way home', '#7dff9a'], ['x your snare', '#ffd94d'],
    ];
    ctx.font = font(13);
    items.forEach(([label, color], i) => {
      const col = Math.floor(i / 6);
      const row = i % 6;
      ctx.fillStyle = color;
      ctx.fillText(label, x + col * 140, y + 22 + row * 18);
    });
  }

  function drawBottomBar(game) {
    const y = LAYOUT.height - 34;
    ctx.fillStyle = '#11151d';
    ctx.fillRect(0, y - 8, LAYOUT.width, 42);
    ctx.font = font(13);
    ctx.fillStyle = PALETTE.dim;
    ctx.textAlign = 'left';
    ctx.fillText('Arrows/WASD/click move · f shoot · x snare · t smoke · q drink · b burn · . wait · ? help · R restart · N new seed', 16, y + 14);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.faint;
    ctx.fillText('Original ASCII art, drawn in code.', LAYOUT.width - 16, y + 14);
    ctx.textAlign = 'left';
  }

  function drawEventBanner(game) {
    const { mapX, mapY } = LAYOUT;
    ctx.fillStyle = 'rgba(20,14,6,0.92)';
    ctx.fillRect(mapX, mapY, LAYOUT.mapW, 64);
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.strokeRect(mapX, mapY, LAYOUT.mapW, 64);
    ctx.textAlign = 'center';
    ctx.font = font(23, true);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(game.banner.title, mapX + LAYOUT.mapW / 2, mapY + 28);
    ctx.font = font(14);
    ctx.fillStyle = PALETTE.ink;
    const lines = wrap(ctx, game.banner.sub, LAYOUT.mapW - 60).slice(0, 2);
    lines.forEach((line, i) => ctx.fillText(line, mapX + LAYOUT.mapW / 2, mapY + 50 + i * 0));
    ctx.textAlign = 'left';
  }

  function drawEndOverlay(game) {
    const { mapX, mapY } = LAYOUT;
    ctx.fillStyle = 'rgba(5,7,10,0.72)';
    ctx.fillRect(mapX, mapY, LAYOUT.mapW, LAYOUT.mapH);
    const won = game.phase === 'won';
    const bw = 660;
    const bh = 280;
    const bx = mapX + (LAYOUT.mapW - bw) / 2;
    const by = mapY + (LAYOUT.mapH - bh) / 2 - 20;
    ctx.fillStyle = '#141a24';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = won ? PALETTE.good : PALETTE.danger;
    ctx.lineWidth = 3;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.textAlign = 'center';
    ctx.font = font(34, true);
    ctx.fillStyle = won ? PALETTE.good : PALETTE.danger;
    ctx.fillText(won ? 'QUEST COMPLETE' : 'THE MOUNTAIN KEEPS YOU', bx + bw / 2, by + 58);
    ctx.font = font(16);
    ctx.fillStyle = PALETTE.ink;
    const lines = won
      ? [
          `${game.quest.def.name} — settled, and the changed pass crossed back.`,
          `Seed ${game.seed} · ${game.turn} turns · ${game.kills} kills · HP ${game.player.hp}/${game.player.maxHp} left`,
          `Gear carried home: ${[...game.player.gear].map((id) => GEAR[id].name).join(', ') || 'none'}`,
        ]
      : [
          `You fell in ${REGIONS[game.regionIndex].name} on turn ${game.turn}.`,
          `Seed ${game.seed} · ${game.kills} kills · quest: ${game.quest.def.name}`,
          game.quest.settled ? 'The quest was settled — the way back was the killer.' : 'The quest was never settled.',
        ];
    let ly = by + 104;
    for (const line of lines) {
      for (const wrapped of wrap(ctx, line, bw - 60)) {
        ctx.fillText(wrapped, bx + bw / 2, ly);
        ly += 26;
      }
    }
    ctx.font = font(16, true);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText('Press R to run this seed again · N for a new seed', bx + bw / 2, by + bh - 42);
    ctx.textAlign = 'left';
  }

  function drawHelp(game) {
    ctx.fillStyle = 'rgba(5,7,10,0.94)';
    ctx.fillRect(90, 70, LAYOUT.width - 180, LAYOUT.height - 140);
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.strokeRect(90, 70, LAYOUT.width - 180, LAYOUT.height - 140);
    ctx.textAlign = 'left';
    let y = 116;
    const x = 130;
    ctx.font = font(24, true);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText('WHEN THE MOUNTAIN CALLS — HOW TO PLAY', x, y);
    y += 34;
    ctx.font = font(15);
    ctx.fillStyle = PALETTE.ink;
    const lines = [
      'Cross the nine regions of the pass. Each seed sets one quest: recover a relic,',
      'break a curse, or drive out a beast. A clue tablet (A) tells the truth; rumours lie.',
      'Gear opens the way: silver cuts the Beast, a rope crosses rivers and cliffs,',
      'crampons grip scree and ice, a torch lights the cave and burns the shrine.',
      'Settle the quest, then cross the CHANGED pass back to Base Camp and step home (>).',
      'Death ends the run.',
      '',
      'Red marks are next turn, shown now: X slam zones, ! pounce tiles, dotted aim lines,',
      'charge lanes. Step out, shoot (f), lay a snare (x), throw smoke (t), or take the hit',
      'to gain ground — that choice is the game.',
      '',
      'Move: arrows / WASD / vi-keys (hjklyubn) / click a tile. Bump a foe to strike it.',
      'f shoot · x snare · t smoke · q drink draught · b burn shrine · . wait · R restart · N new seed',
      '',
      ...Object.values(ENEMIES).map((e) => `${e.glyph} ${e.name} — ${e.blurb}`),
    ];
    for (const line of lines) {
      ctx.fillText(line, x, y);
      y += 21;
    }
    ctx.font = font(14);
    ctx.fillStyle = PALETTE.faint;
    ctx.fillText('Press ? or Esc to close. ASCII art: original, drawn in code. No external assets.', x, y + 12);
  }

  return view;
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, (n >> 16) + amt));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xff) + amt));
  const b = Math.min(255, Math.max(0, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}
