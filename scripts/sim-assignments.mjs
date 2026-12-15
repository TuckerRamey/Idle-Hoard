// `npm run sim:assignments`: play every kobold job split in sim/assignments.config.json
// on the game's own code and write an HTML report. Options (after `--`):
//   --days 14   --seed 3   --every 30 (minutes between check-ins)
//   --config path/to/config.json   --out path/to/report.html
// e.g. `npm run sim:assignments -- --days 14 --seed 3`. Works the same on Windows, macOS and Linux.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { tsImport } from 'tsx/esm/api';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const { values } = parseArgs({
  options: {
    config: { type: 'string', default: 'sim/assignments.config.json' },
    out: { type: 'string', default: 'balance/assignments.html' },
    days: { type: 'string' },
    seed: { type: 'string' },
    every: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help) {
  console.log('npm run sim:assignments -- [--days N] [--seed N] [--every MINUTES] [--config FILE] [--out FILE]');
  process.exit(0);
}

const sim = await tsImport(pathToFileURL(resolve(root, 'sim/assignments/index.ts')).href, import.meta.url);

const configPath = resolve(process.cwd(), values.config);
let text = null;
try {
  text = await readFile(configPath, 'utf8');
} catch (e) {
  // no config file is fine when it's the default: the presets run
  if (e.code !== 'ENOENT' || values.config !== 'sim/assignments.config.json') throw e;
}

let config;
try {
  config = sim.parseConfig(text);
  const overrides = {};
  if (values.days !== undefined) overrides.days = values.days;
  if (values.seed !== undefined) overrides.seed = values.seed;
  if (values.every !== undefined) overrides.everyMinutes = values.every;
  config.settings = sim.parseSettings(overrides, config.settings);
} catch (e) {
  console.error(`Couldn't read the settings: ${e.message}`);
  process.exit(1);
}

const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const { days, seed } = config.settings;
console.log(`Playing ${config.splits.length} splits for ${days} game days each (seed ${seed})...`);
const started = performance.now();
const result = sim.runAll(
  config,
  { version: pkg.version, made: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC' },
  (r, i) => {
    const f = r.final;
    console.log(
      `  ${String(i + 1).padStart(2)}. ${r.split.name.padEnd(30)} worth ${f.worth.toLocaleString('en-US').padStart(14)}  kobolds ${String(f.kobolds).padStart(5)}  dragon ${String(f.dragon).padStart(6)}`,
    );
  },
);

const outPath = resolve(process.cwd(), values.out);
await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, sim.renderReport(result), 'utf8');
console.log(`\n${sim.summarize(result)[0]}`);
const shown = relative(process.cwd(), outPath);
console.log(`Done in ${((performance.now() - started) / 1000).toFixed(1)}s. Report: ${shown && !shown.startsWith('..') ? shown : outPath}`);
