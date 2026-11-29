// The pinned top of the panel: the hoard's worth, the dragon in one line, a
// food warning when there is one, and the next goal.

import { GEMS, METALS, resourceDef } from '../game/data';
import { growRate, hoardNeed, look, meatNeed, researchPacesLeft } from '../game/dragon';
import { arrivalSeconds, chiefRate, food, greensEaten, hoardPaces, hoardValue, lairFree, lairUsable, nextArrival, pensGreens, shine, shinyRate } from '../game/economy';
import { formatHours } from '../game/format-time';
import { nextGoal } from '../game/goals';
import { targetDef } from '../game/data';
import type { GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { $, setBar, setHidden, setText } from './dom';
import { formatNumber } from './format';

export class Hud {
  private worth = $('#worth');
  private metals = $('#metals');
  private goods = $('#goods');
  private rate = $('#rate');
  private name = $('#dragon-name');
  private size = $('#dragon-size');
  private bar = $('#dragon-bar > div');
  private status = $('#dragon-status');
  private arrival = $('#arrival');
  private foodLine = $('#food-line');
  private foodWarn = $('#food-warn');
  private goal = $('#goal');

  constructor(private getState: () => GameState) {}

  update(now: number) {
    const s = this.getState();
    const worth = hoardValue(s);
    setText(this.worth, formatNumber(worth));
    const parts = METALS.filter((m) => s.res[m] >= 1).map((m) => `${formatNumber(s.res[m])} ${resourceDef(m).name.toLowerCase()}`);
    const gems = GEMS.reduce((a, g) => a + (s.gems[g.id] ?? 0), 0);
    if (gems) parts.push(`${formatNumber(gems)} gem${gems === 1 ? '' : 's'}`);
    if (s.res.copper + s.res.silver + s.res.gold + s.res.platinum >= 1) parts.push(`hoard ${formatNumber(hoardPaces(s))} paces${lairFree(s) < 1 ? ' (lair full)' : ''}`);
    const sh = shine(s);
    if (sh > 1.001) parts.push(`✦ ×${sh >= 10 ? sh.toFixed(0) : sh.toFixed(2).replace(/0$/, '')} shine`);
    setText(this.metals, parts.join(' · '));
    const goods = (['greens', 'meat', 'wood', 'stone', 'iron'] as const).filter((g) => s.res[g] >= 1 || g !== 'iron').map((g) => `${formatNumber(s.res[g])} ${g === 'wood' ? 'wood' : g}`);
    setText(this.goods, s.chief ? goods.join(' · ') : '');
    const full = lairFree(s) * TUNING.hoardSpace.piecesPerPace < 1;
    setText(this.rate, full ? 'Lair full: no copper fits' : `+${formatNumber(chiefRate(s) + shinyRate(s))} copper / h`);
    this.rate.classList.toggle('warn', full);
    const d = s.dragon;
    if (!d.hatched) {
      setText(this.name, 'Egg');
      setText(this.size, '');
      setBar(this.bar, worth / TUNING.hatchWorth);
      setText(this.status, `Hatches once the hoard is worth ${formatNumber(TUNING.hatchWorth)}.`);
    } else {
      setText(this.name, look(d.size).name);
      setText(this.size, `${formatNumber(d.size)} paces`);
      const need = hoardNeed(d.size);
      setBar(this.bar, Math.min(1, worth / need));
      setText(this.status, dragonLine(s, now));
    }
    setHidden(this.arrival, !s.chief);
    if (s.chief) setText(this.arrival, arrivalLine(s));
    const fd = food(s);
    setHidden(this.foodLine, !s.chief);
    if (s.chief) setText(this.foodLine, foodLine(s));
    const short = s.chief && fd.wanted > 0 && (fd.factor < 1 || (fd.made < fd.wanted && s.res.greens < 1));
    setHidden(this.foodWarn, !short);
    if (short) setText(this.foodWarn, `Short on greens: everyone but the field kobolds works at ${Math.round(Math.min(1, fd.made / fd.wanted) * 100)}%.`);
    const g = s.settings.goal ? nextGoal(s, now) : null;
    setHidden(this.goal, !g);
    if (g) setText(this.goal, g);
  }
}

/** Greens grown against greens eaten, and how long the store lasts if short. */
export function foodLine(s: GameState): string {
  const fd = food(s);
  const kobolds = greensEaten(s);
  const grubs = pensGreens(s);
  const eaten = `${formatNumber(kobolds)} eaten by kobolds${grubs > 0 ? ` and ${formatNumber(grubs)} by the grubs` : ''}`;
  let line = `Food: ${formatNumber(fd.made)} greens grown an hour, ${eaten}. ${formatNumber(s.res.greens)} in store.`;
  const gap = fd.wanted - fd.made;
  if (gap > 0 && s.res.greens >= 1) line += ` That runs out in ${formatHours((s.res.greens / gap) * 3600)}.`;
  return line;
}

/** The next kobold: when, how often, or what's stopping them. */
export function arrivalLine(s: GameState): string {
  const a = nextArrival(s);
  if ('why' in a) return a.why === 'beds' ? 'No kobolds can arrive: every bed is taken. Dig the den bigger.' : 'No kobolds can arrive: there aren\'t enough greens to feed more. Put kobolds in the moss fields.';
  return `Next kobold in ${formatHours(a.seconds)} (one every ${formatHours(arrivalSeconds(s))}).`;
}

export function dragonLine(s: GameState, now: number): string {
  const d = s.dragon;
  if (d.raid) return `Away raiding the ${targetDef(d.raid.target)?.name.toLowerCase() ?? 'neighbours'}, back in ${formatHours((d.raid.until - now) / 1000)}.`;
  const meat = `eats ${formatNumber(meatNeed(s))} meat an hour`;
  const r = researchPacesLeft(s);
  const lesson = r !== null && r > 0 ? ` Teaches science at ${TUNING.researchSize} paces.` : '';
  switch (d.why) {
    case 'hungry':
      return `Hungry, so not growing. It ${meat}.${lesson}`;
    case 'hoard':
      return `Not growing: wants a hoard worth ${formatNumber(hoardNeed(d.size))}. It ${meat}.${lesson}`;
    case 'lair':
      return `Not growing: the lair is full (the hoard takes ${formatNumber(hoardPaces(s))} of its ${formatNumber(lairUsable(s))} paces). Dig the lair bigger, or have the shamans refine copper.${lesson}`;
    default:
      return `Growing ${formatNumber(growRate(s))} paces an hour. It ${meat}.${lesson}`;
  }
}
