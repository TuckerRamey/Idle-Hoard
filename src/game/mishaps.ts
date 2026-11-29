// Lab mishaps: loud, sometimes deadly, and how most kobolds get their names.

import { perkCount } from './perks';
import { recordDeath } from './fears';
import { addHistory, fullName, nameOrCredit } from './named';
import { notebookMishap } from './heirlooms';
import { addPoints, mult } from './research';
import type { GameState } from './state';
import { TUNING } from './tuning';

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
  { title: 'the Singed', text: '{kobold} mixed two things that should not be mixed. The lab has a new window.', trait: 'Eyebrows never grew back', cause: 'mixing things' },
  { title: 'Sparkfinger', text: '{kobold} licked a strange rock to see what it was. It was lightning.', trait: 'Hair stands on end', research: 0.1, cause: 'licking rocks' },
  { title: 'the Bubbling', text: '{kobold} drank the experiment. It was not lemonade.', trait: 'Burps in colours', cause: 'the experiment' },
  { title: 'Boomtail', text: "{kobold} found out what happens when you heat dragon dung. Everyone found out.", trait: 'Smells faintly of smoke', research: 0.15, cause: 'heated dung' },
  { title: 'the Upside-down', text: '{kobold} tested a theory about falling. The theory held.', trait: 'Afraid of ladders', cause: 'testing gravity' },
  { title: 'Notetaker', text: '{kobold} wrote down everything that went wrong today. It took all day.', trait: 'Writes everything down', research: 0.2, cause: 'paper cuts' },
];

/**
 * Mishaps for `hours` of researcher work. A share of them kill a crowd
 * researcher (named kobolds are only singed). Returns lines and deaths.
 */
export function mishapStep(state: GameState, hours: number, t: number, rand: () => number): { lines: string[]; died: number } {
  const out = { lines: [] as string[], died: 0 };
  if (!(hours > 0)) return out;
  state.losses.mishapAcc += (hours / (TUNING.mishapHours / (mult(state, 'mishap') * notebookMishap(state)))) * Math.max(0, 1 - TUNING.perk.steadyHands * perkCount(state, 'lab', 'steady-hands'));
  while (state.losses.mishapAcc >= 1) {
    state.losses.mishapAcc -= 1;
    const m = MISHAPS[Math.floor(rand() * MISHAPS.length) % MISHAPS.length];
    if ((state.crews.lab ?? 0) > 0 && rand() < TUNING.mishapDeathShare) {
      state.crews.lab -= 1;
      out.died++;
      out.lines.push(recordDeath(state, m.cause, 'Laboratory', t) ?? `${m.text.replaceAll('{kobold}', 'A researcher')} They did not survive it.`);
      continue;
    }
    const got = nameOrCredit(state, 'lab', m.title, t, rand);
    if (!got) continue;
    const { k, fresh } = got;
    let text: string;
    if (fresh) {
      addHistory(k, t, m.text.replaceAll('{kobold}', 'They'));
      text = `${m.text.replaceAll('{kobold}', 'A researcher')} From now on they are ${fullName(k)}.`;
    } else {
      addHistory(k, t, m.text.replaceAll('{kobold}', k.name));
      text = m.text.replaceAll('{kobold}', fullName(k));
    }
    if (!k.traits.includes(m.trait)) k.traits.push(m.trait);
    const cur = state.research.current;
    if (m.research && cur) {
      for (const d of addPoints(state, cur.need * m.research)) out.lines.push(d.doneText);
      text += ' Somehow it helped.';
    }
    out.lines.push(text);
  }
  return out;
}
