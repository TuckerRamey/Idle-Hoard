// The report: one self-contained HTML page (no outside scripts or fonts), so
// it opens from a file on any computer. Charts are drawn here as SVG; a small
// script adds the hover readout.

import { JOBS, type Job } from './config';
import type { Sample, SimResult, SplitResult } from './run';
import { compact, formatHour, jobLabel, jobShares, ranked, summarize } from './summary';

interface ChartSpec {
  id: string;
  title: string;
  note?: string;
  value: (s: Sample) => number;
  log?: boolean;
}

const CHARTS: ChartSpec[] = [
  { id: 'worth', title: 'Hoard worth', note: 'Log scale: each line up is ten times the one below.', value: (s) => s.worth, log: true },
  { id: 'kobolds', title: 'Kobolds', value: (s) => s.kobolds },
  { id: 'dragon', title: 'Dragon size (paces)', value: (s) => s.dragon },
  { id: 'research', title: 'Research projects done', value: (s) => s.research },
  { id: 'died', title: 'Kobolds lost (all causes)', value: (s) => s.died },
];

const RESOURCE_CHARTS: ChartSpec[] = [
  { id: 'wood', title: 'Mushroom wood in store', value: (s) => s.res.wood },
  { id: 'stone', title: 'Stone in store', value: (s) => s.res.stone },
  { id: 'greens', title: 'Greens in store', value: (s) => s.res.greens },
  { id: 'meat', title: 'Meat in store', value: (s) => s.res.meat },
  { id: 'iron', title: 'Iron in store', value: (s) => s.res.iron },
  { id: 'copper', title: 'Copper on the hoard', value: (s) => s.res.copper },
];

