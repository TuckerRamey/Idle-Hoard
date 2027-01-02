// New runs. Milestones (a raid won, a research goal, a dragon size, a
// challenge finished) each count once, ever, and raise an heirloom a tier.
// The first win against the village brings back a stolen egg, and from
// then on a kobold can leave with an egg to start a new warren: a new run.
// The Chieftain's legacy is the other reward: cesrium from the biggest the
// hoard got in the run, spent in the shop of ages on things for the runs after.

import { canHatch, inAge, seasonOpen, seasonPoints, wantsDragons } from './ages';
import { nextLineage } from './bloodline';
import { finishChallenge, reach } from './challenges';
import { placeName, TARGETS } from './data';
import { depthDone, depthPoints, depthsOpen, enterDepths } from './depths';
import { eatPerKobold, food, rawHoardValue } from './economy';
import { kindsOpen, plantDiscovery } from './expeditions';
import { DRAGON_FORMS, formName, inheritBloodline } from './forms';
import {
  type BoostId,
  CHALLENGES,
  hasMilestone,
  MILESTONES,
  nextHeirTiers,
  pendingRank,
  rank,
  rankCost,
  RAIDLESS,
  UNSAFE_SITES,
} from './heirlooms';
import { packForNextRun } from './keepsakes';
import { archivedStories, kinArrive, mostStoried, storiedOf } from './kin';
import { kogoatComesAlong } from './kogoat';
import { STARTING_TREE, timesDone } from './research';
import { population, settle } from './rooms';
import { S, SITES } from './sites';
import { snailsComeAlong } from './snails';
import { DEPTHS, type GameState, type Legacy, newGame, newLegacy, rng } from './state';
import { TUNING } from './tuning';
import { eraWork, progressOf, workActive, workDef, workNeeds, worksOffered } from './works';
import { must, pick } from './dice';

const L = TUNING.legacy;

/** The site every warren can settle in. */
const HOME = 'old-cave';

/** What this run still needs before a new warren can start, or null once it can. */
export function runGateNeeds(state: GameState): { place: string; won: boolean; size: number | null } | null {
  const gate = state.legacy.gate;
  const id = L.runGates[gate];
  if (!id) return null;
  const won = state.legacy.beaten.includes(id);
  const size = gate > 0 && state.dragon.size < L.runGateSize ? L.runGateSize : null;
  return won && size === null ? null : { place: id, won, size };
}

/**
 * New runs open by beating the next place in runGates this run (the village
 * for the first), and from the second on by also raising the dragon to
 * runGateSize paces in the same run. After the last gate they stay open. In
 * an age they're always open: the Kogoat can take the egg home whenever the
 * player likes (T, 2 Jan).
 */
export function newRunsOpen(state: GameState): boolean {
  return inAge(state) || runGateNeeds(state) === null;
}

/** The Kogoat takes us home: the next egg settles at home in the world as it was, not in the age again. Nothing ends until the egg leaves. */
export function headHome(state: GameState) {
  state.legacy.nextSite = HOME;
  state.legacy.nextAge = '';
}

/** "beat the dwarf hold and raise the dragon to 200 paces", for hints. */
export function runGateText(state: GameState): string | null {
  const g = runGateNeeds(state);
  if (!g) return null;
  const t = TARGETS.find((x) => x.id === g.place);
  const name = t ? placeName(t) : g.place;
  const hidden =
    !g.won && !state.legacy.found.includes(g.place)
      ? ` (nobody knows the way there yet: it turns up as the warren grows stronger, or from what a raid on the place before it brings home)`
      : '';
  const parts = [...(g.won ? [] : [`beat the ${name}${hidden}`]), ...(g.size ? [`raise the dragon to ${g.size} paces`] : [])];
  return `${parts.join(' and ')}${state.legacy.gate > 0 ? ' in this run' : ''}`;
}

const SIZE_GOAL: Record<string, number> = { 'small-band': 200, peaceful: 250, 'copper-hearted': 200, unhurt: 200, unscientific: 150 };

