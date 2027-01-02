// Milestones and challenges: reaching one, finishing a challenge, and the
// raid wins that count towards them. Split from legacy.ts so raids and the
// kogoat can note a win without importing the whole new-run code.

import { challengeOn, CHALLENGES, hasMilestone, milestoneDef } from './heirlooms';
import { findJar } from './snails';
import type { GameState } from './state';
import { TUNING } from './tuning';

const L = TUNING.legacy;

/** Mark a milestone reached. Returns chronicle lines (none if it was already reached). */
export function reach(state: GameState, id: string): string[] {
  const leg = state.legacy;
  if (leg.milestones.includes(id) || !milestoneDef(id)) return [];
  leg.milestones.push(id);
  leg.reached.push(id);
  leg.points += L.milestonePoints;
  return [`${milestoneDef(id)!.text} The heirloom comes into its own with the next warren.`];
}

/** A raid was won: note the place, and the milestone if it has one. */
export function noteRaidWin(state: GameState, target: string, t: number): string[] {
  const leg = state.legacy;
  if (!leg.beaten.includes(target)) leg.beaten.push(target);
  const out: string[] = [];
  if (milestoneDef(`raid:${target}`)) out.push(...reach(state, `raid:${target}`));
  if (target === 'market-town' && challengeOn(state, 'hurry')) out.push(...finishChallenge(state));
  if (target === 'ancient-keep' && !leg.hourglass) {
    leg.hourglass = true;
    out.push(
      'The dragon came back from the ancient keep with a cracked hourglass. The sand runs both ways. The Chief turned it over and remembered being younger. Then the Chief turned it over again and remembered being older, which was worse. From now on, a new warren can descend from any warren before it.',
    );
  }
  if (target === 'wizard-tower') {
    const jar = findJar(state, t);
    if (jar) out.push(jar);
  }
  return out;
}

export function finishChallenge(state: GameState): string[] {
  const c = state.legacy.challenge;
  if (!c || c.status !== 'on') return [];
  c.status = 'done';
  const def = CHALLENGES.find((x) => x.id === c.id);
  const first = !hasMilestone(state, `challenge:${c.id}`);
  if (first) state.legacy.points += L.challengePoints;
  if (first) state.legacy.challengeRuns[c.id] = state.legacy.run;
  return [`Challenge done: ${def?.name ?? c.id}.`, ...reach(state, `challenge:${c.id}`)];
}
