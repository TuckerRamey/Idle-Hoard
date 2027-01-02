// Moots (plans/age-of-dragons.md): the dragons gather at the warren, eat
// everything, and brag. Each one settles a contest against the season's best
// rival. The kobolds only call one they'd win, so there's no luck in it: it
// costs pride, a great deal of meat and, in later seasons, the good chalices.

import { contestWon, inDragons, seasonOpen, wonIn } from './ages';
import { capacity, hoardValue } from './economy';
import { dazzle, entrant, pageantStep } from './pageant';
import { type Contest, CONTESTS, contestKey, rivalIn, rivalScore } from './rivals';
import { population, roomSize } from './rooms';
import type { GameState } from './state';
import { HOUR, TUNING } from './tuning';

const D = TUNING.dragons;
const n = (x: number) => Math.ceil(x).toLocaleString('en-US');

/** The warren's own number in a contest. */
export function ourScore(state: GameState, contest: Contest): number {
  switch (contest) {
    case 'hoard':
      return hoardValue(state);
    case 'wingspan':
      return state.dragon.size;
    case 'warren':
      return warrenScore(state);
    case 'pageant':
      return dazzle(state).total;
  }
}

/** Kobolds, and the paces dug outside the lair (a big lair is the hoard's business). */
export function warrenScore(state: GameState): number {
  let paces = 0;
  for (const id of Object.keys(state.rooms)) if (id !== 'lair') paces += roomSize(state, id);
  return population(state) + paces / D.pacesPerPoint;
}

/** Would the warren win this contest now? */
export function ahead(state: GameState, contest: Contest): boolean {
  return ourScore(state, contest) >= rivalScore(state.legacy.season, contest);
}

/** Meat the guests eat: each a few hours' worth for a dragon as big as the season's biggest. */
export function feastMeat(season: number): number {
  return Math.round(D.guests * D.guestHours * TUNING.meatPerPace * rivalScore(season, 'wingspan') ** TUNING.meatExponent);
}

/** Iron chalices that have to be on the hoard for the guests to drink from. They go back after. */
export function chalicesWanted(season: number): number {
  return D.chalices * (Math.max(1, season) - 1);
}

/** What any moot still needs, whichever contest it's for, or null when the warren could host one. */
export function hostBlocked(state: GameState): string | null {
  const { season } = state.legacy;
  const m = state.moot;
  if (!inDragons(state)) return 'Moots are only called in the Age of Dragons.';
  if (m.feast) return 'The guests are here now.';
  if (!state.dragon.hatched) return 'The egg has to hatch first.';
  if (m.pride < D.mootPride) return `The dragon needs ${D.mootPride} pride to call a moot (${m.pride} now).`;
  const meat = feastMeat(season);
  if (state.res.meat < meat)
    return capacity(state, 'meat') < meat
      ? `The guests eat ${n(meat)} meat, and the pens only have room to store ${n(capacity(state, 'meat'))}. Dig the pens bigger.`
      : `The guests eat ${n(meat)} meat (${Math.floor(state.res.meat).toLocaleString('en-US')} in store).`;
  const cups = chalicesWanted(season);
  if (state.craft.art.made.chalice < cups)
    return `The guests expect ${cups} iron chalices on the hoard to drink from (${state.craft.art.made.chalice} now). Makers with nothing else to do make them.`;
  if (state.dragon.raid) return 'The dragon is away raiding.';
  return null;
}

/** Why a moot can't be called for this contest right now, or null if it can. */
export function mootBlocked(state: GameState, contest: Contest): string | null {
  const { season } = state.legacy;
  if (inDragons(state) && contestWon(state, season, contest)) return 'Won.';
  if (inDragons(state) && !state.moot.feast) {
    if (contest === 'pageant' && !entrant(state)) return 'Nobody is entered yet.';
    if (!ahead(state, contest)) return `${rivalIn(season, contest).name} would win.`;
  }
  return hostBlocked(state);
}

/** Call a moot. The guests arrive at once, and the contest is settled when they've eaten. */
export function callMoot(state: GameState, contest: Contest, t: number): string[] | null {
  if (mootBlocked(state, contest)) return null;
  state.moot.pride -= D.mootPride;
  state.res.meat -= feastMeat(state.legacy.season);
  state.moot.feast = { contest, until: t + D.feastHours * HOUR * 1000 };
  const rival = rivalIn(state.legacy.season, contest).name;
  return [`${rival} and three other dragons have come to the moot. The kobolds are carrying meat. They are carrying all of the meat.`];
}

/** Each step: the guests go home and the contest is won; then the pageant's own business. */
export function mootStep(state: GameState, t: number, rand: () => number): string[] {
  if (!inDragons(state)) return [];
  const out: string[] = [];
  const f = state.moot.feast;
  if (f && t >= f.until) {
    state.moot.feast = null;
    out.push(...win(state, f.contest));
  }
  out.push(...pageantStep(state, t, rand));
  return out;
}

function win(state: GameState, contest: Contest): string[] {
  const { season, dragons } = state.legacy;
  if (contestWon(state, season, contest)) return [];
  const rival = rivalIn(season, contest).name;
  const out = [WON[contest].replaceAll('{rival}', rival).replaceAll('{kobold}', entrant(state)?.name ?? 'The entrant')];
  dragons.won.push(contestKey(season, contest));
  const left = CONTESTS.length - wonIn(state, season);
  if (left) out.push(`That is ${CONTESTS.length - left} of the ${CONTESTS.length} contests of season ${season}.`);
  else
    out.push(
      `Every contest of season ${season} is won, and the other dragons have made yours a crown. It is slightly too small. Every dragon from now on wants a little less hoard and grows a little faster. The next warren in this age starts season ${seasonOpen(state)}.`,
    );
  return out;
}

const WON: Record<Contest, string> = {
  hoard: '{rival} counted your hoard, then counted it again, then asked to sit down. The hoard contest is won.',
  wingspan:
    '{rival} stretched out its wings. Your dragon stretched out its wings. {rival} folded its wings up again. The wingspan contest is won.',
  warren: '{rival} took a wrong turn on the way to the snacks and was lost in your tunnels for an hour. The warren contest is won.',
  pageant: '{kobold} walked down the hall, turned, and walked back. {rival} wept a little. The pageant is won.',
};