const W = 640;
const H = 240;
const M = { top: 14, right: 16, bottom: 30, left: 56 };

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** The whole page. */
export function renderReport(sim: SimResult): string {
  const order = ranked(sim.results);
  const hours = sim.settings.days * 24;
  const data = {
    hours: sim.results[0]?.samples.map((s) => s.hour) ?? [],
    splits: sim.results.map((r, i) => ({ name: r.split.name, slot: i + 1 })),
    charts: Object.fromEntries(
      [...CHARTS, ...RESOURCE_CHARTS].map((c) => [c.id, { log: !!c.log, values: sim.results.map((r) => r.samples.map(c.value)) }]),
    ),
  };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Idle Hoard: kobold job splits</title>
<style>${STYLE}</style>
</head>
<body>
<main class="viz-root">
<header>
<h1>Kobold job splits</h1>
<p class="meta">${sim.settings.days} game days per split, seed ${sim.settings.seed}, a check-in every ${sim.settings.everyMinutes} minutes. Idle Hoard ${escapeHtml(sim.meta.version)}, report made ${escapeHtml(sim.meta.made)}.</p>
</header>

<section>
<h2>Summary</h2>
${summarize(sim)
  .map((p) => `<p>${escapeHtml(p)}</p>`)
  .join('\n')}
</section>

<section>
<h2>Results after ${sim.settings.days} days</h2>
<div class="scroll"><table>
<thead><tr><th>Rank</th><th class="left">Split</th><th>Hoard worth</th><th>Kobolds</th><th>Dragon</th><th>Research</th><th>Raids won / sent</th><th>Kobolds lost</th><th>Den full</th><th>Lair full</th><th>Short of greens</th></tr></thead>
<tbody>
${order
  .map(
    (r, i) =>
      `<tr><td>${i + 1}</td><td class="left">${swatch(r, sim)}${escapeHtml(r.split.name)}</td><td>${compact(r.final.worth)}</td><td>${r.final.kobolds}</td><td>${r.final.dragon}</td><td>${r.final.research}</td><td>${r.raidWins} / ${r.raidsSent}</td><td>${r.final.died}</td><td>${hoursText(r.bedsFullHours)}</td><td>${hoursText(r.lairFullHours)}</td><td>${hoursText(r.hungryHours)}</td></tr>`,
  )
  .join('\n')}
</tbody></table></div>
<p class="note">Den full (no beds for newcomers), lair full (no room for the dragon to grow) and short of greens are game hours out of ${hours}.</p>
</section>

<section>
<h2>Milestones</h2>
<p class="note">Time into the run when each split first got there. The quickest in each row is in bold.</p>
<div class="scroll"><table>
<thead><tr><th class="left">Milestone</th>${sim.results.map((r) => `<th>${swatch(r, sim)}${escapeHtml(r.split.name)}</th>`).join('')}</tr></thead>
<tbody>
${milestoneRows(sim)}
</tbody></table></div>
</section>

<section>
<h2>Over time</h2>
${legend(sim)}
<div class="grid">
${CHARTS.map((c) => chart(c, sim)).join('\n')}
</div>
<h3>Resources</h3>
<div class="grid">
${RESOURCE_CHARTS.map((c) => chart(c, sim)).join('\n')}
</div>
</section>

<section>
<h2>Where the kobolds worked</h2>
<p class="note">Share of each split's kobold-hours on each job over the whole run. Darker cells are bigger shares.</p>
<div class="scroll"><table class="shares">
<thead><tr><th class="left">Job</th>${sim.results.map((r) => `<th>${swatch(r, sim)}${escapeHtml(r.split.name)}</th>`).join('')}</tr></thead>
<tbody>
${shareRows(sim)}
</tbody></table></div>
</section>

<section>
<h2>The splits</h2>
<div class="scroll"><table>
<thead><tr><th class="left">Split</th><th class="left">What it does</th><th class="left">Weights</th></tr></thead>
<tbody>
${sim.results.map((r) => `<tr><td class="left">${swatch(r, sim)}${escapeHtml(r.split.name)}</td><td class="left">${escapeHtml(r.split.description)}</td><td class="left">${escapeHtml(weightsText(r))}</td></tr>`).join('\n')}
</tbody></table></div>
<h3>How the sim plays</h3>
<ul>
<li>Every split starts from the same new game with the same seed and runs on the game's own time-passing code (the same code the game runs), so it follows the current rules.</li>
<li>At each check-in everyone is pulled back and handed out again. With essentials on, the moss fields first get enough workers to feed everyone, the pens enough to feed the dragon, and the den ${sim.settings.denDiggers} diggers while it's nearly out of beds. The rest are shared out by the split's weights.</li>
<li>A split in game mode (Game default) places everyone with the game's own Auto, the "where needed" that newcomers use, instead of weights, and keeps its raiding share at home for raids.</li>
<li>A room takes its working spots plus ${sim.settings.diggersPerFullRoom} diggers while wood and stone last; what doesn't fit goes to the other jobs. Discoveries get miners only if they're no more dangerous than ${sim.settings.maxDanger} deaths per kobold-hour. Kobolds nobody wants dig the den and lair.</li>
<li>The raiding share goes at the strongest place it has at least a ${Math.round(sim.settings.minRaidOdds * 100)}% chance to beat, if it makes a party of ${sim.settings.minRaiders} or more. If not, it goes back to work.</li>
<li>Everything else is the same for every split: the cheapest research it can pay for, the first elder who asks for a seat, the first perk offered, crafting kits then gear. The sim doesn't build new rooms, found colonies or start new runs.</li>
</ul>
</section>
<div id="tip" class="tip" hidden></div>
</main>
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

function hoursText(h: number): string {
  return h > 0 ? `${Math.round(h)}h` : '–';
}

function swatch(r: SplitResult, sim: SimResult): string {
  return `<span class="sw s${sim.results.indexOf(r) + 1}" aria-hidden="true"></span>`;
}

function legend(sim: SimResult): string {
  return `<ul class="legend">${sim.results.map((r) => `<li>${swatch(r, sim)}${escapeHtml(r.split.name)}</li>`).join('')}</ul>`;
}

function weightsText(r: SplitResult): string {
  const w = r.split.weights;
  const parts = (Object.keys(w) as Job[]).filter((j) => (w[j] ?? 0) > 0).map((j) => `${jobLabel(j)} ${w[j]}`);
  const head = r.split.mode === 'game' ? 'Game "where needed"; ' : '';
  return `${head}${parts.join(', ') || 'none'}${r.split.essentials ? '' : ' (essentials off)'}`;
}

function milestoneRows(sim: SimResult): string {
  const ids = sim.results[0]?.milestones.map((m) => m.id) ?? [];
  return ids
    .map((id) => {
      const row = sim.results.map((r) => r.milestones.find((m) => m.id === id)!);
      if (row.every((m) => m.hour === null)) return '';
      const best = Math.min(...row.map((m) => m.hour ?? Infinity));
      const cells = row.map((m) =>
        m.hour === null
          ? '<td class="dim">–</td>'
          : m.hour === best
            ? `<td><b>${formatHour(m.hour)}</b></td>`
            : `<td>${formatHour(m.hour)}</td>`,
      );
      return `<tr><td class="left">${escapeHtml(row[0]!.label)}</td>${cells.join('')}</tr>`;
    })
    .filter(Boolean)
    .join('\n');
}

function shareRows(sim: SimResult): string {
  const shares = sim.results.map(jobShares);
  return [...JOBS, 'idle' as const]
    .map((job) => {
      if (shares.every((s) => s[job] < 0.0005)) return '';
      const cells = shares.map((s) => {
        const v = s[job];
        // one hue, light to dark, by share (0 to 60% and up)
        const step = Math.min(6, Math.floor((v / 0.6) * 7));
        return `<td class="q${step}">${v < 0.0005 ? '–' : `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`}</td>`;
      });
      return `<tr><td class="left">${escapeHtml(jobLabel(job))}</td>${cells.join('')}</tr>`;
    })
    .filter(Boolean)
    .join('\n');
}

/** An axis label: 100M, 2.5k, 1,000. */
export function tickLabel(n: number): string {
  const trim = (x: number) => String(Number(x.toFixed(1)));
  if (n >= 1e9) return `${trim(n / 1e9)}B`;
  if (n >= 1e6) return `${trim(n / 1e6)}M`;
  if (n >= 1e4) return `${trim(n / 1e3)}k`;
  return Number(n.toFixed(2)).toLocaleString('en-US');
}

/** Round numbers for an axis: about `n` steps from 0 to max. */
export function niceTicks(max: number, n = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw)!;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  if (out[out.length - 1]! < max) out.push(out[out.length - 1]! + step);
  return out;
}

