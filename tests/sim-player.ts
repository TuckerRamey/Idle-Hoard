import { buyRank } from '../src/game/legacy';
// A scripted player, for balance. It checks in every `every` seconds and makes
// the choices a reasonable player would: new kobolds go where they're needed
// (the game's own "where needed"), full rooms get a digger, the den and lair
// are dug when they fill, the cheapest research is picked, discoveries are
// worked, and the dragon raids the strongest place it can win at.

import { advanceTo, assign, foundWarren, beds, digBlocked, fits, food, inRoom, perWorker, population } from '../src/game/economy';
import { meatGrowing } from '../src/game/dragon';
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
import { colonyKobolds, colonyRoom, foundColony, setFocus, siteSeat } from '../src/game/colonies';
import { appoint, elderOf } from '../src/game/named';
import { BOOSTS, hasMilestone, heirloomTier, milestoneDef, rankCost } from '../src/game/heirlooms';
import { legacyCard, newRun, newRunsOpen, pourTomb, sendDownStair } from '../src/game/legacy';
import { shine } from '../src/game/economy';

export interface SimReport {
  hatchHours: number | null;
  researchHours: number | null;
  firstRaidHours: number | null;
  /** Hour the market town first fell in this run. */
  marketHours: number | null;
  /** By day: kobolds, dragon size, research done, hoard worth, deaths. */
  days: {
    colonists: number;
    day: number;
    kobolds: number;
    size: number;
    research: number;
    worth: number;
    died: number;
    discoveries: number;
    named: number;
  }[];
  researchTimes: { id: string; hours: number }[];
  colonies: { hours: number; kind: string }[];
  sitesFound: number[];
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
  if (s.dragon.hatched) want('pens', Math.ceil((meatGrowing(s) * 1.2) / Math.max(1, perWorker(s, 'pens'))));
  // the pens eat greens too
  want('fields', Math.ceil((food(s).wanted * 1.15) / Math.max(1, perField)) + 1);
  for (const r of ['grove', 'quarry']) want(r, 1);
  if (s.dragon.why === 'lair') put('lair', 6);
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
  for (const r of Object.keys(s.crews)) assign(s, r, -(s.crews[r] ?? 0));
  for (const d of s.discoveries) assignDiscovery(s, d.id, -d.n);
  // the crafting bench: appoint the first kobold who asks
  if (s.candidates.crafter?.length) appoint(s, 'crafter', 0, now);
  // colonies (with everyone pulled back to idle first, so the founders can go): appoint the first warden who asks, found it when affordable, and mine metals
  for (const site of s.colonies.sites) {
    const seat = siteSeat(site.id);
    if (!elderOf(s, seat) && s.candidates[seat]?.length) appoint(s, seat, 0, now);
    if (!site.colony) {
      const line = foundColony(s, site.id, now);
      if (line) log.colonies.push({ hours, kind: site.kind });
    } else if (site.colony.pop >= colonyRoom(s, site.id) * 0.8) setFocus(s, site.id, 'copper', 'stone');
  }
  arrange(s);
  // elder perks: Taskmaster when offered, else whatever comes first
  for (const k of s.named) if (k.offer.length) choosePerk(s, k.id, k.offer.includes('taskmaster') ? 'taskmaster' : k.offer[0]);
  // research: the cheapest project it can afford
  if (!s.research.current) {
    // Wayfinding first once it's in reach, then the cheapest
    const open = RESEARCH.filter((p) => available(s, p) && !shortOf(s, p).length).sort(
      (a, b) => (b.id === 'wayfinding' ? 1 : 0) - (a.id === 'wayfinding' ? 1 : 0) || projectCost(s, a).points - projectCost(s, b).points,
    );
    if (open[0] && startResearch(s, open[0].id)) log.researchTimes.push({ id: open[0].id, hours });
  }
  if (unlocked(s, 'gear') && s.kits > 5) setCraft(s, 'gear');
  else if (s.kits < 2) setCraft(s, 'kits');
  // raids: the strongest place it would probably win, with everyone who has gear (at least 5)
  if (raidsOpen(s) && !s.dragon.raid) {
    // a milestone place not beaten yet: pull the discovery workers in and go at even odds or better
    const goal = TARGETS.find((t) => milestoneDef(`raid:${t.id}`) && !hasMilestone(s, `raid:${t.id}`));
    if (goal && !raidBlocked(s, goal, now)) {
      for (const d of s.discoveries) assignDiscovery(s, d.id, -d.n);
      for (const room of ['grove', 'quarry', 'expedition', 'lab', 'shrine', 'den', 'lair']) assign(s, room, -(s.crews[room] ?? 0));
      const all = Math.min(s.idle, 150);
      if (raidOdds(s, goal, all).chance >= 0.5) sendRaid(s, goal.id, all, now);
      else arrange(s);
    }
    const n = Math.min(Math.max(5, s.gear), 40, s.idle);
    const best = s.dragon.raid ? undefined : [...TARGETS].reverse().find((t) => !raidBlocked(s, t, now) && raidOdds(s, t, n).chance >= 0.8);
    if (best) sendRaid(s, best.id, n, now);
  }
}

