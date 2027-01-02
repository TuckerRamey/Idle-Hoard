// The pinned top of the panel: the hoard's worth, the dragon in one line, a
// food warning when there is one, and the next goal.

import { artCount } from '../game/art';
import { gameNow } from '../game/clock';
import { colonyIncome } from '../game/colonies';
import { GEMS, METALS, placeName, resourceDef } from '../game/data';
import { hoardNeed, look, meatGrowing, meatNow, researchPacesLeft } from '../game/dragon';
import { growRate } from '../game/dragon-step';
import {
  arrivalSteps,
  arrivalSeconds,
  chiefRate,
  food,
  greensEaten,
  hoardPaces,
  hoardValue,
  lairFree,
  lairUsable,
  nextArrival,
  pensGreens,
  shine,
  shinyRate,
} from '../game/economy';
import { formatHours } from '../game/format-time';
import { nextGoal } from '../game/goals';
import { hoardShare } from '../game/kogoat';
import { raidTarget } from '../game/raids';
import type { GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { $, HoldHeight, setBar, setHidden, setText, syncList } from './dom';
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
  private arrivalRow = $('#arrival-row');
  private why = $<HTMLButtonElement>('#arrival-why');
  private math = $('#arrival-math');
  private showMath = false;
  private foodLine = $('#food-line');
  private foodWarn = $('#food-warn');
  private goal = $('#goal');
  /** The boxes above the rooms list only grow, so moving kobolds never shifts the buttons below. */
  private holds = [new HoldHeight($('.totals')), new HoldHeight($('.growth'))];

  constructor(private getState: () => GameState) {
    window.addEventListener('resize', () => {
      for (const h of this.holds) h.reset();
    });
    this.why.addEventListener('click', () => {
      this.showMath = !this.showMath;
      this.why.setAttribute('aria-expanded', String(this.showMath));
      setText(this.why, this.showMath ? 'Hide' : 'How?');
      if (!this.showMath) for (const h of this.holds) h.reset();
      this.update(gameNow(this.getState()));
    });
  }

  update(now: number) {
    const s = this.getState();
    const worth = hoardValue(s);
    setText(this.worth, formatNumber(worth));
    const parts = METALS.filter((m) => s.res[m] >= 1).map((m) => `${formatNumber(s.res[m])} ${resourceDef(m).name.toLowerCase()}`);
    const gems = GEMS.reduce((a, g) => a + (s.gems[g.id] ?? 0), 0);
    if (gems) parts.push(`${formatNumber(gems)} gem${gems === 1 ? '' : 's'}`);
    if (s.artifacts.length) parts.push(`${s.artifacts.length} artifact${s.artifacts.length === 1 ? '' : 's'}`);
    const art = artCount(s);
    if (art) parts.push(`${formatNumber(art)} hoard piece${art === 1 ? '' : 's'}`);
    if (s.res.copper + s.res.silver + s.res.gold + s.res.platinum >= 1)
      parts.push(`hoard ${formatNumber(hoardPaces(s))} paces${lairFree(s) < 1 ? ' (lair full)' : ''}`);
    const sh = shine(s);
    if (sh > 1.001) parts.push(`✦ ×${sh >= 10 ? sh.toFixed(0) : sh.toFixed(2).replace(/0$/, '')} shine`);
    setText(this.metals, parts.join(' · '));
    const goods = (['greens', 'meat', 'wood', 'stone', 'iron'] as const)
      .filter((g) => s.res[g] >= 1 || g !== 'iron')
      .map((g) => `${formatNumber(s.res[g])} ${g === 'wood' ? 'wood' : g}`);
    setText(this.goods, s.chief ? goods.join(' · ') : '');
    const full = lairFree(s) * TUNING.hoardSpace.piecesPerPace < 1;
    setText(
      this.rate,
      full
        ? 'Lair full: no copper fits'
        : `+${formatNumber((chiefRate(s) + shinyRate(s) + (colonyIncome(s).copper ?? 0)) * hoardShare(s, 'copper'))} copper / h`,
    );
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
    setHidden(this.arrivalRow, !s.chief);
    if (s.chief) setText(this.arrival, arrivalLine(s));
    setHidden(this.math, !s.chief || !this.showMath);
    if (s.chief && this.showMath) {
      const lines = arrivalMath(s);
      syncList(
        this.math,
        lines,
        (l) => String(lines.indexOf(l)),
        () => document.createElement('li'),
        (el, l) => setText(el, l),
      );
    }
    const fd = food(s);
    setHidden(this.foodLine, !s.chief);
    if (s.chief) setText(this.foodLine, foodLine(s));
    const short = s.chief && fd.wanted > 0 && (fd.factor < 1 || (fd.made < fd.wanted && s.res.greens < 1));
    setHidden(this.foodWarn, !short);
    if (short)
      setText(
        this.foodWarn,
        `Short on greens: everyone but the field kobolds works at ${Math.round(Math.min(1, fd.made / fd.wanted) * 100)}%.`,
      );
    const g = s.settings.goal ? nextGoal(s, now) : null;
    setHidden(this.goal, !g);
    if (g) setText(this.goal, g);
    for (const h of this.holds) h.hold();
  }
}

