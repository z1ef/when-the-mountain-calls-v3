// input.js — keyboard and mouse, one turn at a time.
// Arrows, WASD and vi-keys all move (bumping a foe strikes it); the action
// keys shoot, snare, smoke, drink and burn. A mouse click on a map tile
// steps toward it (or strikes the foe standing there), and the panel's
// buttons fire the same actions as the keys.

import { LAYOUT } from './render.js';
import { distanceField, stepToward } from './actors.js';

const MOVE_KEYS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
  y: [-1, -1], u: [1, -1], b: null, n: [1, 1], // b is burn, below
};
MOVE_KEYS['b'] = undefined;

export function attachInput(canvas, view, getGame, hooks) {
  window.addEventListener('keydown', (event) => {
    const game = getGame();
    const k = event.key;
    if (k === '?' || k === 'Escape') {
      view.showHelp = !view.showHelp;
      hooks.redraw();
      event.preventDefault();
      return;
    }
    if (view.showHelp) return;
    if (k === 'r' || k === 'R') { hooks.restart(false); return; }
    if (k === 'N') { hooks.restart(true); return; } // lowercase n is a vi-key move
    let action = null;
    if (MOVE_KEYS[k]) {
      const [dx, dy] = MOVE_KEYS[k];
      action = { type: 'move', dx, dy };
    } else if (k === 'f' || k === 'F') action = { type: 'shoot' };
    else if (k === 'x' || k === 'X') action = { type: 'snare' };
    else if (k === 't' || k === 'T') action = { type: 'smoke' };
    else if (k === 'q' || k === 'Q') action = { type: 'potion' };
    else if (k === 'b' || k === 'B') action = { type: 'burn' };
    else if (k === '.' || k === ' ') action = { type: 'wait' };
    if (action) {
      game.act(action);
      hooks.redraw();
      event.preventDefault();
    }
  });

  canvas.addEventListener('click', (event) => {
    const game = getGame();
    if (view.showHelp) {
      view.showHelp = false;
      hooks.redraw();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const mx = ((event.clientX - rect.left) / rect.width) * LAYOUT.width;
    const my = ((event.clientY - rect.top) / rect.height) * LAYOUT.height;
    for (const button of view.buttons) {
      if (mx >= button.x && mx <= button.x + button.w && my >= button.y && my <= button.y + button.h) {
        game.act({ type: button.action });
        hooks.redraw();
        return;
      }
    }
    const tx = Math.floor((mx - LAYOUT.mapX) / LAYOUT.cellW);
    const ty = Math.floor((my - LAYOUT.mapY) / LAYOUT.cellH);
    if (tx < 0 || ty < 0 || tx >= 40 || ty >= 22) return;
    const p = game.player;
    const dx = Math.sign(tx - p.x);
    const dy = Math.sign(ty - p.y);
    if (Math.max(Math.abs(tx - p.x), Math.abs(ty - p.y)) <= 1) {
      if (dx || dy) game.act({ type: 'move', dx, dy });
    } else {
      // A farther click takes one pathfound step toward the tile.
      const field = distanceField(
        (x, y) => game.playerPassable(x, y) || (x === tx && y === ty),
        tx, ty,
      );
      const step = stepToward(field, p, (x, y) => game.enemyAt(x, y) !== null);
      if (step) game.act({ type: 'move', dx: step.x - p.x, dy: step.y - p.y });
      else if (dx || dy) game.act({ type: 'move', dx, dy });
    }
    hooks.redraw();
  });
}
