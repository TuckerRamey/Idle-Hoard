// One warren, from the egg to the send-off: the player looks in, does
// everything it wants to, and lets the game's own clock run to the next time.

import { hoardValue } from '../src/game/economy';
import { newRunsOpen } from '../src/game/legacy';
import { unlocked } from '../src/game/research';
import { population } from '../src/game/rooms';
import type { GameState } from '../src/game/state';
import { advanceTo } from '../src/game/tick';
import { colonies } from './skills/colonies';
import { callBack, crews } from './skills/crews';
import { dragon } from './skills/dragon';
import { leaders } from './skills/leaders';
import { raids } from './skills/raids';
import { research } from './skills/research';
import { rooms } from './skills/rooms';
import { workshop } from './skills/workshop';
import { nextVisit, gapAfter } from './styles';
import type { Ctx, DiaryLine, Skill } from './types';
import { dayOf, HOUR_MS, note } from './util';

export const SKILLS: Skill[] = [leaders, workshop, dragon, research, rooms, colonies, raids];

/** Everything the player does at one check-in. */
export function visit(c: Ctx) {
  c.gap = gapAfter(c);
  callBack(c.s);
  // the path first: a warren ready to move on goes before the dragon is sent off raiding
  c.path.visit(c);
  for (const k of SKILLS) k.visit(c);
  crews.visit(c);
}

/** More kobolds than any warren can use. Eggs from raids hatch bed or no bed, and past this the numbers run away in hours. */
const OVERRUN = 20_000;

/** Let the game's clock run, an hour at a time. Stops early if the warren is overrun, and says so. */
function pass(c: Ctx, until: number): boolean {
  while (c.now < until) {
    c.now = Math.min(until, c.now + HOUR_MS);
    advanceTo(c.s, c.now);
    if (population(c.s) > OVERRUN) return false;
  }
  return true;
}

/** Play on, checking in now and at every check-in until `until`. */
export function playOn(c: Ctx, until: number) {
  visit(c);
  for (;;) {
    const next = nextVisit(c.style, c.start, c.now);
    if (next >= until) break;
    if (!pass(c, next)) return;
    visit(c);
  }
  pass(c, until);
}

export interface Day {
  day: number;
  size: number;
  kobolds: number;
  worth: number;
  research: number;
  died: number;
  depth: number;
}

export interface WarrenResult {
  /** The dragon's size at the end. */
  size: number;
  days: Day[];
  /** Hours into the run each thing first happened. */
  firsts: Record<string, number>;
  /** Share of the check-ins the dragon spent held back by each thing ('' while it was growing). */
  held: Record<string, number>;
  diary: DiaryLine[];
  /** Why the run ended. */
  end: string;
  /** What was in the way when it ended, if anything. */
  blocker: { wall: string; text: string } | null;
}

export interface EndRule {
  /** End after this many days, whatever is going on (0: end when the dragon has nearly stopped growing). */
  fixedDays: number;
  /** The longest a warren goes on. */
  maxDays: number;
}

/** Things worth timing, read off the warren after each check-in. */
function watch(c: Ctx, firsts: Record<string, number>) {
  const { s } = c;
  const hours = Math.round(((c.now - c.start) / 3_600_000) * 10) / 10;
  const first = (id: string, text: string) => {
    if (firsts[id] !== undefined) return;
    firsts[id] = hours;
    note(c, text);
  };
  if (s.dragon.hatched) first('hatched', 'The egg hatched');
  if (s.research.done.includes('scientific-method')) first('research', 'Research opened');
  if (s.dragon.size >= 200) first('adult', 'The dragon is Adult');
  if (unlocked(s, 'seasoning')) first('seasoned', "The dragon's meat is seasoned");
  if (s.dragon.form) first('elder', `The dragon is an Elder (${s.dragon.form})`);
  if (s.dragon.trueForm) first('ancient', `The dragon took its true form (${s.dragon.trueForm})`);
  if (s.dragon.jewelled) first('jewelled', 'The dragon is jewelled');
  for (const id of s.legacy.beaten) first(`beat:${id}`, `Beat: ${id.replace(/-/g, ' ')}`);
  for (const id of Object.keys(s.dragon.wins)) if (id.startsWith('deep-')) first(`beat:${id}`, `Beat: ${id.slice(5).replace(/-/g, ' ')}`);
  for (const id of s.legacy.earned) first(`earned:${id}`, `Earned: ${id.replace(/-/g, ' ')}`);
  if (newRunsOpen(s)) first('next-warren', 'The next warren can start');
  if (s.legacy.site === 'depths') first(`depth:${s.legacy.depth}`, `Reached depth ${s.legacy.depth}`);
}

/** How far a warren has got, in one number that only stops rising when it's stuck. */
function progress(s: GameState): number {
  return s.dragon.size + (s.legacy.site === 'depths' ? 60 * s.legacy.depth + (s.legacy.stairFound ? 30 : 0) : 0);
}

/** Play a warren until it ends. The context is left at the end of the run, ready for the send-off. */
export function playWarren(c: Ctx, rule: EndRule): WarrenResult {
  const { s } = c;
  const days: Day[] = [];
  const firsts: Record<string, number> = {};
  const held: Record<string, number> = {};
  const track: { day: number; at: number }[] = [];
  const result = (end: string): WarrenResult => ({
    size: Math.round(s.dragon.size),
    days,
    firsts,
    held,
    diary: c.diary,
    end,
    blocker: c.path.blocker(s),
  });
  let nextDay = 1;
  visit(c);
  for (;;) {
    const fine = pass(c, nextVisit(c.style, c.start, c.now));
    watch(c, firsts);
    if (s.dragon.hatched) held[s.dragon.why ?? ''] = (held[s.dragon.why ?? ''] ?? 0) + 1;
    const day = dayOf(c);
    track.push({ day, at: progress(s) });
    if (day >= nextDay) {
      days.push({
        day: nextDay,
        size: Math.round(s.dragon.size),
        kobolds: population(s),
        worth: Math.round(hoardValue(s)),
        research: s.research.done.length,
        died: s.losses.died,
        depth: s.legacy.site === 'depths' ? s.legacy.depth : 0,
      });
      nextDay = Math.floor(day) + 1;
    }
    const open = newRunsOpen(s);
    if (!fine) return result('overrun by its own hatchlings');
    if (rule.fixedDays && day >= rule.fixedDays) return result(open ? `${rule.fixedDays} days were up` : 'stuck');
    if (day >= rule.maxDays) return result(open ? `still going after ${rule.maxDays} days` : 'stuck');
    if (!rule.fixedDays && open && day >= 4 && !s.dragon.raid) {
      const back = (d: number) => track.find((x) => x.day >= day - d)!.at;
      const average = progress(s) / day;
      // past Adult the dragon crawls until its meat is seasoned: that's a wait, not the end
      const waiting =
        s.dragon.size >= 200 && day < 20 && (firsts.seasoned === undefined || c.now - c.start < (firsts.seasoned + 72) * 3_600_000);
      const slow = !waiting && (progress(s) - back(2)) / 2 < average * 0.35;
      const unfinished = c.path.unfinished(s);
      if (slow && !unfinished) return result('the dragon had nearly stopped growing');
      if (slow && day >= 10 && (progress(s) - back(5)) / 5 < average * 0.2) return result(`gave up on: ${unfinished}`);
    }
    visit(c);
  }
}