export function simulate(days: number, every = 1800, seed = 7, from?: GameState, start = T0): SimReport {
  const T0 = start;
  const s = from ?? newGame(T0);
  foundWarren(s, { name: 'Snik' });
  if (!from) s.seed = seed;
  s.lastTick = T0;
  const log: SimReport = {
    hatchHours: null,
    researchHours: null,
    firstRaidHours: null,
    marketHours: null,
    days: [],
    researchTimes: [],
    colonies: [],
    sitesFound: [],
    state: s,
  };
  let now = T0;
  const end = T0 + days * 86_400_000;
  while (now < end) {
    now += every * 1000;
    const r = advanceTo(s, now);
    const h = (now - T0) / 3_600_000;
    if (r.hatched && log.hatchHours === null) log.hatchHours = h;
    if (log.researchHours === null && s.research.done.includes('scientific-method')) log.researchHours = h;
    while (log.sitesFound.length < s.colonies.sites.length) log.sitesFound.push(Math.round(h));
    if (log.marketHours === null && s.legacy.beaten.includes('market-town')) log.marketHours = h;
    play(s, now, log, T0);
    if ((now - T0) % 86_400_000 < every * 1000)
      log.days.push({
        day: Math.round((now - T0) / 86_400_000),
        kobolds: population(s),
        colonists: colonyKobolds(s),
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

export interface RunSummary {
  run: number;
  size: number;
  kobolds: number;
  worth: number;
  shine: number;
  /** Day the dragon reached Adult (200 paces), if it did. */
  adultDay: number | null;
  /** Day the market town first fell this run, if it did. */
  marketDay: number | null;
  milestones: string[];
  points: number;
  heirlooms: string;
  ranks: string;
}

/**
 * Several runs back to back. Each run ends after `days` (if new runs are
 * open): the hoard goes in the tomb, the idle kobolds down the stair, the
 * points buy the cheapest boosts in a fixed order, and the next warren starts.
 */
export function simulateRuns(runs: number, days: number, every = 1800, seed = 7): RunSummary[] {
  const out: RunSummary[] = [];
  let s = newGame(T0);
  s.seed = seed;
  let start = T0;
  for (let i = 0; i < runs; i++) {
    const r = simulate(days, every, seed, s, start);
    s = r.state;
    const end = start + days * 86_400_000;
    const last = r.days[r.days.length - 1];
    if (newRunsOpen(s)) {
      pourTomb(s, 1);
      sendDownStair(s, s.idle, end);
    }
    const card = legacyCard(s);
    out.push({
      run: s.legacy.run,
      size: last.size,
      kobolds: last.kobolds,
      worth: last.worth,
      shine: Math.round(shine(s) * 100) / 100,
      adultDay: r.days.find((d) => d.size >= 200)?.day ?? null,
      marketDay: r.marketHours === null ? null : Math.round((r.marketHours / 24) * 10) / 10,
      milestones: [...s.legacy.reached],
      points: card.total,
      heirlooms: ['egg', 'notebook', 'scale', 'hat'].map((h) => `${h} ${heirloomTier(s, h)}`).join(', '),
      ranks: JSON.stringify(s.legacy.ranks),
    });
    if (!newRunsOpen(s)) break;
    s = newRun(s, end);
    // spend: the cheapest affordable rank, again and again
    for (;;) {
      const next = BOOSTS.map((b) => ({ id: b.id, c: rankCost(s, b.id) }))
        .filter((x) => x.c !== null && x.c <= s.legacy.points)
        .sort((a, b) => a.c! - b.c!)[0];
      if (!next || !buyRank(s, next.id)) break;
    }
    start = end;
  }
  return out;
}
