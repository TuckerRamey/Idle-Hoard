// The kobold job sim (`npm run sim:assignments`): its config, how it shares
// kobolds out, that a short run plays the same twice, and the report.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, JOBS, MAX_SPLITS, parseConfig, parseSettings, PRESETS, type Split } from '../sim/assignments/config';
import { apportion } from '../sim/assignments/player';
import { escapeHtml, niceTicks, renderReport, tickLabel } from '../sim/assignments/report';
import { runAll, runSplit, sampleEvery } from '../sim/assignments/run';
import { compact, formatHour, ranked, summarize } from '../sim/assignments/summary';

const preset = (id: string) => PRESETS.find((p) => p.id === id)!;
const short = { ...DEFAULT_SETTINGS, days: 1, everyMinutes: 60 };

describe('config', () => {
  it('runs every preset when there is no config file', () => {
    const c = parseConfig(null);
    expect(c.splits.map((s) => s.id)).toEqual(PRESETS.map((p) => p.id));
    expect(c.settings).toEqual(DEFAULT_SETTINGS);
  });

  it('presets have their own ids and fit in the report', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    expect(PRESETS.length).toBeLessThanOrEqual(MAX_SPLITS);
    for (const p of PRESETS) for (const job of Object.keys(p.weights)) expect(JOBS).toContain(job);
  });

  it('reads presets by id, custom splits and settings', () => {
    const c = parseConfig(
      JSON.stringify({
        settings: { days: 3, seed: 11 },
        splits: ['balanced', { name: 'All on the lab!', weights: { lab: 5, digging: 1 } }],
      }),
    );
    expect(c.settings.days).toBe(3);
    expect(c.settings.seed).toBe(11);
    expect(c.settings.everyMinutes).toBe(DEFAULT_SETTINGS.everyMinutes);
    expect(c.splits[0]).toEqual(preset('balanced'));
    expect(c.splits[1]).toMatchObject({ id: 'all-on-the-lab', mode: 'split', essentials: true, weights: { lab: 5, digging: 1 } });
  });

  it('says what is wrong with a bad config', () => {
    const bad = (x: unknown) => () => parseConfig(JSON.stringify(x));
    expect(bad({ splits: ['nope'] })).toThrow(/No preset split called "nope"/);
    expect(bad({ splits: [{ name: 'x', weights: { cooking: 1 } }] })).toThrow(/unknown job "cooking"/);
    expect(bad({ splits: [{ name: 'x', weights: { lab: -1 } }] })).toThrow(/0 or more/);
    expect(bad({ splits: [{ name: 'x', weights: {} }] })).toThrow(/at least one job/);
    expect(bad({ splits: ['balanced', 'balanced'] })).toThrow(/share the id/);
    expect(bad({ splits: Array.from({ length: MAX_SPLITS + 1 }, (_, i) => ({ name: `s${i}`, weights: { lab: 1 } })) })).toThrow(/At most/);
    expect(bad({ settings: { days: 0 } })).toThrow(/days/);
    expect(bad({ settings: { speed: 2 } })).toThrow(/Unknown setting "speed"/);
    expect(() => parseConfig('[1, 2]')).toThrow(/JSON object/);
  });

  it('takes command-line settings as text', () => {
    expect(parseSettings({ days: '14', seed: '3' })).toMatchObject({ days: 14, seed: 3 });
    expect(() => parseSettings({ days: 'lots' })).toThrow(/must be a number/);
  });
});

