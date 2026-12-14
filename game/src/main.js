// main.js — boots the game in the browser.
// Reads the seed (and the screenshot staging, when asked) from the URL,
// builds a Game, draws it, and wires input. Restart keeps the seed; a new
// seed deals a new mountain. Everything runs offline from static files.

import { Game } from './game.js';
import { createView } from './render.js';
import { attachInput } from './input.js';
import { stageShot } from './shots.js';
import { runSelfTest } from './test.js';

const params = new URLSearchParams(location.search);
const DEFAULT_SEED = 20261215;

function seedFromUrl() {
  const raw = params.get('seed');
  if (raw === null || raw === '') return DEFAULT_SEED;
  const n = Number(raw);
  return Number.isFinite(n) ? n : raw;
}

const canvas = document.getElementById('game');
const view = createView(canvas);
let game = new Game(seedFromUrl());

const shot = params.get('shot');
if (shot) stageShot(game, shot);

function redraw() {
  view.draw(game);
  const status = document.getElementById('status');
  if (status) {
    status.textContent =
      `Seed ${game.seed} · Region ${game.regionIndex + 1}/9 · Turn ${game.turn} · HP ${game.player.hp}/${game.player.maxHp}`;
  }
}

attachInput(canvas, view, () => game, {
  redraw,
  restart(newSeed) {
    const seed = newSeed
      ? (typeof game.seed === 'number' ? game.seed + 1 : `${game.seed}-next`)
      : game.seed;
    game = new Game(seed);
    view.showHelp = false;
    redraw();
  },
});

redraw();

// A handle for automated checks (headless keyboard/mouse verification).
window.__game = () => game;
window.__view = view;

if (params.get('test') === '1') {
  const seeds = [20261215, 20261216, 20261217, 7, 42, 1234];
  const results = runSelfTest(seeds);
  const el = document.getElementById('test-result');
  if (el) el.textContent = JSON.stringify(results);
  document.title = `TEST ${results.map((r) => `${r.seed}:${r.outcome}`).join(' ')}`;
}
