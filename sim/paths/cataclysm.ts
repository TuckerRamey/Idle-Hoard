// The Age of Cataclysm. Until the great bell is built, this is the game's
// ordinary line: eras, sites, bloodlines and grand works. The bell, the
// cataclysms and getting ready for them go here once they're in the game.

import { furthestEra, lineageFor } from '../../src/game/bloodline';
import { targetDef, type MetalId } from '../../src/game/data';
import { newRunsOpen, runGateNeeds, runGateText, siteOpen } from '../../src/game/legacy';
import { raidPower, targetPower } from '../../src/game/raids';
import { STARTING_TREE } from '../../src/game/research';
import { goalDone, isAdaptation, siteDef, SITES, TRUE_FORMS } from '../../src/game/sites';
import { population } from '../../src/game/rooms';
import type { GameState } from '../../src/game/state';
import { TUNING } from '../../src/game/tuning';
import type { Blocker, Path } from '../types';
import { workStone } from '../works';
import { keepTraits, pickAncestor, RANK } from './line-choices';

/** Where to settle next: the open site whose adaptation the line needs most. */
function pickSite(s: GameState): string {
  const open = SITES.filter((x) => x.id !== 'depths' && x.adaptation).flatMap((x) => {
    const next = lineageFor(s, x.id);
    return siteOpen(s, x.id, next.era, next.bloodline) ? [{ x, blood: next.bloodline }] : [];
  });
  const room = (blood: Record<string, number>) => Object.keys(blood).filter(isAdaptation).length < TUNING.adaptations.slots;
  const rankOf = (o: (typeof open)[number]) => o.blood[o.x.adaptation!] ?? 0;
  // ones already begun, up to the rank the Depths ask for; then new ones; then the top ranks
  const begun = open.filter((o) => rankOf(o) > 0 && rankOf(o) < RANK);
  const fresh = open.filter((o) => rankOf(o) === 0 && room(o.blood) && o.x.id !== 'sky-peak');
  const more = open.filter((o) => rankOf(o) >= RANK && rankOf(o) < 3);
  return (begun[0] ?? fresh[0] ?? more[0] ?? open[open.length - 1])?.x.id ?? 'old-cave';
}

/** What an ordinary warren is still short of, as one of the three walls. */
export function surfaceBlocker(s: GameState): Blocker | null {
  const gate = runGateNeeds(s);
  if (gate && !gate.won) {
    const t = targetDef(gate.place)!;
    const ours = raidPower(s, population(s));
    return {
      wall: 'strength',
      text: `${t.name}: ${Math.round(targetPower(s, t)).toLocaleString('en-US')} strong, the whole warren ${Math.round(ours).toLocaleString('en-US')}`,
    };
  }
  if (gate) return { wall: 'size', text: `the dragon has to be ${gate.size} paces to open the next warren` };
  const goal = siteDef(s.legacy.site);
  if (goal.adaptation && !goalDone(s)) {
    if (goal.id === 'sky-peak') return { wall: 'strength', text: goal.goal };
    if (goal.id === 'drowned-bog' || goal.id === 'dwarf-ruin') return { wall: 'warren', text: goal.goal };
    return { wall: 'size', text: goal.goal };
  }
  return null;
}

export const cataclysm: Path = {
  id: 'cataclysm',
  name: 'The Age of Cataclysm',
  stepName: 'era',
  open: () => true,
  sendOff(s) {
    keepTraits(s);
    pickAncestor(s);
    s.legacy.nextSite = pickSite(s);
  },
  visit: () => undefined,
  crews: () => [],
  weight(c, kind) {
    // the dwarf ruin asks for the whole starting tree
    if (kind === 'stone' && c.s.res.stone < workStone(c.s) * 1.2) return 2.5;
    if (kind === 'lab' && c.s.legacy.site === 'dwarf-ruin' && !goalDone(c.s)) return 2;
    return 1;
  },
  metal({ s }): MetalId | null {
    // a true form needs the right metal: the first one ever is a key to deeper research
    if (s.legacy.era < TUNING.trueFormsFromEra || s.legacy.bestiary.some((b) => TRUE_FORMS.some((f) => f.id === b))) return null;
    const here = TRUE_FORMS.filter((f) => f.site === s.legacy.site).map((f) => f.from);
    return (['platinum', 'gold', 'silver'] as const).find((m) => here.includes(m)) ?? null;
  },
  unfinished(s) {
    if (!newRunsOpen(s)) return runGateText(s);
    if (s.res.stone < workStone(s)) return `stone for the grand work: ${Math.floor(s.res.stone)} of ${workStone(s)}`;
    if (!siteDef(s.legacy.site).adaptation || goalDone(s)) return null;
    if (s.legacy.site === 'dwarf-ruin') {
      const left = STARTING_TREE.filter((p) => !s.research.done.includes(p.id)).length;
      return `${left} projects of the starting tree left`;
    }
    return siteDef(s.legacy.site).goal;
  },
  step: furthestEra,
  blocker: surfaceBlocker,
};