describe('sharing kobolds out', () => {
  const items = (...ws: [number, number][]) => ws.map(([weight, cap]) => ({ weight, cap, got: 0 }));

  it('splits by weight in whole kobolds, all of them', () => {
    const it3 = items([1, Infinity], [2, Infinity], [1, Infinity]);
    expect(apportion(10, it3)).toBe(0);
    expect(it3.map((i) => i.got).reduce((a, b) => a + b)).toBe(10);
    expect(it3[1]!.got).toBe(5);
  });

  it('gives what a full job cannot take to the others, and returns what fits nowhere', () => {
    const full = items([10, 2], [1, Infinity]);
    expect(apportion(20, full)).toBe(0);
    expect(full.map((i) => i.got)).toEqual([2, 18]);
    const capped = items([1, 3], [1, 4]);
    expect(apportion(10, capped)).toBe(3);
    expect(capped.map((i) => i.got)).toEqual([3, 4]);
  });

  it('gives nothing to a job with no weight', () => {
    const z = items([0, Infinity], [1, Infinity]);
    apportion(7, z);
    expect(z.map((i) => i.got)).toEqual([0, 7]);
  });
});

describe('a short run', () => {
  const balanced = runSplit(preset('balanced'), short);

  it('plays the same twice from the same seed', () => {
    const again = runSplit(preset('balanced'), short);
    expect(again.samples).toEqual(balanced.samples);
    expect(again.milestones).toEqual(balanced.milestones);
  });

  it('runs the whole stretch and the warren grows', () => {
    expect(balanced.samples[0]!.hour).toBe(0);
    expect(balanced.final.hour).toBe(24);
    expect(balanced.final.kobolds).toBeGreaterThan(balanced.samples[0]!.kobolds);
    expect(balanced.milestones.find((m) => m.id === 'hatch')!.hour).not.toBeNull();
    const hours = balanced.samples.map((s) => s.hour);
    expect(hours).toEqual([...hours].sort((a, b) => a - b));
  });

  it('counts every crowd kobold in some job', () => {
    for (const s of balanced.samples) {
      const counted = Object.values(s.jobs).reduce((a, b) => a + b, 0);
      expect(counted).toBeLessThanOrEqual(s.kobolds);
      // named kobolds at a seat that isn't a job (the crafting bench) are the only ones left out
      expect(s.kobolds - counted).toBeLessThanOrEqual(3);
    }
  });

  it('the game-default split lets the game place everyone', () => {
    const g = runSplit(preset('game-default'), short);
    expect(g.final.kobolds).toBeGreaterThan(5);
    expect(g.overflowHours).toBe(0);
  });

  it('a split with the essentials off can go hungry', () => {
    const starved: Split = { id: 'x', name: 'No fields', description: '', mode: 'split', weights: { grove: 1 }, essentials: false };
    const r = runSplit(starved, short);
    expect(r.hungryHours).toBeGreaterThan(0);
    expect(r.jobHours.fields).toBe(0);
  });
});

describe('the report', () => {
  const sim = runAll(
    { settings: short, splits: [preset('balanced'), { ...preset('raiding'), name: 'Raid <b>&</b> run' }] },
    { version: '0.1.0', made: 'today' },
  );

  it('ranks by hoard worth and says who did best', () => {
    const best = ranked(sim.results)[0]!;
    expect(summarize(sim)[0]).toContain(best.split.name);
  });

  it('is one page with a chart per measure and escapes names', () => {
    const html = renderReport(sim);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html.match(/<svg /g)!.length).toBe(11);
    expect(html).toContain('Raid &lt;b&gt;&amp;&lt;/b&gt; run');
    expect(html).not.toContain('Raid <b>');
    expect(html).not.toMatch(/<script src=|<link /);
  });

  it('formats numbers and times for people', () => {
    expect(formatHour(29)).toBe('1d 5h');
    expect(formatHour(4.5)).toBe('4h 30m');
    expect(formatHour(null)).toBe('not reached');
    expect(compact(12_718_912)).toBe('12.7M');
    expect(compact(23_506)).toBe('23.5k');
    expect(tickLabel(100_000_000)).toBe('100M');
    expect(tickLabel(2_500)).toBe('2,500');
    expect(niceTicks(87)).toEqual([0, 25, 50, 75, 100]);
    expect(escapeHtml(`"it's"`)).toBe('&quot;it&#39;s&quot;');
    expect(sampleEvery(7)).toBe(1);
    expect(sampleEvery(30)).toBe(3);
  });
});
