// Button & Broom — Championship Curling.
// Entry program: copies game/ and screenshots/ beside this file into the output
// directory and writes dossier.json there with the vendored make.fun library.
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it:    node serve.ts   then open the printed local address.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Preflight, so a broken entry fails here with a plain reason instead of
// inside the dossier builder: the game page must exist and there must be
// 3-4 screenshots, each within the 256 KiB cap.
const problems: string[] = [];
if (!existsSync(join(here, 'game', 'index.html'))) problems.push('game/index.html is missing');
const shots = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((n) => !n.startsWith('.')).sort()
  : [];
if (shots.length < 3 || shots.length > 4) {
  problems.push(`screenshots/ holds ${shots.length} images, expected 3 or 4`);
}
let shotBytes = 0;
for (const name of shots) {
  const bytes = statSync(join(here, 'screenshots', name)).size;
  shotBytes += bytes;
  if (bytes > 262144) problems.push(`screenshots/${name} is ${bytes} bytes, over the 262144 cap`);
}
if (problems.length > 0) {
  for (const p of problems) console.error('Button & Broom preflight: ' + p);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(
    `Button & Broom: dossier.json ${dossier.length} bytes, ` +
    `${shots.length} screenshots ${shotBytes} bytes, written to ${out}`,
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('Button & Broom: dossier refused: ' + err.message);
  process.exitCode = 1;
}