function chart(spec: ChartSpec, sim: SimResult): string {
  const hours = sim.settings.days * 24;
  const series = sim.results.map((r) => r.samples.map((s) => ({ x: s.hour, y: spec.value(s) })));
  const max = Math.max(1, ...series.flat().map((p) => p.y));
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  let ticks: number[];
  let yOf: (v: number) => number;
  if (spec.log) {
    const top = Math.ceil(Math.log10(max));
    ticks = Array.from({ length: top + 1 }, (_, i) => 10 ** i);
    yOf = (v) => M.top + ph - (Math.log10(Math.max(1, v)) / Math.max(1, top)) * ph;
  } else {
    ticks = niceTicks(max);
    const top = ticks[ticks.length - 1]!;
    yOf = (v) => M.top + ph - (v / top) * ph;
  }
  const xOf = (h: number) => M.left + (h / hours) * pw;
  const dayStep = Math.max(1, Math.ceil(sim.settings.days / 8));
  const days = Array.from({ length: Math.floor(sim.settings.days / dayStep) + 1 }, (_, i) => i * dayStep);
  const grid = ticks
    .map(
      (t) =>
        `<line class="gl" x1="${M.left}" x2="${W - M.right}" y1="${yOf(t).toFixed(1)}" y2="${yOf(t).toFixed(1)}"/><text class="axis" x="${M.left - 8}" y="${(yOf(t) + 4).toFixed(1)}" text-anchor="end">${tickLabel(t)}</text>`,
    )
    .join('');
  const xAxis = days
    .map(
      (d) => `<text class="axis" x="${xOf(d * 24).toFixed(1)}" y="${H - 8}" text-anchor="middle">${d === 0 ? 'start' : `day ${d}`}</text>`,
    )
    .join('');
  const lines = series
    .map(
      (pts, i) =>
        `<path class="line s${i + 1}" d="${pts.map((p, j) => `${j ? 'L' : 'M'}${xOf(p.x).toFixed(1)},${yOf(p.y).toFixed(1)}`).join('')}"/>`,
    )
    .join('');
  const table = valuesTable(spec, sim);
  return `<figure class="chart" data-chart="${spec.id}">
<figcaption>${escapeHtml(spec.title)}${spec.note ? `<span class="note"> ${escapeHtml(spec.note)}</span>` : ''}</figcaption>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(spec.title)} over ${sim.settings.days} days for each split">
<line class="base" x1="${M.left}" x2="${W - M.right}" y1="${M.top + ph}" y2="${M.top + ph}"/>
${grid}${xAxis}${lines}
<line class="cross" x1="0" x2="0" y1="${M.top}" y2="${M.top + ph}" visibility="hidden"/>
<rect class="hit" x="${M.left}" y="${M.top}" width="${pw}" height="${ph}" data-left="${M.left}" data-width="${pw}" data-hours="${hours}"/>
</svg>
${table}
</figure>`;
}