export function failChallenge(state: GameState, why: string): string[] {
  const c = state.legacy.challenge;
  if (!c || c.status !== 'on') return [];
  c.status = 'failed';
  if (!state.legacy.challengeTried.includes(c.id)) state.legacy.challengeTried.push(c.id);
  const def = CHALLENGES.find((x) => x.id === c.id);
  return [`The ${def?.name.toLowerCase() ?? ''} challenge is over: ${why} The run carries on as usual.`];
}

/** How far the running challenge has got, for its card. */
export function challengeProgress(state: GameState, at: number): string {
  const c = state.legacy.challenge;
  if (!c) return '';
  if (c.id === 'hurry') {
    const day = Math.floor((at - state.createdAt) / 86_400_000) + 1;
    const beaten = state.legacy.beaten.includes('market-town');
    return beaten
      ? 'The market town is beaten.'
      : `Day ${Math.min(day, 5)} of 5: ${Math.max(0, 5 - day)} full day${5 - day === 1 ? '' : 's'} left after today, market town not beaten yet.`;
  }
  const goal = SIZE_GOAL[c.id];
  return goal ? `Dragon ${Math.floor(state.dragon.size).toLocaleString('en-US')} of ${goal} paces.` : '';
}

/** Cesrium a run's biggest hoard (worth before shine) brings: scale × (worth ÷ per) ^ power. Tuneable. */
export function hoardCesrium(worth: number): number {
  const C = L.cesrium;
  return C.scale * Math.max(0, worth / C.per) ** C.power;
}

/** Checked every step: records, milestones and the challenge. Cheap: a few comparisons. */
export function legacyStep(state: GameState, at: number): string[] {
  const leg = state.legacy;
  const out: string[] = [];
  const pop = population(state);
  if (pop > leg.peakKobolds) leg.peakKobolds = pop;
  const hoard = rawHoardValue(state);
  if (hoard > leg.peakHoard) leg.peakHoard = hoard;
  const size = state.dragon.size;
  if (size > leg.record) leg.record = size;
  for (const n of L.sizeMilestones) if (size >= n && !hasMilestone(state, `size:${n}`)) out.push(...reach(state, `size:${n}`));
  const done = state.research.done;
  if (done.length) {
    if (!hasMilestone(state, 'research:gold-to-platinum') && done.includes('gold-to-platinum'))
      out.push(...reach(state, 'research:gold-to-platinum'));
    if (!hasMilestone(state, 'research:true-names') && done.includes('true-names')) out.push(...reach(state, 'research:true-names'));
    if (!hasMilestone(state, 'research:lore') && timesDone(state, 'hoard-lore') >= L.loreRounds) out.push(...reach(state, 'research:lore'));
    if (!hasMilestone(state, 'research:tree') && done.length >= STARTING_TREE.length && STARTING_TREE.every((p) => done.includes(p.id)))
      out.push(...reach(state, 'research:tree'));
  }
  const c = leg.challenge;
  if (c && c.status === 'on') {
    // only In a hurry's deadline ends one by itself (T, 1 Jan: "that's just a fail"); nothing else can be tripped over
    if (c.id === 'hurry' && at - state.createdAt > 5 * 86_400_000) out.push(...failChallenge(state, 'day 5 has passed.'));
    else if (size >= (SIZE_GOAL[c.id] ?? Infinity)) out.push(...finishChallenge(state));
  }
  return out;
}

// ---------- grand works ----------

/** Extra greens an hour one committed kobold costs, over what it ate before. */
export function commitCost(state: GameState): number {
  return Math.max(0, TUNING.works.upkeep - 1) * eatPerKobold(state);
}

/** Spare greens an hour: what the fields (and colonies) make over what's eaten, committed kobolds included. */
export function spareGreens(state: GameState): number {
  const f = food(state);
  return f.made - f.wanted;
}

/** How many more kobolds this warren can commit now: idle ones, as many as spare greens cover. */
export function commitCap(state: GameState, id?: string): number {
  if (!newRunsOpen(state) || !worksOffered(state).length) return 0;
  const cost = commitCost(state);
  const fed = cost > 0 ? Math.floor(Math.max(0, spareGreens(state)) / cost + 1e-9) : Infinity;
  // works that take provisions down with each kobold (the Deep gate's stone)
  const stone = workDef(id ?? '')?.provisions?.stone ?? 0;
  const carried = stone > 0 ? Math.floor(state.res.stone / stone + 1e-9) : Infinity;
  return Math.max(0, Math.min(state.idle, fed, carried));
}

