// Lab mishaps: loud and sometimes deadly. They don't name anyone (the lab's
// work stories do that, like every room's); a named kobold there may get the story.

import { recordDeath } from './fears';
import { addHistory, fullName, holderOf } from './named';
import { challengeOn, notebookMishap } from './heirlooms';
import { addPoints, mult } from './research';
import type { GameState } from './state';
import { TUNING } from './tuning';
import { hasTrueForm, siteIs } from './sites';
import { depthDanger } from './depths';
import { pick } from './dice';
import { hasWay } from './ways';

interface Mishap {
  title: string;
  text: string;
  trait: string;
  /** A share of the current project done at once. */
  research?: number;
  /** For the fear wall, when it kills. */
  cause: string;
}

export const MISHAPS: Mishap[] = [
  {
    title: 'the Singed',
    text: '{kobold} mixed two things that should not be mixed. The lab has a new window.',
    trait: 'Eyebrows never grew back',
    cause: 'mixing things',
  },
  {
    title: 'Sparkfinger',
    text: '{kobold} licked a strange rock to see what it was. It was lightning.',
    trait: 'Hair stands on end',
    research: 0.1,
    cause: 'licking rocks',
  },
  {
    title: 'the Bubbling',
    text: '{kobold} drank the experiment. It was not lemonade.',
    trait: 'Burps in colours',
    cause: 'the experiment',
  },
  {
    title: 'Boomtail',
    text: '{kobold} found out what happens when you heat dragon dung. Everyone found out.',
    trait: 'Smells faintly of smoke',
    research: 0.15,
    cause: 'heated dung',
  },
  {
    title: 'the Upside-down',
    text: '{kobold} tested a theory about falling. The theory held.',
    trait: 'Afraid of ladders',
    cause: 'testing gravity',
  },
  {
    title: 'Notetaker',
    text: '{kobold} wrote down everything that went wrong today. It took all day.',
    trait: 'Writes everything down',
    research: 0.2,
    cause: 'paper cuts',
  },
];

/**
 * Mishaps for `hours` of researcher work. A share of them kill a crowd
 * researcher (named kobolds are only singed). Returns lines and deaths.
 */
export function mishapStep(state: GameState, hours: number, t: number, rand: () => number): { lines: string[]; died: number } {
  const out = { lines: [] as string[], died: 0 };
  if (!(hours > 0)) return out;
  // the dwarf ruin's haunting doubles them
  // a Mad one's lab has twice as many, and nobody dies of them
  const mad = hasWay(state, 'lab', 'mad-one');
  const haunt = (siteIs(state, 'dwarf-ruin') ? TUNING.sites.ruinMishaps : 1) * depthDanger(state);
  state.losses.mishapAcc +=
    (hours / (TUNING.mishapHours / (mult(state, 'mishap') * notebookMishap(state) * haunt))) * (mad ? TUNING.ways.madMishaps : 1);
  while (state.losses.mishapAcc >= 1) {
    state.losses.mishapAcc -= 1;
    const m = pick(MISHAPS, rand);
    // a Rune king's warren loses nobody to them
    // a Rune king's warren, and a careful Nobody gets hurt lab, lose nobody to them
    if (
      (state.crews.lab ?? 0) > 0 &&
      !hasTrueForm(state, 'rune-king') &&
      !challengeOn(state, 'unhurt') &&
      !mad &&
      rand() < TUNING.mishapDeathShare
    ) {
      state.crews.lab = (state.crews.lab ?? 0) - 1;
      out.died++;
      out.lines.push(
        recordDeath(state, m.cause, 'Laboratory', t) ?? `${m.text.replaceAll('{kobold}', 'A researcher')} They did not survive it.`,
      );
      continue;
    }
    const k = holderOf(state, 'lab');
    let text: string;
    if (k && rand() < 0.5) {
      addHistory(k, t, m.text.replaceAll('{kobold}', k.name));
      if (!k.traits.includes(m.trait)) k.traits.push(m.trait);
      text = m.text.replaceAll('{kobold}', fullName(k));
    } else text = m.text.replaceAll('{kobold}', 'A researcher');
    const cur = state.research.current;
    const helped = m.research ?? (mad ? TUNING.ways.madPush : 0);
    if (helped && cur) {
      for (const d of addPoints(state, cur.need * helped)) out.lines.push(d.doneText);
      text += ' Somehow it helped.';
    }
    out.lines.push(text);
  }
  return out;
}
