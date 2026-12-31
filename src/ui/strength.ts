// A fighter's strength in words, for the raid panel and the Watch's card:
// "adamantite gear 20 × trained 1.5 × the line 1.4 = 42".

import { fighterParts } from '../game/raids';
import { countGear, type Gear, GRADES, type GameState } from '../game/state';
import { formatNumber } from './format';

const short = (n: number) => (n < 100 ? String(+n.toFixed(2)) : formatNumber(n));

/**
 * The strength of the best of a band. `n` kobolds wearing `gear`, of whom
 * `trained` are trained; the best gear goes to the trained.
 */
export function strengthWords(
  s: GameState,
  band: { n: number; gear: Gear; trained: number },
  who: { one: string; best: string },
  watch = false,
): string {
  const { n, gear, trained } = band;
  const best = GRADES.find((g) => gear[g] > 0);
  const parts = fighterParts(s, best ?? 'none', trained > 0, watch);
  const each = parts.reduce((m, [, x]) => m * x, 1);
  // every one of them the same: in the same gear (or none), and all trained or none
  const same = (best ? gear[best] >= n : countGear(gear) === 0) && (trained === 0 || trained >= n);
  const name = same ? who.one : who.best;
  const sum = parts.map(([label, x]) => `${label} ${short(x)}`).join(' × ');
  return `${name}: ${sum}${parts.length > 1 ? ` = ${each < 100 ? String(+each.toFixed(1)) : formatNumber(each)}` : ''}.`;
}

/** "3 adamantite, 22 iron": the grades in some gear, best first. */
export function gearList(gear: Gear): string {
  return GRADES.filter((g) => gear[g] >= 1)
    .map((g) => `${formatNumber(Math.floor(gear[g]))} ${g}`)
    .join(', ');
}
