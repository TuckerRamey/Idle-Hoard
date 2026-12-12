// The dragon. The egg hatches once the hoard is worth enough. After that it
// grows for as long as it's happy: fed on meat, with a hoard big enough for
// its size, and room in the lair. The bigger it gets, the more meat and the
// much bigger a hoard it needs. At Adult the hoard it needs rises more gently,
// but it grows at a quarter speed unless the kobolds season its meat with
// metal (Spiced meat), which costs a little of the hoard each day.

import { DRAGON_LOOKS, GEMS, METALS, resourceDef, type MetalId } from './data';
import { hoardPaces, hoardValue, lairUsable } from './economy';
import { raidReturn } from './raids';
import { kogoatRoomBonus } from './kogoat';
import { friendGrow, scaleGrow, scaleMeat } from './heirlooms';
import { mult, openResearch, researchOpen, unlocked } from './research';
import { DRAGON_FORMS, JEWELLED, formFromSeasoning, noteElder, noteJewelled, recordForm } from './forms';
import type { GameState, Seasoning } from './state';
import { HOUR, TUNING } from './tuning';

/** Meat per hour the dragon eats at its size while it isn't growing (stuck on the hoard or the lair). */
export function meatNeed(state: GameState, size = state.dragon.size): number {
  if (!state.dragon.hatched) return 0;
  return TUNING.meatPerPace * size ** TUNING.meatExponent * mult(state, 'dragonMeat') * scaleMeat(state);
}

/**
 * Meat per hour while it grows: the resting amount × its growth boosts
 * (research, the Kogoat on the hoard, heirlooms, Dragon-friend), so meat per
 * pace grown stays the same. Past Adult the seasoning's speed-up (and plain
 * meat's slow-down) doesn't count.
 */
export function meatGrowing(state: GameState, size = state.dragon.size): number {
  return meatNeed(state, size) * growBoost(state);
}

/** What it eats an hour right now: the growing amount unless something other than meat stops it growing. */
export function meatNow(state: GameState): number {
  const why = state.dragon.why;
  return why === 'hoard' || why === 'lair' ? meatNeed(state) : meatGrowing(state);
}

/** Every growth boost but the past-Adult seasoning: ×1 with none. */
export function growBoost(state: GameState): number {
  // the Kogoat on the hoard: the dragon grows faster, mostly out of spite
  return mult(state, 'grow') * scaleGrow(state) * friendGrow(state) * (1 + kogoatRoomBonus(state, 'lair'));
}

/** Paces an hour it grows while happy. */
export function growRate(state: GameState): number {
  return TUNING.growPerHour * growBoost(state) * adultGrow(state);
}

/** Is it Adult yet? */
export function isAdult(state: GameState, size = state.dragon.size): boolean {
  return state.dragon.hatched && size >= TUNING.adultSize - 1e-9;
}

/** Growth past Adult: a quarter speed on plain meat, more on each seasoning (1 before Adult). */
export function adultGrow(state: GameState): number {
  if (!isAdult(state)) return 1;
  const m = seasoningNow(state);
  return m === 'none' ? TUNING.adultSlow : TUNING.seasonGrow[m];
}

/** Worth of metal the seasoning eats an hour at the dragon's size. */
export function seasonWorthPerHour(state: GameState): number {
  return (hoardNeed(state.dragon.size) * TUNING.seasonCostPerDay) / 24;
}

/** How much of a metal the seasoning eats an hour. */
export function seasonCost(state: GameState, metal: MetalId): number {
  return seasonWorthPerHour(state) / resourceDef(metal).value!;
}

/**
 * The seasoning going into its meat right now: the chosen metal, or if that's
 * run out the next one down the kobolds have an hour of, else plain meat.
 */
export function seasoningNow(state: GameState): Seasoning {
  const chosen = state.dragon.seasoning;
  if (chosen === 'none' || !unlocked(state, 'seasoning')) return 'none';
  for (let i = METALS.indexOf(chosen); i >= 0; i--) {
    const m = METALS[i];
    if (state.res[m] >= seasonCost(state, m)) return m;
  }
  return 'none';
}

// ---------- the gem garnish and the jewelled hide ----------

/** Gem kinds set in its hide this run: each one it has eaten jewelEaten of. */
export function jewels(state: GameState): string[] {
  return GEMS.filter((g) => (state.dragon.eaten[g.id] ?? 0) >= TUNING.jewelEaten).map((g) => g.id);
}

/** Shine from the jewels in its hide (1 with none). */
export function jewelShine(state: GameState): number {
  return 1 + TUNING.jewelShine * jewels(state).length;
}

/** Jewelled: enough jewels in its hide, on top of whatever form it takes. */
export function isJewelled(state: GameState): boolean {
  return jewels(state).length >= TUNING.jewelledAt;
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
    state.gems[id] -= 1;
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

/** Hoard worth it needs to keep growing at a size: ×hoardNeedGrowth every step, then more gently past Adult. */
export function hoardNeed(size: number): number {
  const steep = Math.min(Math.max(0, size - TUNING.hatchSize), TUNING.adultSize - TUNING.hatchSize);
  const gentle = Math.max(0, size - TUNING.adultSize);
  return (
    TUNING.hoardNeedBase *
    TUNING.hoardNeedGrowth ** (steep / TUNING.hoardNeedStep) *
    TUNING.adultNeedGrowth ** (gentle / TUNING.hoardNeedStep)
  );
}

/** The biggest the lair lets it be, with the hoard taking its share first. */
export function lairRoom(state: GameState): number {
  return Math.max(0, lairUsable(state) - hoardPaces(state));
}

/** The biggest it can grow to with the hoard it has now. */
export function sizeForHoard(worth: number): number {
  if (worth < TUNING.hoardNeedBase) return TUNING.hatchSize;
  const atAdult = hoardNeed(TUNING.adultSize);
  if (worth <= atAdult)
    return TUNING.hatchSize + (TUNING.hoardNeedStep * Math.log(worth / TUNING.hoardNeedBase)) / Math.log(TUNING.hoardNeedGrowth);
  return TUNING.adultSize + (TUNING.hoardNeedStep * Math.log(worth / atAdult)) / Math.log(TUNING.adultNeedGrowth);
}

export function look(size: number) {
  let l = DRAGON_LOOKS[0];
  for (const x of DRAGON_LOOKS) if (size >= x.from) l = x;
  return l;
}

/** Seconds until research opens, or 0 once it has (or null before hatching). */
/** Paces the dragon must still grow before it teaches science: 0 once taught, null while an egg. */
export function researchPacesLeft(state: GameState): number | null {
  if (researchOpen(state)) return 0;
  if (!state.dragon.hatched) return null;
  return Math.max(0, TUNING.researchSize - state.dragon.size);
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
      out.lines.push('The egg cracks! A wyrmling curls up on the copper, and looks around for something to eat.');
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
  const stuck = hoardValue(state) < hoardNeed(d.size) ? 'hoard' : d.size >= lairRoom(state) - 1e-9 ? 'lair' : null;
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
