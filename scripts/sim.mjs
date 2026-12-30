// `npm run sim`: plays the game over and over with a scripted player and
// writes a report. `npm run sim -- --help` lists what it can be told.
import { fork } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { buildSim, OUT } from './sim-build.mjs';
import { coverage } from './sim-coverage.mjs';

const HELP = `npm run sim -- [what to change]

  --runs 30             warrens in a row
  --days 0              days each run lasts (0: until the dragon has nearly stopped growing)
  --max-days 45         the longest a run lasts
  --style steady,keen,idle   how often the player looks in
  --plan stuck          how the next path is picked: cataclysm, depths, turns or stuck (switch when stuck).
                        With several, the first style plays them all and the other styles only the first
  --seeds 4             how many times to play each, with different dice (or a list: 3,8,21)
  --from save.txt       start from an exported save instead of a new game
  --depth 7             with --from: start in the Depths, this deep
  --check save.txt      also play the past warrens in this save again, and show both
  --only-check          with --check: do nothing else
  --set raids.defenseGrowth=1.2   change a tuning number for this sim only (can be repeated)
  --compare results.json          show what changed since an earlier sim
  --exact               the game's own 30-second steps (about four times slower)
  --jobs 4              how many to play at once
  --out sim-results     the folder for the report, the numbers and the saves

  --report results.json   write the report again from an earlier sim's numbers
  --game-save saves/steady-1-run-05.txt   turn one of the sim's saves into one the game can load`;

const { values: o } = parseArgs({
  options: {
    help: { type: 'boolean' },
    runs: { type: 'string', default: '30' },
    days: { type: 'string', default: '0' },
    'max-days': { type: 'string', default: '45' },
    style: { type: 'string', default: 'steady,keen,idle' },
    plan: { type: 'string', default: 'stuck' },
    seeds: { type: 'string', default: '4' },
    from: { type: 'string' },
    depth: { type: 'string', default: '0' },
    check: { type: 'string' },
    'only-check': { type: 'boolean', default: false },
    set: { type: 'string', multiple: true, default: [] },
    compare: { type: 'string' },
    exact: { type: 'boolean', default: false },
    jobs: { type: 'string', default: String(Math.min(4, availableParallelism())) },
    out: { type: 'string', default: 'sim-results' },
    report: { type: 'string' },
    'game-save': { type: 'string' },
  },
});
if (o.help) {
  console.log(HELP);
  process.exit(0);
}

/** Fill the page in with the numbers. */
function writeReport(results, to) {
  const before = o.compare ? JSON.parse(readFileSync(o.compare, 'utf8')) : null;
  const page = readFileSync(new URL('sim-report.html', import.meta.url), 'utf8');
  // a "<" in the numbers could end the script early
  const embed = (x) => JSON.stringify(x).replaceAll('<', '\\u003c');
  const slim = (r) => r && { ...r, lines: r.lines.map((l) => ({ ...l, runs: l.runs.map(({ diary: _d, days: _y, ...x }) => x) })) };
  writeFileSync(
    join(to, 'long-sim.html'),
    page.replace('"__RESULTS__"', () => embed(results)).replace('"__BEFORE__"', () => embed(slim(before))),
  );
}

if (o.report) {
  writeReport(JSON.parse(readFileSync(o.report, 'utf8')), dirname(resolve(o.report)));
  process.exit(0);
}

await buildSim();
const load = (name) => import(pathToFileURL(join(OUT, `${name}.mjs`)).href);
if (Number(o.depth) && !o.from) {
  console.error('--depth needs a save to start from: --from save.txt');
  process.exit(1);
}
if (o['game-save']) {
  const { forGame } = await load('forGame');
  const to = o['game-save'].replace(/(\.txt)?$/, '-for-game.txt');
  writeFileSync(to, forGame(readFileSync(o['game-save'], 'utf8'), Date.now()));
  console.log(`Wrote ${to}. Paste what's in it into the game's settings, under Import.`);
  process.exit(0);
}