/** Greens grown against greens eaten, and how long the store lasts if short. */
export function foodLine(s: GameState): string {
  const fd = food(s);
  const kobolds = greensEaten(s);
  const grubs = pensGreens(s);
  const eaten = `${formatNumber(kobolds)} eaten by kobolds${grubs > 0 ? ` and ${formatNumber(grubs)} by the grubs` : ''}`;
  const fromColonies = colonyIncome(s).greens ?? 0;
  let line = `Food: ${formatNumber(fd.made)} greens grown an hour${fromColonies > 0 ? ` (${formatNumber(fromColonies)} from colonies)` : ''}, ${eaten}. ${formatNumber(s.res.greens)} in store.`;
  const gap = fd.wanted - fd.made;
  if (gap > 0 && s.res.greens >= 1) line += ` That runs out in ${formatHours((s.res.greens / gap) * 3600)}.`;
  return line;
}

/** The next kobold: when, how often, or what's stopping them. */
export function arrivalMath(s: GameState): string[] {
  const a = arrivalSteps(s);
  const n = (x: number) => formatNumber(x);
  const x = (v: number) => `×${(Math.round(v * 100) / 100).toLocaleString('en-US')}`;
  const out = [
    `Appeal ${n(a.appeal)} = ${n(a.base)} to start + ${n(a.hoard)} for the hoard (${TUNING.appealPerWorthDecade} per tenfold of its ${n(a.worth)} worth) + ${n(a.dragon)} for the dragon (${TUNING.appealPerDragonPace} a pace) + ${n(a.oddities)} for ${a.oddityKinds} kind${a.oddityKinds === 1 ? '' : 's'} of oddity (${TUNING.appealPerOddity} each)${a.pile > 0 ? ` + ${n(a.pile)} for the Kogoat's pile` : ''}${a.chief > 0 ? ` + ${n(a.chief)} for the Chief's pride` : ''}${a.form > 0 ? ` + ${n(a.form)} for the Gold dragon` : ''}${a.denElder > 1 ? `, all ${x(a.denElder)} for the den's elder` : ''}.${a.boost > 1 ? ` Kobolds come ${x(a.boost)} as fast for the town bell, the Kogoat, the Chief's big talk and the line's gifts.` : ''}`,
    `Wait = ${TUNING.secondsPerAppeal.toLocaleString('en-US')} seconds ÷ appeal = ${formatHours(a.wait)}.`,
    `Crowding ${x(a.crowd)} = 1 + (${n(a.pop)} kobolds ÷ ${TUNING.crowdScale}) to the power ${TUNING.crowdPower}.`,
  ];
  if (a.early < 1) out.push(`A small warren fills fast ${x(a.early)}, until there are ${TUNING.earlyKobolds} kobolds.`);
  if (a.hat > 1) out.push(`The Chief's hat ÷${(Math.round(a.hat * 100) / 100).toLocaleString('en-US')}.`);
  out.push(
    a.food <= 0
      ? `Food: greens grown only just cover what's eaten, so nobody new comes. They need ${spareText(TUNING.arrivalFoodKobolds)} spare to come at full speed.`
      : a.food < 1
        ? `Food ÷${(Math.round(a.food * 100) / 100).toLocaleString('en-US')}: greens are only a little ahead of what's eaten. ${spareText(TUNING.arrivalFoodKobolds)} spare brings them at full speed.`
        : `Food: plenty of spare greens, so no slowdown.`,
  );
  out.push(
    Number.isFinite(a.every)
      ? `One every ${formatHours(a.every)} (never faster than ${formatHours(TUNING.minArrivalSeconds)}), while there are free beds (${n(Math.max(0, a.free))} now).`
      : 'No one can come until there are more spare greens.',
  );
  return out;
}

export function arrivalLine(s: GameState): string {
  const a = nextArrival(s);
  if ('why' in a) return a.why === 'beds' ? 'No kobolds can arrive: every bed is taken.' : 'No kobolds can arrive: short on greens.';
  return `Next kobold in ${formatHours(a.seconds)} (one every ${formatHours(arrivalSeconds(s))}).`;
}

export function dragonLine(s: GameState, now: number): string {
  const d = s.dragon;
  if (d.raid)
    return `Away raiding the ${(() => {
      const x = raidTarget(s, d.raid.target);
      return x ? placeName(x) : 'neighbours';
    })()}, back in ${formatHours((d.raid.until - now) / 1000)}.`;
  const meat = `eats ${formatNumber(meatNow(s))} meat an hour`;
  const r = researchPacesLeft(s);
  const lesson = r !== null && r > 0 ? ` Teaches science at ${TUNING.researchSize} paces.` : '';
  switch (d.why) {
    case 'hungry':
      return `Hungry, so not growing, and it won't raid. It needs ${formatNumber(meatGrowing(s))} meat an hour to grow.${lesson}`;
    case 'hoard':
      return `Not growing: wants a hoard worth ${formatNumber(hoardNeed(d.size))}. It ${meat}.${lesson}`;
    case 'lair':
      return `Not growing: the lair is full (the hoard takes ${formatNumber(hoardPaces(s))} of its ${formatNumber(lairUsable(s))} paces). Dig the lair bigger, or have the shamans refine copper.${lesson}`;
    case 'resting':
      return `Resting after the raid, still growing ${formatNumber(growRate(s))} paces an hour. It ${meat}.${lesson}`;
    default:
      return `Growing ${formatNumber(growRate(s))} paces an hour. It ${meat}.${lesson}`;
  }
}

/** "2 kobolds' worth" of greens. */
function spareText(n: number): string {
  return `${n} kobold${n === 1 ? "'s" : "s'"} worth`;
}
