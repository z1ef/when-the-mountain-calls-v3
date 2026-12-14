// When the Mountain Calls: The ASCII Roguelike — entrypoint (Node 22, standard library only).
//
// The game itself is the static site under game/ (game/index.html plus its ES
// modules; no build step, no network request, playable offline in desktop
// Chrome). This program hands the entry in: it copies game/ and screenshots/
// from beside this file into /output and writes /output/dossier.json with the
// vendored make.fun game library, exactly as the gate rebuilds it.
//
// Play it locally:  node serve.ts   then open http://localhost:8080
// Try the hand-in:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Self-test:        open http://localhost:8080/?test=1 — a bot plays six
//                   seeds through the real engine and reports each outcome.
// Screenshots:      shots.json names the four staged scenes (?shot=cover,
//                   gear, boss, end) the entry's screenshots were taken from.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
// Clear only the two trees this program owns, so a re-run over an old /output
// cannot leave stale files behind and both runs write the same bytes.
// /output itself is never removed, renamed or chmod'ed.
rmSync(join(out, 'game'), { recursive: true, force: true });
rmSync(join(out, 'screenshots'), { recursive: true, force: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps for this competition: dossier text budget, at most 4
// screenshots of at most 256 KiB, and the game/ tree limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written');
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