const { facts } = await load('facts');
const list = (s) => s.split(',').filter(Boolean);
const styles = list(o.style);
const plans = list(o.plan);
const seeds = o.seeds.includes(',') ? list(o.seeds).map(Number) : Array.from({ length: Number(o.seeds) }, (_, i) => i + 1);
const value = (v) => {
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
};
const set = Object.fromEntries(o.set.map((x) => [x.slice(0, x.indexOf('=')), value(x.slice(x.indexOf('=') + 1))]));
const out = resolve(o.out);
mkdirSync(join(out, 'saves'), { recursive: true });

const shared = { runs: Number(o.runs), days: Number(o.days), maxDays: Number(o['max-days']), step: o.exact ? 0 : 120, set };
const jobs = [];
if (!o['only-check'])
  for (const seed of seeds)
    for (const plan of plans)
      for (const style of plan === plans[0] ? styles : styles.slice(0, 1))
        jobs.push({
          ...shared,
          kind: 'line',
          style,
          plan,
          seed,
          ...(o.from ? { save: readFileSync(o.from, 'utf8'), depth: Number(o.depth) } : {}),
        });
if (o.check)
  for (const seed of seeds)
    for (const style of styles) jobs.push({ ...shared, kind: 'replay', style, plan: plans[0], seed, save: readFileSync(o.check, 'utf8') });
jobs.forEach((j, i) => (j.id = i));

// filled in as the jobs run (jobs itself empties)
const lines = jobs.map((j) => ({ kind: j.kind, style: j.style, plan: j.plan, seed: j.seed, runs: [], replayed: [] }));
const started = Date.now();
const failed = [];
const tag = (j) => `${plans.length > 1 ? `${j.plan}-` : ''}${j.style}-${j.seed}`;

/** One process, taking jobs until there are none left. */
function worker(queue) {
  return new Promise((done) => {
    const p = fork(fileURLToPath(new URL('sim-worker.mjs', import.meta.url)), [pathToFileURL(join(OUT, 'job.mjs')).href]);
    let job;
    const next = () => {
      job = queue.shift();
      if (job) p.send(job);
      else p.disconnect();
    };
    p.on('message', (m) => {
      if (m.kind === 'ready') next();
      else if (m.kind === 'start') writeFileSync(join(out, 'saves', `${tag(job)}-run-${String(m.run).padStart(2, '0')}.txt`), m.save);
      else if (m.kind === 'run') {
        lines[m.id].runs.push(m.result);
        const r = m.result;
        console.log(
          `${tag(job).padEnd(12)} run ${String(r.run).padStart(3)}  ${r.site.padEnd(12)} ${String(r.length).padStart(5)} days  ${String(r.size).padStart(5)} paces  ${r.depth ? `depth ${r.depth}  ` : ''}${r.end}${r.blocker ? `  [${r.blocker.text}]` : ''}`,
        );
      } else if (m.kind === 'replayed') {
        lines[m.id].replayed.push(m.result);
        console.log(
          `${tag(job).padEnd(12)} your run ${m.result.run}: ${m.result.size} paces in ${m.result.days} days, the sim ${m.result.simSize}`,
        );
      } else {
        if (m.kind === 'error') {
          failed.push(`${tag(job)}: ${m.text}`);
          console.error(`${tag(job)} stopped: ${m.text}`);
        }
        next();
      }
    });
    p.on('exit', (code) => {
      if (code) failed.push(`${job ? tag(job) : 'a process'} stopped early (code ${code})`);
      done();
    });
  });
}
await Promise.all(Array.from({ length: Math.min(Number(o.jobs), jobs.length) }, () => worker(jobs)));

const results = {
  made: new Date().toISOString(),
  minutes: Math.round((Date.now() - started) / 6000) / 10,
  options: { runs: shared.runs, days: shared.days, maxDays: shared.maxDays, exact: o.exact, set, from: !!o.from, seeds, styles, plans },
  facts,
  coverage: coverage().missing,
  failed,
  lines,
};
writeFileSync(join(out, 'results.json'), JSON.stringify(results));
writeReport(results, out);
console.log(`\nDone in ${results.minutes} minutes. The report is ${join(out, 'long-sim.html')}.`);
if (failed.length) process.exitCode = 1;