/**
 * Commit idle kobolds to a grand work: they leave the warren for good and eat
 * from its greens until the send-off. The first commit in an era picks its
 * work. Returns chronicle lines.
 */
export function commitToWork(state: GameState, id: string, n: number): string[] {
  const def = workDef(id);
  if (!def || !worksOffered(state).includes(def)) return [];
  const k = Math.min(Math.floor(n), commitCap(state, def.id));
  if (!(k > 0)) return [];
  const leg = state.legacy;
  state.idle -= k;
  state.res.stone -= k * (def.provisions?.stone ?? 0);
  leg.committed += k;
  const w = (leg.works[def.id] ??= { era: leg.era, shares: [], doneRun: 0 });
  const chief = state.chief?.name ?? 'The Chief';
  const share = w.shares.find((x) => x.run === leg.run);
  if (share) share.n += k;
  else w.shares.push({ run: leg.run, chief, n: k });
  const out = [
    `${k} kobold${k === 1 ? '' : 's'} left to work on ${def.name.toLowerCase()}. They took a lot of snacks. The warren will keep sending more until the egg leaves.`,
  ];
  const need = workNeeds(def.id);
  const p = progressOf(w, def.id);
  if (!w.doneRun && p.total >= need.total && p.atMin >= need.warrens) {
    w.doneRun = leg.run;
    out.push(def.done);
  }
  return out;
}

/** The work this warren committed kobolds to, for its Line entry. */
function committedWork(state: GameState): { id: string; n: number } | null {
  const w = eraWork(state);
  return w && state.legacy.committed > 0 ? { id: w.id, n: state.legacy.committed } : null;
}

// ---------- ending a run ----------

export interface LegacyCard {
  rows: { what: string; points: number }[];
  total: number;
}

/** What ending the run now would give, line by line (milestone and challenge points are already banked). */
export function legacyCard(state: GameState): LegacyCard {
  const leg = state.legacy;
  const rows: { what: string; points: number }[] = [];
  rows.push({ what: `Biggest hoard this run, ${Math.floor(leg.peakHoard).toLocaleString('en-US')}`, points: hoardCesrium(leg.peakHoard) });
  // the Depths: everything counts for more the deeper the warren got
  // (and the Age of Dragons the later the season)
  const more = depthPoints(state) * seasonPoints(state);
  if (more > 1) for (const r of rows) r.points *= more;
  for (const r of rows) r.points = Math.floor(r.points * 10) / 10;
  return { rows, total: Math.floor(rows.reduce((a, r) => a + r.points, 0) * 10) / 10 };
}

/**
 * Points that can be spent now: those banked, plus what ending the run now
 * would give. Ranks bought wait for the next warren anyway, so this run's
 * points needn't. Banked points can go below 0 while spending this run's; the
 * card only ever grows, so they're whole again when the run ends.
 */
export function spendablePoints(state: GameState): number {
  return state.legacy.points + legacyCard(state).total;
}

/** Buy the next rank of a boost. It takes effect from the next warren. */
export function buyRank(state: GameState, id: BoostId): boolean {
  // the Snail burrow only once there are snails to give it to
  if (id === 'snails' && !state.legacy.snails.jarRun) return false;
  const c = rankCost(state, id);
  if (c === null || spendablePoints(state) < c - 1e-9) return false;
  state.legacy.points -= c;
  state.legacy.bought[id] = pendingRank(state, id) + 1;
  return true;
}

/**
 * End this run: bank its legacy points, add it to the Line, and build the
 * next warren around what carries over. The new warren has no Chief yet; the
 * kobold who carried the egg is named next.
 */
