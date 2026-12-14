# When the Mountain Calls — The ASCII Roguelike

[![make.fun · u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/z1ef/when-the-mountain-calls-v3/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/z1ef/when-the-mountain-calls-v3/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

An original desktop-browser roguelike drawn in ASCII. One adventurer (`@`)
crosses a seeded mountain pass of nine connected regions, one keyboard turn
at a time. Each seed sets a single quest — recover a relic, break a curse,
or drive out a beast. A stone tablet tells the truth about where the quest
waits and where its gear sleeps; travellers' rumours lie. Gear opens the
way: silver cuts the Beast, a rope crosses rivers and cliffs, crampons grip
scree and ice, a torch lights the cave and burns the shrine. Settle the
quest, then cross the pass again — rockslides, a broken bridge, ice and
wraiths have changed it behind you. Death ends the run.

Every dangerous creature telegraphs its next move — a troll paints its slam
zone, a wolf marks its pounce tile, a cultist draws its aim line, the Beast
shows its charge lane — so each ordinary encounter is a real tactical
choice: step out, shoot, lay a snare, throw smoke, or take the hit to gain
ground.

## Play

```
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No network requests;
the game is plain static files under `game/`.

- Move: arrow keys, WASD, vi-keys (hjklyubn), or click a tile. Bump a foe
  to strike it.
- `f` shoot (needs the Short Bow) · `x` lay a snare · `t` throw smoke ·
  `q` drink a draught · `b` burn the shrine (beside it, hold 2 turns) ·
  `.` wait · `?` help · `R` restart the seed · `N` new seed.
- Seeds: `?seed=20261215` in the URL deals that exact mountain. The seed
  is always shown in the top banner.

## Self-test

Open `http://localhost:8080/?test=1`: a bot plays six seeds through the
real engine — clue, gear, quest, changed pass, home — and reports each
outcome on the page.

## Layout

- `main.ts` — the hand-in program (Node 22): copies `game/` and
  `screenshots/` to `/output` and writes `dossier.json`.
- `game/src/config.js` — board, terrain, regions, palette.
- `game/src/random.js` — the seeded random source.
- `game/src/world.js` — nine-region generation and the changed pass.
- `game/src/quest.js` — quest types, the true clue, the false rumours.
- `game/src/gear.js` — equipment and the gates each piece opens.
- `game/src/actors.js` — creatures, their telegraphed intents, pathfinding.
- `game/src/game.js` — the turn engine (pure logic, no DOM).
- `game/src/render.js` — the 1280x800 canvas: map, quest banner, panel.
- `game/src/input.js` — keyboard and mouse.
- `game/src/shots.js` — the staged scenes behind the screenshots.
- `game/src/test.js` — the self-test bot.
- `game/src/main.js` — browser boot.

ASCII art: original, drawn in code. No external assets, no libraries.
