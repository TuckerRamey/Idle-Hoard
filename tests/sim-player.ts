// A scripted player, for balance. It checks in every `every` seconds and makes
// the choices a reasonable player would: new kobolds go where they're needed
// (the game's own "where needed"), full rooms get a digger, the den and lair
// are dug when they fill, the cheapest research is picked, discoveries are
// worked, and the dragon raids the strongest place it can win at.

import { advanceTo, assign, foundWarren, beds, digBlocked, fits, food, inRoom, perWorker, population } from '../src/game/economy';
import { meatNeed } from '../src/game/dragon';
import { assignDiscovery, danger } from '../src/game/expeditions';
import { available, projectCost, RESEARCH, shortOf, startResearch } from '../src/game/research';
import { raidBlocked, raidOdds, raidsOpen, sendRaid } from '../src/game/raids';
import { roomOpen } from '../src/game/named';
import { TARGETS } from '../src/game/data';
import { newGame, type GameState } from '../src/game/state';
import { hoardValue } from '../src/game/economy';
import { setCraft } from '../src/game/craft';
import { unlocked } from '../src/game/research';
import { choosePerk } from '../src/game/perks';

export interface SimReport {
  hatchHours: number | null;
  researchHours: number | null;
  firstRaidHours: number | null;
  /** By day: kobolds, dragon size, research done, hoard worth, deaths. */
  days: { day: number; kobolds: number; size: number; research: number; worth: number; died: number; discoveries: number; named: number }[];
  researchTimes: { id: string; hours: number }[];
  state: GameState;
}

const T0 = 1_700_000_000_000;

/**
 * Put everyone where they're needed: food first, then meat for the dragon,
 * then every work room filled, a digger on each full room, beds and the lair,
 * and whoever is left on the discoveries.
 */
function arrange(s: GameState) {
  for (const r of Object.keys(s.crews)) assign(s, r, -(s.crews[r] ?? 0));
  for (const d of s.discoveries) assignDiscovery(s, d.id, -d.n);
  const put = (room: string, n: number) => assign(s, room, Math.max(0, Math.min(n, s.idle)));
  const want = (room: string, n: number) => put(room, n - inRoom(s, room));
  const fd = food(s);
  const perField = perWorker(s, 'fields');
  want('fields', Math.ceil((fd.wanted * 1.15) / Math.max(1, perField)) + 1);
  // out of beds: dig the den before anything else, or nobody new can come
  if (beds(s) - population(s) < 4) put('den', 2);
  if (s.dragon.hatched) want('pens', Math.ceil((meatNeed(s) * 1.2) / Math.max(1, perWorker(s, 'pens'))));
  // the pens eat greens too
  want('fields', Math.ceil((food(s).wanted * 1.15) / Math.max(1, perField)) + 1);
  for (const r of ['grove', 'quarry']) want(r, 1);
  if (s.dragon.why === 'lair') put('lair', 2);
  for (const r of ['lab', 'expedition']) if (roomOpen(s, r)) want(r, 1);
  // iron first, then a few on each safe-ish discovery
  const byUse = [...s.discoveries].sort((a, b) => (b.kind === 'iron-seam' ? 1 : 0) - (a.kind === 'iron-seam' ? 1 : 0));
  for (const d of byUse) if (danger(s, d) < 0.02) assignDiscovery(s, d.id, Math.min(s.idle, d.kind === 'iron-seam' ? 6 : 3));
  for (const r of ['lab', 'grove', 'quarry', 'expedition', 'shrine']) if (roomOpen(s, r)) want(r, fits(s, r));
  for (const r of ['fields', 'pens', 'lab', 'grove', 'quarry', 'expedition', 'shrine'])
    if (roomOpen(s, r) && inRoom(s, r) >= fits(s, r) && !digBlocked(s, r)) put(r, 1);
}

export function play(s: GameState, now: number, log: SimReport, start: number) {
  const hours = (now - start) / 3_600_000;
  if (log.firstRaidHours === null && s.dragon.raid) log.firstRaidHours = hours;
  arrange(s);
  // elder perks: Taskmaster when offered, else whatever comes first
  for (const k of s.named) if (k.offer.length) choosePerk(s, k.id, k.offer.includes('taskmaster') ? 'taskmaster' : k.offer[0]);
  // research: the cheapest project it can afford
  if (!s.research.current) {
    const open = RESEARCH.filter((p) => available(s, p) && !shortOf(s, p).length).sort((a, b) => projectCost(s, a).points - projectCost(s, b).points);
    if (open[0] && startResearch(s, open[0].id)) log.researchTimes.push({ id: open[0].id, hours });
  }
  if (unlocked(s, 'gear') && s.kits > 5) setCraft(s, 'gear');
  else if (s.kits < 2) setCraft(s, 'kits');
  // raids: the strongest place it would probably win, with everyone who has gear (at least 5)
  if (raidsOpen(s) && !s.dragon.raid) {
    const n = Math.min(Math.max(5, s.gear), 40, s.idle);
    const best = [...TARGETS].reverse().find((t) => !raidBlocked(s, t, now) && raidOdds(s, t, n).chance >= 0.8);
    if (best) sendRaid(s, best.id, n, now);
  }
}

export function simulate(days: number, every = 1800, seed = 7): SimReport {
  const s = newGame(T0);
  foundWarren(s, { name: 'Snik' });
  s.seed = seed;
  const log: SimReport = { hatchHours: null, researchHours: null, firstRaidHours: null, days: [], researchTimes: [], state: s };
  let now = T0;
  const end = T0 + days * 86_400_000;
  while (now < end) {
    now += every * 1000;
    const r = advanceTo(s, now);
    const h = (now - T0) / 3_600_000;
    if (r.hatched && log.hatchHours === null) log.hatchHours = h;
    if (log.researchHours === null && s.research.done.includes('scientific-method')) log.researchHours = h;
    play(s, now, log, T0);
    if ((now - T0) % 86_400_000 < every * 1000)
      log.days.push({
        day: Math.round((now - T0) / 86_400_000),
        kobolds: population(s),
        size: Math.round(s.dragon.size),
        research: s.research.done.length,
        worth: Math.round(hoardValue(s)),
        died: s.losses.died,
        discoveries: s.discoveries.length,
        named: s.named.length,
      });
  }
  return log;
}
