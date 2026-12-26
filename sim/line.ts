// A whole line of warrens, one after another, carrying over what the game carries over.

import { foundWarren, hoardValue } from '../src/game/economy';
import { formName } from '../src/game/forms';
import { legacyCard, newRunsOpen, pourTomb, sendDownStair } from '../src/game/legacy';
import { population } from '../src/game/rooms';
import { type GameState, newGame } from '../src/game/state';
import { KNOBS } from './knobs';
import { PATHS, pathById, pathOf, type Plan } from './paths';
import { callBack } from './skills/crews';
import { sendOff } from './sendoff';
import { T0 } from './styles';
import type { Ctx, Knobs, Path, Style } from './types';
import { type EndRule, playOn, playWarren, type WarrenResult } from './warren';

export interface RunResult extends WarrenResult {
  run: number;
  path: string;
  site: string;
  /** How far its path had got by its end (the era, the depth). */
  step: number;
  era: number;
  gen: number;
  /** The deepest it got (0 on the surface). */
  depth: number;
  length: number;
  kobolds: number;
  /** The most kobolds at once. */
  peak: number;
  worth: number;
  points: number;
  form: string | null;
  blood: Record<string, number>;
  relics: number;
  works: string[];
}

export interface LineOptions {
  runs: number;
  style: Style;
  seed: number;
  rule: EndRule;
  plan: Plan;
  knobs?: Knobs;
  from?: GameState;
  /** Called with the warren as it starts, before anything is done in it. */
  onStart?(s: GameState): void;
  onRun?(r: RunResult): void;
  /** Stop after this many days of game time in all. */
  maxTotalDays?: number;
}

export function makeCtx(s: GameState, o: { style: Style; path: Path; knobs?: Knobs; now: number }): Ctx {
  return {
    s,
    now: o.now,
    start: s.createdAt,
    gap: 1,
    style: o.style,
    path: o.path,
    knobs: o.knobs ?? KNOBS,
    diary: [],
    trying: false,
    playOn,
  };
}

/** A first warren, as a new player starts it. */
export function firstWarren(seed: number): GameState {
  const s = newGame(T0);
  s.seed = seed;
  foundWarren(s, { name: 'Chief 1' }, T0);
  return s;
}

/** One finished warren in numbers (read before the send-off empties it). */
function summary(c: Ctx, w: WarrenResult): RunResult {
  const { s } = c;
  const leg = s.legacy;
  return {
    ...w,
    run: leg.run,
    path: c.path.id,
    site: leg.site,
    step: c.path.step(s),
    era: leg.era,
    gen: leg.gen,
    depth: leg.site === 'depths' ? leg.depth : 0,
    length: Math.round(((c.now - c.start) / 86_400_000) * 10) / 10,
    kobolds: population(s),
    peak: leg.peakKobolds,
    worth: Math.round(hoardValue(s)),
    points: legacyCard(s).total,
    form: formName(s, s.dragon.jewelled),
    blood: { ...leg.bloodline },
    relics: leg.relics.length,
    works: Object.entries(leg.works)
      .filter(([, x]) => x.doneRun > 0)
      .map(([id]) => id),
  };
}

export function playLine(o: LineOptions): RunResult[] {
  const out: RunResult[] = [];
  let s = o.from ?? firstWarren(o.seed);
  let now = s.lastTick;
  let total = 0;
  for (let i = 0; i < o.runs; i++) {
    const c = makeCtx(s, { ...o, path: pathOf(s), now });
    o.onStart?.(s);
    const w = playWarren(c, o.rule);
    const r = summary(c, w);
    const open = newRunsOpen(s);
    if (open && i < o.runs - 1) {
      const next = sendOff(c, o.plan.next(s, out.concat(r)));
      r.points = next.legacy.line[next.legacy.line.length - 1]?.points ?? r.points;
      r.works = Object.entries(next.legacy.works)
        .filter(([, x]) => x.doneRun > 0)
        .map(([id]) => id);
      s = next;
    } else if (open) {
      // the last warren's tomb and stair, on a copy, so its points count like the others'
      const last = structuredClone(s);
      callBack(last);
      pourTomb(last, 1);
      sendDownStair(last, last.idle, c.now);
      r.points = legacyCard(last).total;
    }
    now = c.now;
    out.push(r);
    o.onRun?.(r);
    total += r.length;
    if (!open || (o.maxTotalDays && total >= o.maxTotalDays)) break;
  }
  return out;
}

export { PATHS, pathById };