export function newRun(state: GameState, now: number, challenge: string | null = null): GameState {
  const old = state.legacy;
  const card = legacyCard(state);
  const days = Math.max(0, (now - state.createdAt) / 86_400_000);
  // a challenge with no raids can never earn pride, so it stays in the world as it was
  const age = wantsDragons(state) && !RAIDLESS.includes(challenge ?? '') ? 'dragons' : '';
  const lineage = nextLineage(age === old.nextAge ? state : { ...state, legacy: { ...old, nextAge: age } });
  const work = committedWork(state);
  const storied = mostStoried(state);
  const stories = archivedStories(state);
  // the ancestors' storied kobolds, looked up before this warren joins the Line
  const kin = [lineage.parent, lineage.parent2 ?? 0]
    .filter((r) => r > 0)
    .map((r) => storiedOf(state, r))
    .filter((x) => !!x);
  const leg: Legacy = {
    ...newLegacy(),
    run: old.run + 1,
    record: Math.max(old.record, state.dragon.size),
    milestones: [...old.milestones],
    ranks: Object.fromEntries(
      [...new Set([...Object.keys(old.ranks), ...Object.keys(old.bought)])].map((k) => [k, (old.ranks[k] ?? 0) + (old.bought[k] ?? 0)]),
    ),
    points: old.points + card.total,
    line: [
      ...old.line,
      {
        run: old.run,
        ...(old.site !== 'old-cave' ? { site: old.site } : {}),
        chief: state.chief?.name ?? 'The Chief',
        size: Math.floor(state.dragon.size),
        days: Math.round(days * 10) / 10,
        milestones: [...old.reached],
        points: card.total,
        ...(formName(state, state.dragon.jewelled) ? { form: formName(state, state.dragon.jewelled)! } : {}),
        ...(old.earned.length ? { gifts: [...old.earned] } : {}),
        ...(Object.keys(old.bloodline).length ? { blood: { ...old.bloodline } } : {}),
        pass: inheritBloodline(state),
        era: old.era,
        gen: old.gen,
        parent: old.parent,
        ...(old.parent2 ? { parent2: old.parent2 } : {}),
        ...(storied ? { storied } : {}),
        ...(stories ? { stories } : {}),
        ...(work ? { work } : {}),
        ...(old.age ? { age: old.age, season: old.season } : {}),
        ...(old.site === 'depths' ? { depth: Math.max(1, old.depth), ...(depthDone(state) ? { cleared: true } : {}) } : {}),
      },
    ].slice(-L.lineMax),
    challenge: challenge && CHALLENGES.some((c) => c.id === challenge) ? { id: challenge, status: 'on' } : null,
    // an age can be left with its gate unpassed (a debug warren): then the gate is still to do
    gate: inAge(state) && runGateNeeds(state) ? old.gate : Math.min(L.runGates.length, old.gate + 1),
    heirTiers: nextHeirTiers(state),
    kogoat: {
      ...old.kogoat,
      agesUsed: lineage.ages ? [...old.kogoat.agesUsed, lineage.era] : [...old.kogoat.agesUsed],
      pile: { ...old.kogoat.pile, gems: { ...old.kogoat.pile.gems } },
    },
    keepsakes: { packed: [], humAt: 0, ...packForNextRun(state) },
    snails: { ...old.snails },
    shopEarned: [...old.shopEarned],
    shopBought: [...old.shopBought],
    challengeRuns: { ...old.challengeRuns },
    challengeTried: [...old.challengeTried],
    traits: { ...old.traits },
    traitsNow: { ...old.traits },
    traitGift: old.traitGift,
    seen: [...old.seen],
    found: [...old.found],
    bestiary: [...old.bestiary],
    taught: [...old.bestiary],
    lore: { ...old.lore },
    bloodline: lineage.bloodline,
    era: lineage.era,
    gen: lineage.gen,
    parent: lineage.parent,
    parent2: lineage.parent2 ?? 0,
    hourglass: old.hourglass,
    nextSite: old.nextSite,
    nextAge: old.nextAge,
    age,
    season: age ? seasonOpen(state) : 0,
    dragons: { ...old.dragons, won: [...old.dragons.won], kinds: [...old.dragons.kinds] },
    relics: [...old.relics],
    works: Object.fromEntries(Object.entries(old.works).map(([k, w]) => [k, { ...w, shares: w.shares.map((x) => ({ ...x })) }])),
  };
  const next = newGame(now);
  next.legacy = leg;
  // free in the Age of Dragons, bought for anywhere else
  next.dragon.kind = canHatch(next, old.dragons.hatchAs) ? old.dragons.hatchAs : null;
  // where the egg settles: the site picked at the send-off, if the new warren's era has it open
  // the Depths only if the line qualified at its parent's place (nextLineage marks it deep)
  // Nobody gets hurt can't settle where the place itself kills kobolds
  const site =
    challenge === 'unhurt' && UNSAFE_SITES.includes(old.nextSite)
      ? 'old-cave'
      : old.nextSite === 'depths'
        ? lineage.deep
          ? 'depths'
          : 'old-cave'
        : siteOpen(state, old.nextSite, lineage.era, lineage.bloodline)
          ? old.nextSite
          : 'old-cave';
  // a layer a run: a Depths warren starts on its parent's layer, or the one below if the parent finished it
  const depth = site === 'depths' ? childLayer(state, lineage.parent) : 0;
  next.legacy.depth = depth;
  settle(next, site);
  if (depth) enterDepths(next, depth);
  next.fears = state.fears;
  next.losses.died = 0;
  next.settings = state.settings;
  next.craft.reserve = state.craft.reserve;
  next.seed = state.seed;
  const b = TUNING.boosts;
  for (const r of ['wood', 'stone', 'greens'] as const) next.res[r] += b.stores.each * rank(next, 'stores');
  must(next.rooms.den, 'the den').size += b.den.each * rank(next, 'den');
  // keepsakes come along with the egg
  for (const id of leg.keepsakes.came) next.oddities[id] = { count: state.oddities[id]?.count ?? 1, firstAt: now };
  kinArrive(next, kin, now);
  // the long tunnel: every new warren starts with a discovery
  if (workActive(next, 'tunnel')) tunnelFind(next, now);
  kogoatComesAlong(state, next, now);
  snailsComeAlong(state, next, now);
  return next;
}

