// A fighter's strength in words, for the raid panel and the Watch's card:
// "runed gear 20 × trained 1.5 × the line 1.4 = 42".

import { fighterParts } from '../game/raids';
import type { GameState } from '../game/state';
import { formatNumber } from './format';

const short = (n: number) => (n < 100 ? String(+n.toFixed(2)) : formatNumber(n));

/**
 * The strength of the best of a band. `n` kobolds, of whom `runed` and `iron`
 * wear those and `trained` are trained; the best gear goes to the trained.
 */
export function strengthWords(
  s: GameState,
  band: { n: number; runed: number; iron: number; trained: number },
  who: { one: string; best: string },
  watch = false,
): string {
  const { n, runed, iron, trained } = band;
  const parts = fighterParts(s, runed ? 'runed' : iron ? 'iron' : 'none', trained > 0, watch);
  const each = parts.reduce((m, [, x]) => m * x, 1);
  const alike = (x: number) => x === 0 || x >= n;
  const name = alike(runed) && (runed > 0 || alike(iron)) && alike(trained) ? who.one : who.best;
  const sum = parts.map(([label, x]) => `${label} ${short(x)}`).join(' × ');
  return `${name}: ${sum}${parts.length > 1 ? ` = ${each < 100 ? String(+each.toFixed(1)) : formatNumber(each)}` : ''}.`;
}
