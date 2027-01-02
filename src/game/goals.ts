// The one-line "what to aim for next" under the dragon.

import { hoardWanted, isAdult, researchPacesLeft } from './dragon';
import { beds, food, hoardPaces, hoardValue } from './economy';
import { population } from './rooms';
import { researchOpen, unlocked } from './research';
import { newRunsOpen, runGateText } from './legacy';
import { raidsOpen } from './raids';
import type { GameState } from './state';
import { TUNING } from './tuning';

const n = (x: number) => Math.round(x).toLocaleString('en-US');

export function nextGoal(state: GameState, _now: number): string | null {
  if (!state.chief) return null;
  const d = state.dragon;
  const worth = hoardValue(state);
  if (!d.hatched && state.idle > 0 && population(state) <= TUNING.startKobolds)
    return 'Next: put your idle kobolds to work in the Rooms tab. The moss fields grow food, and the mushroom field and deep hole bring wood and stone for digging.';
  if (!d.hatched) return `Next: bury ${n(TUNING.hatchWorth)} worth of copper to hatch the egg (${n(worth)} so far).`;
  const fd = food(state);
  if (fd.factor < 1 || (fd.made < fd.wanted && state.res.greens < fd.wanted * 2))
    return 'Next: put more kobolds in the moss fields. Greens are running short, so everyone else is slowing down.';
  if (d.why === 'hungry') return 'Next: the dragon is hungry. Put more herders in the animal pens.';
  if (d.why === 'hoard') return `Next: the dragon wants a hoard worth ${n(hoardWanted(state))} before it grows again (${n(worth)} now).`;
  if (d.why === 'lair')
    return `Next: dig the dragon lair bigger, or refine copper. The dragon and the hoard have filled it (the hoard takes ${n(hoardPaces(state))} paces).`;
  const r = researchPacesLeft(state);
  if (r !== null && r > 0)
    return `Next: keep the dragon fed and growing. At ${TUNING.researchSize} paces it will teach the kobolds about science (${Math.floor(d.size)} now).`;
  if (researchOpen(state) && !state.research.current) return 'Next: pick something to research in the Research tab.';
  if (isAdult(state) && !unlocked(state, 'seasoning') && researchOpen(state))
    return "Next: the dragon grows slowly now it's an adult. Research Spiced meat to season its meat with metal and keep it growing.";
  if (population(state) >= beds(state)) return 'Next: every bed is taken. Put a few kobolds in the den to dig it bigger.';
  if (!raidsOpen(state)) return `Next: once the dragon reaches ${TUNING.raidSize} paces it can go raiding (${Math.floor(d.size)} now).`;
  if (!newRunsOpen(state)) {
    if (state.legacy.gate === 0) return 'Next: raid the village. The kobolds have heard the villagers keep a stolen egg there.';
    return `Next: to start a new warren, ${runGateText(state)}.`;
  }
  return null;
}