/** The layer a child of this warren starts on: the parent's, one lower if the parent finished it (1 if it never went down). */
function childLayer(state: GameState, run: number): number {
  if (run === state.legacy.run) return state.legacy.site === 'depths' ? Math.max(1, state.legacy.depth) + (depthDone(state) ? 1 : 0) : 1;
  const e = state.legacy.line.find((x) => x.run === run);
  return e?.depth ? e.depth + (e.cleared ? 1 : 0) : 1;
}

/** The long tunnel leads somewhere: a discovery of any kind the new warren can find. */
function tunnelFind(state: GameState, now: number) {
  const kinds = kindsOpen(state);
  if (!kinds.length) return;
  const rand = rng(state);
  const kind = pick(kinds, rand);
  plantDiscovery(state, kind.id, now, rand);
}

/**
 * Debug: end the run and start the next warren in the Depths at a depth,
 * whether or not the Deep gate is open or the line qualifies. For playtesting.
 */
export function newRunInDepths(state: GameState, now: number, depth: number): GameState {
  const next = newRun(state, now);
  next.legacy.depth = Math.max(1, Math.floor(depth));
  settle(next, 'depths');
  enterDepths(next, depth);
  return next;
}

/** Debug: end the run and start the next warren in the Age of Dragons, at a season, whether or not the Kogoat can lead it there. */
export function newRunInDragons(state: GameState, now: number, season: number): GameState {
  state.legacy.nextAge = '';
  if (state.legacy.nextSite === DEPTHS) state.legacy.nextSite = HOME;
  const next = newRun(state, now);
  next.legacy.age = 'dragons';
  next.legacy.nextAge = 'dragons';
  next.legacy.season = Math.max(1, Math.floor(season));
  next.dragon.kind = canHatch(next, next.legacy.dragons.hatchAs) ? next.legacy.dragons.hatchAs : null;
  return next;
}

export { MILESTONES };

/** Can a warren in `era` settle here? The vent also needs a metal form in the bestiary. */
export function siteOpen(state: GameState, id: string, era: number, bloodline?: Record<string, number>): boolean {
  const d = SITES.find((x) => x.id === id);
  if (!d) return false;
  if (era < d.era) return false;
  if (id === DEPTHS) return depthsOpen(state);
  // a locked site: the next warren's line must carry its trait at rank 2
  if (d.needs) return (bloodline?.[d.needs] ?? 0) >= S.lockedRank;
  if (id === 'fire-vent') return state.legacy.bestiary.some((b) => b in DRAGON_FORMS);
  return true;
}
