// Raids in words, for the dragon's raids (the Dragon tab) and the kobolds' own
// in the terrors (the Expeditions tab).

import { toMend } from '../game/craft';
import { METALS, targetDef, type TargetDef } from '../game/data';
import { lairFree } from '../game/economy';
import { formatHours } from '../game/format-time';
import { carryWeight, gearSent, lootHome, type RaidOdds, spareForRaid, targetPower, trainedSent } from '../game/raids';
import { countGear, type GameState, GRADES, type LastRaid } from '../game/state';
import { TUNING } from '../game/tuning';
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

/** "5 of 36 kobolds lost.", or nothing when nobody goes along. */
function lostWords(lost: number, n: number): string {
  if (!n) return '';
  return lost ? ` ${formatNumber(lost)} of ${formatNumber(n)} kobold${n === 1 ? '' : 's'} lost.` : ' Nobody lost.';
}

/** Strength still missing, rounded up so that having it is enough. */
const more = (n: number) => formatNumber(Math.ceil(n - 1e-9));

/** Exactly what the dragon's raid would do with `n` kobolds along: what comes home, who is lost, and what more strength would bring. */
export function raidWords(s: GameState, t: TargetDef, o: RaidOdds, n: number): string {
  if (o.tooWeak) return `Too weak to go: it takes a strength of at least ${more(o.need)}.`;
  const { loot, heavy } = lootHome(s, t, o.loot, carryWeight(s, n - o.lost, o.geared - o.lostGeared));
  const got = lootList(loot) || 'nothing much';
  const theirs = targetPower(s, t);
  const all = (1 + (1 - TUNING.combat.lootAtEven) / TUNING.combat.lootPerMargin) * theirs;
  const metal = METALS.reduce((a, k) => a + (loot[k] ?? 0), 0);
  const room = Math.floor(Math.max(0, lairFree(s)) * TUNING.hoardSpace.piecesPerPace);
  return [
    `${o.beats ? 'Beats it' : 'Grab and run'}: brings home ${got}${heavy ? ', all it can carry, the best first' : ''}.`,
    metal > room ? ` The lair only has room for ${formatNumber(room)} coins of it.` : '',
    lostWords(o.lost, n),
    o.hurt ? ` The dragon comes home hurt and rests ${formatHours(o.restHours * 3600)}.` : '',
    !o.beats
      ? ` ${more(theirs - o.power)} more strength would beat it.`
      : heavy
        ? ' More kobolds could carry more of it.'
        : o.loot < 1
          ? ` ${more(all - o.power)} more strength would take everything.`
          : '',
  ].join('');
}

/** The same for a band in the terrors: they take it, or they're too weak to go. */
export function bandWords(o: RaidOdds, n: number): string {
  return o.tooWeak ? `Too weak to go: ${more(o.need - o.power)} more strength would take it.` : `Takes it.${lostWords(o.lost, n)}`;
}

const LOOT_WORDS: Record<string, string> = {
  gems: 'worth of gems',
  wood: 'mushroom wood',
  oil: 'lantern oil',
  eggs: "kobold eggs (they hatch once there's a bed)",
  arms: 'sets of giant-forged arms (as good as adamantite)',
};

/** "5,000 silver, 250 gold" */
export function lootList(loot: TargetDef['loot']): string {
  return Object.entries(loot)
    .map(([k, n]) => `${formatNumber(n ?? 0)} ${LOOT_WORDS[k] ?? k}`)
    .join(', ');
}

/** Fill a last raid box, or hide it when there has been none. */
export function lastRaidBox(box: HTMLElement, r: LastRaid | null, now: number) {
  setHidden(box, !r);
  if (!r) return;
  const place = r.place ?? targetDef(r.target)?.name ?? 'somewhere';
  const ago = Math.max(0, now - r.at) / 1000;
  const head = `Last raid: ${r.won ? 'beat it' : r.loot ? 'grab and run' : 'lost'}`;
  const where = `${place}, ${ago < 60 ? 'just now' : `${formatHours(ago)} ago`}`;
  const lines = [r.loot ? `Brought home ${r.loot}.` : 'Brought home nothing.'];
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
