// Which project next: the most use for its cost. The use is read off what
// the project does, so a new project in the game is weighed without a change here.

import type { ResourceId } from '../../src/game/data';
import { available, isDone, projectCost, RESEARCH, researchOpen, shortOf, startResearch, unlocked } from '../../src/game/research';
import type { ResearchDef } from '../../src/game/research';
import type { GameState } from '../../src/game/state';
import type { Skill } from '../types';
import { note } from '../util';

/** How much each kind of bonus is worth to the warren, for a doubling. */
const USE: Record<string, number> = {
  greens: 5,
  meat: 4,
  wood: 3,
  stone: 3,
  dig: 4,
  explore: 4,
  shinies: 2,
  mining: 7,
  refine: 5,
  research: 8,
  eat: 5,
  beds: 3,
  digCost: 4,
  storage: 1.5,
  ratio: 9,
  danger: 4,
  raidPower: 9,
  raidLoss: 3,
  elder: 3,
  shine: 6,
  grow: 14,
  dragonMeat: 3,
  arrivals: 5,
  gemWorth: 3,
  gems: 2,
  findSize: 3,
  lairDig: 2,
  mishap: 0.6,
  watch: 3,
  stair: 5,
  oil: 1,
};
const UNLOCK: Record<string, number> = {
  iron: 3,
  crafter: 3,
  gear: 6,
  silver: 8,
  gold: 8,
  platinum: 10,
  seasoning: 25,
  garnish: 3,
  colonies: 4,
  deep: 4,
  kitchen: 2,
  'wide-halls': 1,
};

/** What a project is good for by itself. */
export function useOf(p: ResearchDef): number {
  let u = p.start ? 0.6 : 0.3;
  for (const e of p.effects) {
    if (e.kind === 'unlock') u += UNLOCK[e.what] ?? 1;
    else if (e.kind === 'mult') u += (USE[e.target] ?? 1) * Math.abs(Math.log2(e.mult));
    else if (e.kind === 'flat') u += 1.5;
    else if (e.kind === 'lairShare') u += 1;
    else u += (USE[e.kind] ?? 1) * Math.abs(Math.log2(e.mult));
  }
  return u;
}

/** A project's use, with a share of what it opens the way to. */
const REACH = new Map<string, number>();
function reach(p: ResearchDef): number {
  let u = REACH.get(p.id);
  if (u !== undefined) return u;
  u = useOf(p);
  let best = 0;
  for (const q of RESEARCH) if (q.requires.includes(p.id)) best = Math.max(best, reach(q));
  u += best * 0.5;
  REACH.set(p.id, u);
  return u;
}

function ranked(s: GameState): ResearchDef[] {
  // the dragon grows at a quarter speed past Adult until its meat is seasoned: nothing is worth more then
  const rush = !unlocked(s, 'seasoning') ? (isDone(s, 'fat-grubs') ? 'spiced-meat' : '') : '';
  const score = (p: ResearchDef) => (p.id === rush ? 1e9 : 0) + reach(p) / projectCost(s, p).points ** 0.8;
  return RESEARCH.filter((p) => available(s, p)).sort((a, b) => score(b) - score(a));
}

export function bestProject(s: GameState): ResearchDef | undefined {
  return ranked(s).find((p) => !shortOf(s, p).length);
}

/** What the best project still waits for: the warren saves these up, and digs the room that stores them if it can't hold enough. */
export function savingFor(s: GameState): { res: ResourceId; need: number }[] {
  if (!researchOpen(s)) return [];
  const p = ranked(s)[0];
  if (!p) return [];
  const { cost } = projectCost(s, p);
  return shortOf(s, p).map((res) => ({ res, need: cost[res] ?? 0 }));
}

export const research: Skill = {
  name: 'Research',
  visit(c) {
    // saved-up points can finish several in a row
    for (let i = 0; i < 20 && !c.s.research.current; i++) {
      const p = bestProject(c.s);
      if (!p || !startResearch(c.s, p.id)) break;
      note(c, `Research: ${p.name}`);
    }
  },
};