/** The numbers behind a chart, once a day, for anyone who'd rather read them. */
function valuesTable(spec: ChartSpec, sim: SimResult): string {
  const days = Array.from({ length: sim.settings.days + 1 }, (_, d) => d);
  const at = (r: SplitResult, d: number) => {
    const s = r.samples.reduce((best, x) => (Math.abs(x.hour - d * 24) < Math.abs(best.hour - d * 24) ? x : best));
    return compact(spec.value(s));
  };
  return `<details><summary>Show the numbers</summary><div class="scroll"><table>
<thead><tr><th class="left">Split</th>${days.map((d) => `<th>${d === 0 ? 'Start' : `Day ${d}`}</th>`).join('')}</tr></thead>
<tbody>${sim.results.map((r) => `<tr><td class="left">${escapeHtml(r.split.name)}</td>${days.map((d) => `<td>${at(r, d)}</td>`).join('')}</tr>`).join('')}</tbody>
</table></div></details>`;
}

// The reference categorical palette, in its validated order, stepped for light and dark.
const LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const SEQ = ['transparent', '#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced'];

const vars = (cols: string[]) => cols.map((c, i) => `--s${i + 1}:${c};`).join('');

const STYLE = `
.viz-root{color-scheme:light;--surface-1:#ffffff;--surface-2:#f6f6f6;--text-primary:#191919;--text-secondary:#666666;--grid:#e6e6e6;--axis:#bdbdbd;${vars(LIGHT)}}
@media (prefers-color-scheme: dark){.viz-root{color-scheme:dark;--surface-1:#191919;--surface-2:#222222;--text-primary:#efefef;--text-secondary:#9c9c9c;--grid:#2e2e2e;--axis:#555555;${vars(DARK)}}}
*{box-sizing:border-box}
body{margin:0;background:#ffffff}
@media (prefers-color-scheme: dark){body{background:#191919}}
.viz-root{background:var(--surface-1);color:var(--text-primary);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;max-width:1360px;margin:0 auto;padding:24px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:32px 0 8px}h3{font-size:16px;margin:24px 0 8px}
.meta,.note{color:var(--text-secondary);font-size:13px}
section p{max-width:80ch}
.scroll{overflow-x:auto}
table{border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:14px}
th,td{padding:6px 10px;text-align:right;border-bottom:1px solid var(--grid);white-space:nowrap}
th{font-weight:600;color:var(--text-secondary)}
.left{text-align:left}
td.left{white-space:normal}
.dim{color:var(--text-secondary)}
.sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:baseline}
${LIGHT.map((_, i) => `.sw.s${i + 1}{background:var(--s${i + 1})}.line.s${i + 1}{stroke:var(--s${i + 1})}`).join('')}
.legend{list-style:none;padding:0;margin:0 0 8px;display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:20px}
.chart{margin:0}
.chart figcaption{font-weight:600;margin-bottom:4px}
.chart svg{width:100%;height:auto;display:block;overflow:visible}
.chart .gl{stroke:var(--grid);stroke-width:1}
.chart .base{stroke:var(--axis);stroke-width:1}
.chart .axis{fill:var(--text-secondary);font-size:12px}
.chart .line{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
.chart .cross{stroke:var(--text-secondary);stroke-width:1;stroke-dasharray:3 3}
.chart .hit{fill:transparent;cursor:crosshair}
details{margin-top:6px;font-size:13px}summary{cursor:pointer;color:var(--text-secondary)}
.shares td{min-width:84px}
${SEQ.map((c, i) => `.q${i}{background:${c}}`).join('')}
${SEQ.slice(4)
  .map((_, i) => `.q${i + 4}{color:#191919}`)
  .join('')}
