// The dragon each tick: growing, eating, seasoning, garnishing, its forms and
// raids. Split from dragon.ts, which holds what the economy reads about it.

import { crownGrow } from './ages';
import { GEMS, type MetalId } from './data';
import { growBoost, hoardWanted, isAdult, isJewelled, jewels, look, meatGrowing, meatNeed, seasonCost, seasoningNow } from './dragon';
import { hoardPaces, hoardValue, lairUsable } from './economy';
import { DRAGON_FORMS, formFromSeasoning, JEWELLED, noteElder, noteJewelled, recordForm } from './forms';
import { kindOfDragon } from './kinds';
import { raidReturn } from './raids';
import { openResearch, researchOpen, unlocked } from './research';
import type { GameState } from './state';
import { HOUR, TUNING } from './tuning';

/** Paces an hour it grows while happy. Crowns stay out of growBoost: they cost no more meat. */
export function growRate(state: GameState): number {
  return TUNING.growPerHour * growBoost(state) * adultGrow(state) * crownGrow(state);
}

/** Growth past Adult: a quarter speed on plain meat, more on each seasoning (1 before Adult). */
export function adultGrow(state: GameState): number {
  if (!isAdult(state)) return 1;
  const m = seasoningNow(state);
  return m === 'none' ? TUNING.adultSlow : TUNING.seasonGrow[m];
}

/** Gems the garnish eats a day at its size. */
export function garnishPerDay(state: GameState): number {
  return state.dragon.size * TUNING.garnishPerPaceDay;
}

/** Is the garnish going on its meat? */
export function garnishOn(state: GameState): boolean {
  return state.dragon.garnish && unlocked(state, 'garnish');
}

/** The gem the garnish takes next: the cheapest kind not yet in its hide, else the cheapest it has. */
export function nextGarnish(state: GameState): string | null {
  const have = GEMS.filter((g) => (state.gems[g.id] ?? 0) >= 1);
  const set = jewels(state);
  return (have.find((g) => !set.includes(g.id)) ?? have[0])?.id ?? null;
}

/** Feed it `hours` of garnish. Returns chronicle lines for jewels that set. */
function garnishStep(state: GameState, hours: number): string[] {
  const lines: string[] = [];
  const d = state.dragon;
  d.garnishDue += (garnishPerDay(state) * hours) / 24;
  for (let guard = 0; guard < 1000 && d.garnishDue >= 1; guard++) {
    const id = nextGarnish(state);
    if (!id) {
      d.garnishDue = Math.min(d.garnishDue, 1);
      break;
    }
    d.garnishDue -= 1;
    const wasJewelled = isJewelled(state);
    state.gems[id] = (state.gems[id] ?? 0) - 1;
    d.eaten[id] = (d.eaten[id] ?? 0) + 1;
    if (d.eaten[id] === TUNING.jewelEaten) {
      const name = GEMS.find((g) => g.id === id)!.name.toLowerCase();
      lines.push(`A ${name} has set in the dragon's scales. It keeps turning so the light catches it.`);
      if (!wasJewelled && isJewelled(state)) {
        d.jewelled = true;
        const first = recordForm(state, JEWELLED);
        noteJewelled(state, jewels(state).length, first);
        lines.push(
          `The dragon's hide is so full of jewels it glitters in the dark. The explorers say they can find gems by the light of it.${first ? ' A new entry for the bestiary. The kobolds will remember what it taught them in every warren after this one.' : ''}`,
        );
      }
    }
  }
  return lines;
}

/** The biggest the lair lets it be, with the hoard taking its share first. */
export function lairRoom(state: GameState): number {
  return Math.max(0, lairUsable(state) - hoardPaces(state));
}

/** Said the first time each seasoning goes into its meat in a run. */
const SEASON_LINES: Record<MetalId, string> = {
  copper: "The kobolds started mixing copper into the dragon's meat. It crunches. The dragon grows like it used to.",
  silver: 'The silver has made the meat look fancy. The kobolds have started calling it a roast.',
  gold: "The kobolds have started adding gold to the dragon's meat. It hasn't seemed to notice, apart from growing faster.",
  platinum: 'The dragon is eating platinum now. The kobolds serve it very carefully, on the good plate.',
};

