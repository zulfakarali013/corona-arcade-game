// CORONA — Keeper of the Last Hearth: the hand-in program (Node 22, standard library only).
// The game itself is the static site in game/ (no build step, no network); this program hands it
// in: it copies game/ and screenshots/ from beside this file to the output directory and writes
// dossier.json there with the vendored make.fun library, byte for byte as the grader's scorer
// rebuilds it. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// The scorer's caps for this bounty: the dossier text cap shapes the bytes; the rest refuse an
// entry the scorer would refuse (over 4 screenshots or one over 256 KiB, over 993 entries or
// 48 MiB under game/, a path under game/ over 1000 bytes).
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, CAPS);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const handed = treeStats(join(out, 'game'));
  console.log(
    `main.ts: handed in game/ (${handed.files} files, ${handed.bytes} bytes), `
    + `${countFiles(join(out, 'screenshots'))} screenshots and a ${dossier.length}-byte dossier.json`,
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; walk the tree once more and name every cap the
  // entry breaks, so a local run says everything the sealed scorer would say.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of capProblems(out)) console.error(`  ${line}`);
  process.exitCode = 1;
}

/** Files and total bytes under a directory, walked once; {0, 0} when it is not there. */
function treeStats(dir: string): { files: number; bytes: number } {
  const stats = { files: 0, bytes: 0 };
  if (!existsSync(dir)) return stats;
  const walk = (path: string): void => {
    for (const e of readdirSync(path, { withFileTypes: true })) {
      const full = join(path, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) {
        stats.files += 1;
        stats.bytes += lstatSync(full).size;
      }
    }
  };
  walk(dir);
  return stats;
}

/** Plain files directly inside a directory; 0 when it is not there. */
function countFiles(dir: string): number {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).length;
}

/** Every cap problem under the output directory, in the scorer's own terms; [] when it is clean. */
function capProblems(root: string): string[] {
  const problems: string[] = [];
  const gameDir = join(root, 'game');
  let entries = 0;
  let bytes = 0;
  const walk = (dir: string, rel: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      entries += 1;
      if (Buffer.byteLength(path) > (CAPS.game_path_max_bytes ?? 1000)) {
        problems.push(`game/${path}: path over ${CAPS.game_path_max_bytes} bytes`);
      }
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full, path);
      else if (e.isFile()) bytes += lstatSync(full).size;
      else problems.push(`game/${path}: not a plain file or directory`);
    }
  };
  if (existsSync(gameDir)) walk(gameDir, '');
  else problems.push('game/ is missing');
  if (entries > (CAPS.game_max_files ?? 993)) problems.push(`game/ holds ${entries} entries (max ${CAPS.game_max_files})`);
  if (bytes > (CAPS.game_max_bytes ?? 50331648)) problems.push(`game/ holds ${bytes} bytes (max ${CAPS.game_max_bytes})`);
  const shotsDir = join(root, 'screenshots');
  if (existsSync(shotsDir)) {
    const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.'));
    if (shots.length > (CAPS.screenshots?.max ?? 4)) problems.push(`screenshots/ holds ${shots.length} files (max ${CAPS.screenshots?.max})`);
    for (const name of shots) {
      const size = lstatSync(join(shotsDir, name)).size;
      if (size > (CAPS.screenshots?.max_bytes ?? 262144)) {
        problems.push(`screenshots/${name} is ${size} bytes (max ${CAPS.screenshots?.max_bytes})`);
      }
    }
  }
  return problems;
}