@media (prefers-color-scheme: dark){${SEQ.map((_, i) => `.q${i}{background:${i ? `rgba(51,140,237,${(i * 0.13).toFixed(2)})` : 'transparent'};color:var(--text-primary)}`).join('')}}
.tip{position:fixed;pointer-events:none;background:var(--surface-2);color:var(--text-primary);border:1px solid var(--grid);border-radius:6px;padding:8px 10px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.15);z-index:10;font-variant-numeric:tabular-nums}
.tip .row{display:flex;gap:10px;justify-content:space-between}
.tip b{display:block;margin-bottom:2px}
`;

// Hover readout: a dashed line at the nearest sample and every split's value there, biggest first.
const SCRIPT = `
(() => {
  const data = JSON.parse(document.getElementById('data').textContent);
  const tip = document.getElementById('tip');
  const fmt = (n) => {
    const a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toFixed(1) + 'B';
    if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (a >= 1e4) return (n / 1e3).toFixed(1) + 'k';
    return Math.round(n).toLocaleString('en-US');
  };
  const when = (h) => { const d = Math.floor(h / 24); const r = Math.round(h % 24); return d ? d + 'd ' + r + 'h' : r + 'h'; };
  for (const fig of document.querySelectorAll('[data-chart]')) {
    const id = fig.dataset.chart;
    const svg = fig.querySelector('svg');
    const hit = fig.querySelector('.hit');
    const cross = fig.querySelector('.cross');
    const left = +hit.dataset.left, width = +hit.dataset.width, hours = +hit.dataset.hours;
    const show = (e) => {
      const box = svg.getBoundingClientRect();
      const x = ((e.clientX - box.left) / box.width) * svg.viewBox.baseVal.width;
      const h = Math.max(0, Math.min(hours, ((x - left) / width) * hours));
      let i = 0;
      for (let j = 0; j < data.hours.length; j++) if (Math.abs(data.hours[j] - h) < Math.abs(data.hours[i] - h)) i = j;
      const cx = left + (data.hours[i] / hours) * width;
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
      const rows = data.splits.map((s, k) => ({ s, v: data.charts[id].values[k][i] ?? 0 })).sort((a, b) => b.v - a.v);
      tip.replaceChildren();
      const head = document.createElement('b'); head.textContent = when(data.hours[i]); tip.append(head);
      for (const { s, v } of rows) {
        const row = document.createElement('div'); row.className = 'row';
        const name = document.createElement('span');
        const sw = document.createElement('span'); sw.className = 'sw s' + s.slot;
        name.append(sw, s.name);
        const val = document.createElement('span'); val.textContent = fmt(v);
        row.append(name, val); tip.append(row);
      }
      tip.hidden = false;
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      let tx = e.clientX + 14, ty = e.clientY + 14;
      if (tx + tw > innerWidth - 8) tx = e.clientX - tw - 14;
      if (ty + th > innerHeight - 8) ty = e.clientY - th - 14;
      tip.style.left = tx + 'px'; tip.style.top = ty + 'px';
    };
    hit.addEventListener('pointermove', show);
    hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
  }
})();
`;