export interface DragonStepResult {
  lines: string[];
  died: number;
  hatched: boolean;
}

export function dragonStep(state: GameState, dt: number, t: number, rand: () => number): DragonStepResult {
  const out: DragonStepResult = { lines: [], died: 0, hatched: false };
  const d = state.dragon;
  if (!d.hatched) {
    if (hoardValue(state) >= TUNING.hatchWorth) {
      d.hatched = true;
      d.hatchedAt = t;
      d.size = TUNING.hatchSize;
      out.hatched = true;
      const kind = kindOfDragon(state);
      out.lines.push(
        kind
          ? `The egg cracks! A very small ${kind.name} curls up on the copper, and looks around for something to eat.`
          : 'The egg cracks! A wyrmling curls up on the copper, and looks around for something to eat.',
      );
    }
    return out;
  }
  if (d.raid) {
    if (t >= d.raid.until) {
      const r = raidReturn(state, t, rand);
      out.lines.push(...r.lines);
      out.died += r.died;
    } else {
      d.why = 'away';
      return out;
    }
  }
  const h = dt / HOUR;
  // it eats whether or not it grows: its plain amount while the hoard or the lair holds it back,
  // and more while it grows (resting after a raid counts: it grows then too)
  const stuck = hoardValue(state) < hoardWanted(state) ? 'hoard' : d.size >= lairRoom(state) - 1e-9 ? 'lair' : null;
  const want = (stuck ? meatNeed(state) : meatGrowing(state)) * h;
  const fed = state.res.meat >= want - 1e-9;
  // short of what growing takes, it doesn't grow, and eats only its plain amount
  state.res.meat = Math.max(0, state.res.meat - (fed ? want : meatNeed(state) * h));
  if (!fed) d.why = 'hungry';
  else if (stuck) d.why = stuck;
  else if (t < d.restUntil) d.why = 'resting';
  else d.why = null;
  if (d.why === null || d.why === 'resting') {
    // past Adult it eats its seasoning while it grows
    if (isAdult(state)) {
      const m = seasoningNow(state);
      if (m !== 'none') {
        state.res[m] = Math.max(0, state.res[m] - seasonCost(state, m) * h);
        if (!d.seasoned[m]) out.lines.push(SEASON_LINES[m]);
      }
      d.seasoned[m] = (d.seasoned[m] ?? 0) + h;
    }
    if (garnishOn(state)) out.lines.push(...garnishStep(state, h));
    const before = look(d.size);
    d.size = Math.min(lairRoom(state), d.size + growRate(state) * h);
    const after = look(d.size);
    if (after !== before) {
      out.lines.push(`The dragon has grown into ${/^[AEIOU]/.test(after.name) ? 'an' : 'a'} ${after.name.toLowerCase()}.`);
      if (before.from < TUNING.adultSize && after.from >= TUNING.adultSize)
        out.lines.push('The dragon has stopped growing out and started growing opinions. It grows much slower now.');
    }
    // Elder: the first evolution, into the form of what it ate most
    if (!d.form && d.size >= TUNING.elderSize - 1e-9) {
      const m = formFromSeasoning(state);
      d.form = m;
      const def = DRAGON_FORMS[m];
      const first = recordForm(state, def);
      noteElder(state, def, first);
      out.lines.push(
        `The dragon shed its scales and grew new ones, the colour of ${m}. It is a ${def.name.toLowerCase()} now. ${def.text}${first ? ' A new entry for the bestiary. The kobolds will remember what it taught them in every warren after this one.' : ''}`,
      );
    }
  }
  if (!researchOpen(state) && d.size >= TUNING.researchSize - 1e-9 && openResearch(state)) {
    out.lines.push('The dragon explained the scientific method. The kobolds took notes, ate some of the notes, and opened a laboratory.');
  }
  return out;
}
