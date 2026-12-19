// DEAD ENGINE POST — your engine is dead, the thermals are your only
// throttle: ride 96 rising columns between 24 island airstrips · 48 mail
// routes, 12 weather fronts, 36 cargoes, 60 stamps
//
// A mail-plane flight game with no throttle at all. The engine died over an
// archipelago; pitch trades speed for height, the glide polar decides the
// sink, and the only way up is a thermal column — gold glass standing on the
// sea with birds spiralling inside it. Between columns you are always coming
// down, so every route is a chain of decisions: which thermal, how high to
// climb, what the cargo weighs, whether the front ahead has crushed the lift.
//
// Scale, all of it real in the data and rules: 24 named island airstrips
// (canal city to lighthouse to volcano, each with its own terrain, runway
// and postmaster), 96 thermal columns (four per island, individual lift,
// radius, top and drift), 48 mail routes with pay, deadlines and ring gates,
// 12 named weather fronts (storm, rain, fog, crosswind, sunset) that move
// across the chart and press the thermals down or feed them, 36 cargoes
// whose weight raises the stall speed and whose fragility grades the
// landing, and 60 collectible stamps. Three modes: Campaign, Free Post and
// Storm Shift (night, fronts crowd in, pay doubles). Chase and cockpit
// cameras, lit gauges (altimeter, airspeed, compass, variometer, attitude),
// keyboard + mouse, procedural WebAudio wind and variometer, localStorage
// save, zero image or audio assets, no network requests.
//
// This program hands the entry in: it copies game/ and screenshots/ beside
// this file to /output (or $MAKEFUN_OUTPUT_DIR) and writes dossier.json with
// the vendored make.fun library, verifying first that every screenshot named
// in shots.json exists. Node 22, standard library only.
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const TITLE = 'DEAD ENGINE POST — your engine is dead, the thermals are your only throttle: ride 96 rising columns between 24 island airstrips · 48 mail routes, 12 weather fronts, 36 cargoes, 60 stamps';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The four screenshots are declared in shots.json; refuse to hand in an entry
// whose declared renders are missing, rather than letting the gate find out.
interface Shot { file: string; url: string }
const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8')) as Shot[];
for (const shot of shots) {
  const path = join(here, 'screenshots', shot.file);
  if (!existsSync(path)) {
    console.error(`missing screenshot ${shot.file} (state ${shot.url}) — render it before handing in`);
    process.exit(1);
  }
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's caps: dossier text budget, at most 4 screenshots of 256 KiB,
// game/ file and byte ceilings. Same numbers the kit's starter declares.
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
  console.log(TITLE);
  console.log(`dossier.json written to ${join(out, 'dossier.json')} (${dossier.length.toLocaleString('en-US')} bytes, ${shots.length} screenshots)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`dossier refused: ${err.message}`);
  process.exitCode = 1;
}
