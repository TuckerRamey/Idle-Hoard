// Raids in words, for the dragon's raids (the Dragon tab) and the kobolds' own
// in the terrors (the Expeditions tab).

import { toMend } from '../game/craft';
import { targetDef } from '../game/data';
import { formatHours } from '../game/format-time';
import { gearSent, type RaidOdds, resultWords, spareForRaid, trainedSent } from '../game/raids';
import { countGear, type GameState, GRADES, type LastRaid } from '../game/state';
import { setHidden } from './dom';
import { formatNumber } from './format';
import { gearList, strengthWords } from './strength';

/** What the `n` kobolds going wear, and what one of them is worth. */
export function goingWords(s: GameState, n: number): string {
  const gear = gearSent(s, n);
  const geared = countGear(gear);
  const trained = trainedSent(s, n);
  const wear = [
    ...GRADES.filter((g) => gear[g]).map((g) => `${formatNumber(gear[g])} in ${g} gear`),
    geared < n ? `${formatNumber(n - geared)} without gear` : '',
  ].filter(Boolean);
  return `Going: ${wear.join(', ')}${trained ? `; ${formatNumber(trained)} trained` : ''}. ${strengthWords(s, { n, gear, trained }, { one: 'Each one', best: 'The best of them' })}`;
}

/** The chance to win, how it's likely to go and who's likely lost, for `n` kobolds going. */
export function oddsWords(o: RaidOdds, n: number): string {
  const losses = n
    ? o.lossHigh === 0
      ? ' Likely nobody lost.'
      : ` Likely ${o.lossLow === o.lossHigh ? o.lossLow : `${o.lossLow} to ${o.lossHigh}`} of ${n} lost.`
    : '';
  const likely =
    o.worst === o.best ? ` Likely ${resultWords(o.worst)}.` : ` Likely anywhere from ${resultWords(o.worst)} to ${resultWords(o.best)}.`;
  return `${winText(o.chance)}${likely}${losses}`;
}

/** Fill a last raid box, or hide it when there has been none. */
export function lastRaidBox(box: HTMLElement, r: LastRaid | null, now: number) {
  setHidden(box, !r);
  if (!r) return;
  const place = r.place ?? targetDef(r.target)?.name ?? 'somewhere';
  const ago = Math.max(0, now - r.at) / 1000;
  const head = `Last raid: ${r.won ? 'won' : 'lost'}`;
  const where = `${place}, ${ago < 60 ? 'just now' : `${formatHours(ago)} ago`}`;
  const lines = [r.won ? `Brought home ${r.loot}.` : 'Brought home nothing.'];
  if (r.hurt) lines.push('The dragon was hurt.');
  if (r.damaged) lines.push(`${r.damaged} set${r.damaged === 1 ? '' : 's'} of gear came home needing mending.`);
  if (r.lost) lines.push(`${r.lost} of ${r.sent} kobold${r.sent === 1 ? '' : 's'} died.`);
  // built from elements and textContent: the loot and place come from the save, which may have been shared
  const key = [head, where, ...lines].join('\n');
  if (box.dataset.text === key) return;
  box.dataset.text = key;
  const top = document.createElement('div');
  const b = document.createElement('b');
  b.textContent = head;
  const span = document.createElement('span');
  span.className = 'desc';
  span.textContent = where;
  top.append(b, ' ', span);
  box.replaceChildren(
    top,
    ...lines.map((l) => {
      const div = document.createElement('div');
      div.textContent = l;
      return div;
    }),
  );
}

/** The gear there is for a raid: "81 sets ready (21 adamantite, 60 iron), the best worn first; 12 being mended; the Watch keeps 5". */
export function gearWords(s: GameState): string {
  const spare = spareForRaid(s);
  const n = countGear(spare.gear);
  const mend = toMend(s);
  return [
    `${formatNumber(n)} set${n === 1 ? '' : 's'} ready${n > spare.gear.iron ? ` (${gearList(spare.gear)}), the best worn first` : ''}`,
    mend ? `${formatNumber(mend)} being mended` : '',
    spare.kept ? `the Watch keeps ${formatNumber(spare.kept)} more` : '',
  ]
    .filter(Boolean)
    .join('; ');
}

/** "62% to win", never rounding a slim chance to 0% or a near-sure one to 100%. */
function winText(chance: number): string {
  if (chance <= 0) return 'No chance to win.';
  if (chance >= 1) return 'A sure win.';
  const pct = Math.min(99, Math.max(1, Math.round(chance * 100)));
  return `${pct}% to win.`;
}
