// INKVEIN entry hand-in (Node 22, standard library only).
// The game is the static, offline game/ folder beside this file; this
// program copies game/ and screenshots/ to /output (MAKEFUN_OUTPUT_DIR
// outside the grader) and writes dossier.json with the kit's buildDossier
// from vendor/makefun-game.ts, unchanged.
// Local check: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: at most 4 screenshots of 256 KiB, game/ within its
// file/byte/path limits, dossier text capped so the judge outline fits.
const inkveinCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyInkveinGameToOutput(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  const shots = join(repoRoot, 'screenshots');
  if (existsSync(shots)) cpSync(shots, join(outputDir, 'screenshots'), { recursive: true });
}

copyInkveinGameToOutput();
try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, inkveinCaps));
  console.log('INKVEIN handed in: game/, screenshots/ and dossier.json are in', outputDir);
} catch (err) {
  if (err instanceof DossierError) {
    console.error('INKVEIN dossier refused:', err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
