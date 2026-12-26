// Choices every path makes at the send-off: what the line keeps, and which
// past warren the next one descends from.

import { childOf } from '../../src/game/bloodline';
import { keepable, keepableAdapt, needsDrop, needsDropAdapt } from '../../src/game/forms';
import { adaptRank, type AdaptationId, isAdaptation } from '../../src/game/sites';
import type { GameState, LineEntry } from '../../src/game/state';
import { TUNING } from '../../src/game/tuning';
import { eraWork, workDone } from '../../src/game/works';

/** Gifts, the most useful first. */
const GIFTS = ['tough-hides', 'silver-tongued', 'gold-hungry', 'platinum-throated', 'sharp-eyed', 'magpie-eyed'];

const weakest = (blood: Record<string, number>, ids: string[]) =>
  ids.filter((x) => blood[x]).sort((a, b) => blood[a]! - blood[b]!)[0] ?? null;

/** Pick the gift and the adaptation the line keeps a rank of. */
export function keepTraits(s: GameState) {
  const leg = s.legacy;
  const gifts = keepable(s).sort((a, b) => Number(!!leg.bloodline[b]) - Number(!!leg.bloodline[a]) || GIFTS.indexOf(a) - GIFTS.indexOf(b));
  leg.keep = null;
  leg.drop = null;
  const gift = gifts.find((g) => !needsDrop(s, g));
  if (gift) leg.keep = gift;
  // the lowest adaptation first, so the line gets three at rank 2 rather than one at 3; the Depths' only when there's room
  const adapts = keepableAdapt(s).sort((a, b) => adaptRank(s, a) - adaptRank(s, b));
  leg.keepAdapt = null;
  leg.dropAdapt = null;
  const a = adapts.find((x) => !needsDropAdapt(s, x));
  if (a) leg.keepAdapt = a;
  else if (adapts[0]) {
    // a full line lets go of a rank 1 it isn't building on
    const drop = weakest(leg.bloodline, Object.keys(leg.bloodline).filter(isAdaptation));
    if (drop && leg.bloodline[drop] === 1) {
      leg.keepAdapt = adapts[0];
      leg.dropAdapt = drop;
    }
  }
}

const strength = (e: LineEntry) => Object.values(e.pass ?? e.blood ?? {}).reduce((a, b) => a + b, 0);

/**
 * The next warren's ancestor. Usually this one. With the hourglass, while this
 * era's work isn't finished, a warren that keeps the line in the era.
 */
export function pickAncestor(s: GameState) {
  const leg = s.legacy;
  leg.ancestor = 0;
  leg.join = 0;
  leg.agesEra = 0;
  const work = eraWork(s);
  if (!leg.hourglass || !work || workDone(s, work.id)) return;
  if (childOf(leg.era, leg.gen).era === leg.era) return;
  const stay = leg.line.filter((e) => childOf(e.era ?? 0, e.gen ?? 0).era === leg.era && (e.era ?? 0) > 0);
  const best = stay.sort((a, b) => strength(b) - strength(a) || b.run - a.run)[0];
  if (best) leg.ancestor = best.run;
}

export const RANK = TUNING.depths.rank;
export type { AdaptationId };
