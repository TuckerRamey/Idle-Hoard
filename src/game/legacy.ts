// New runs. Milestones (a raid won, a research goal, a dragon size, a
// challenge finished) each count once, ever, and raise an heirloom a tier.
// The first win against the village brings back a stolen egg, and from
// then on a kobold can leave with an egg to start a new warren: a new run.
// The Chieftain's legacy is the other reward: points for how far the run got
// and for what was poured into the tomb or sent down the deep stair, spent on
// small boosts for the runs after.

import { settle } from './rooms';
import { siteOpen } from './sites';
import { placeName, TARGETS } from './data';
import { eatPerKobold, food, population, rawHoardValue } from './economy';
import { eraWork, progressOf, workActive, workDef, workNeeds, worksOffered } from './works';
import { kindsOpen, plantDiscovery } from './expeditions';
import { recordDeath } from './fears';
import {
  CHALLENGES,
  challengeOn,
  hasMilestone,
  nextHeirTiers,
  milestoneDef,
  MILESTONES,
  pendingRank,
  rank,
  rankCost,
  type BoostId,
} from './heirlooms';
import { STARTING_TREE, timesDone } from './research';
import { packForNextRun } from './keepsakes';
import { kogoatComesAlong } from './kogoat';
import { findJar, snailsComeAlong } from './snails';
import { formName, inheritBloodline } from './forms';
import { nextLineage } from './bloodline';
import { archivedStories, kinArrive, mostStoried, storiedOf } from './kin';
import { newGame, newLegacy, rng, type GameState, type Legacy } from './state';
import { TUNING } from './tuning';
import { bandTop, depthPoints, enterDepths } from './depths';

const L = TUNING.legacy;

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
 * runGateSize paces in the same run. After the last gate they stay open.
 */
export function newRunsOpen(state: GameState): boolean {
  return runGateNeeds(state) === null;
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

/** Mark a milestone reached. Returns chronicle lines (none if it was already reached). */
export function reach(state: GameState, id: string): string[] {
  const leg = state.legacy;
  if (leg.milestones.includes(id) || !milestoneDef(id)) return [];
  leg.milestones.push(id);
  leg.reached.push(id);
  leg.points += L.milestonePoints;
  return [`${milestoneDef(id)!.text} The heirloom comes into its own with the next warren.`];
}

/** A raid was won: note the place, and the milestone if it has one. */
export function noteRaidWin(state: GameState, target: string, t: number): string[] {
  const leg = state.legacy;
  if (!leg.beaten.includes(target)) leg.beaten.push(target);
  const out: string[] = [];
  if (milestoneDef(`raid:${target}`)) out.push(...reach(state, `raid:${target}`));
  if (target === 'market-town' && challengeOn(state, 'hurry')) out.push(...finishChallenge(state));
  if (target === 'ancient-keep' && !leg.hourglass) {
    leg.hourglass = true;
    out.push(
      'The dragon came back from the ancient keep with a cracked hourglass. The sand runs both ways. The Chief turned it over and remembered being younger. Then the Chief turned it over again and remembered being older, which was worse. From now on, a new warren can descend from any warren before it.',
    );
  }
  if (target === 'wizard-tower') {
    const jar = findJar(state, t);
    if (jar) out.push(jar);
  }
  return out;
}

const SIZE_GOAL: Record<string, number> = { 'small-band': 200, peaceful: 250, 'copper-hearted': 200, unhurt: 200, unscientific: 150 };

function finishChallenge(state: GameState): string[] {
  const c = state.legacy.challenge;
  if (!c || c.status !== 'on') return [];
  c.status = 'done';
  const def = CHALLENGES.find((x) => x.id === c.id);
  const first = !hasMilestone(state, `challenge:${c.id}`);
  if (first) state.legacy.points += L.challengePoints;
  return [`Challenge done: ${def?.name ?? c.id}.`, ...reach(state, `challenge:${c.id}`)];
}

export function failChallenge(state: GameState, why: string): string[] {
  const c = state.legacy.challenge;
  if (!c || c.status !== 'on') return [];
  c.status = 'failed';
  const def = CHALLENGES.find((x) => x.id === c.id);
  return [`The ${def?.name.toLowerCase() ?? ''} challenge is over: ${why} The run carries on as usual.`];
}

/** Checked every step: records, milestones and the challenge. Cheap: a few comparisons. */
export function legacyStep(state: GameState, at: number): string[] {
  const leg = state.legacy;
  const out: string[] = [];
  const pop = population(state);
  if (pop > leg.peakKobolds) leg.peakKobolds = pop;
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
    if (c.id === 'unhurt' && state.losses.died > leg.stair) out.push(...failChallenge(state, 'a kobold died.'));
    else if (c.id === 'hurry' && at - state.createdAt > 5 * 86_400_000) out.push(...failChallenge(state, 'day 5 has passed.'));
    else if (SIZE_GOAL[c.id] && size >= SIZE_GOAL[c.id]) out.push(...finishChallenge(state));
  }
  return out;
}

// ---------- the end-of-run rooms ----------

/** Pour a share of every metal and gem into the Chief's tomb. Returns the worth poured (before shine). */
export function pourTomb(state: GameState, share: number): number {
  if (!newRunsOpen(state) || !(share > 0)) return 0;
  const f = Math.min(1, share);
  const before = rawHoardValue(state);
  for (const r of ['copper', 'silver', 'gold', 'platinum'] as const) state.res[r] -= Math.floor(state.res[r] * f);
  for (const g of Object.keys(state.gems)) state.gems[g] -= Math.floor(state.gems[g] * f);
  const poured = Math.max(0, before - rawHoardValue(state));
  state.legacy.tomb += poured;
  return poured;
}

const STAIR_FEARS = [
  'the bottom',
  'the dark between the steps',
  'the thing that counts the steps',
  'the echo on the stair',
  'stairs in general',
  'the stair looking back',
];

/** Send idle crowd kobolds down the deep stair. Returns chronicle lines. */
export function sendDownStair(state: GameState, n: number, t: number): string[] {
  if (!newRunsOpen(state)) return [];
  const k = Math.max(0, Math.min(Math.floor(n), state.idle));
  if (!k) return [];
  const out: string[] = [];
  state.idle -= k;
  for (let i = 0; i < k; i++) {
    const cause = STAIR_FEARS[Math.min(STAIR_FEARS.length - 1, Math.floor(state.legacy.stair / L.stairFearEvery))];
    state.legacy.stair++;
    const line = recordDeath(state, cause, 'deep stair', t);
    if (line) out.push(line);
  }
  out.push(`${k} kobold${k === 1 ? '' : 's'} went down the deep stair. Somebody shouted something from the bottom. It sounded happy.`);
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
  const size = state.dragon.size;
  rows.push({ what: `Dragon, ${Math.floor(size)} paces`, points: Math.max(0, (size - L.pointsFromPaces) / 10) * L.pointsPerTenPaces });
  rows.push({
    what: 'Hoard earned',
    points: Math.max(0, Math.log10(Math.max(1, state.totalEarned) / L.pointsFromWorth)) * L.pointsPerWorthDecade,
  });
  rows.push({ what: `Most kobolds at once, ${leg.peakKobolds}`, points: leg.peakKobolds / L.koboldsPerPoint });
  const projects = state.research.done.filter((x) => x !== 'scientific-method').length;
  rows.push({ what: `Research, ${projects} projects`, points: projects * L.pointsPerProject });
  const raided = TARGETS.filter((x) => leg.beaten.includes(x.id));
  rows.push({ what: `Places beaten, ${raided.length}`, points: raided.reduce((a, x) => a + (L.raidPoints[x.id] ?? 0), 0) });
  if (leg.tomb > 0) rows.push({ what: "The Chief's tomb", points: leg.tomb / L.tombWorthPerPoint });
  if (leg.stair > 0) rows.push({ what: `The deep stair, ${leg.stair} kobolds`, points: leg.stair * L.stairPoints });
  // the Depths: everything counts for more the deeper the warren got
  const deep = depthPoints(state);
  if (deep > 1) for (const r of rows) r.points *= deep;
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
  const lineage = nextLineage(state);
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
        ...(old.site === 'depths' ? { depth: Math.max(1, old.depth) } : {}),
      },
    ].slice(-L.lineMax),
    challenge: challenge && CHALLENGES.some((c) => c.id === challenge) ? { id: challenge, status: 'on' } : null,
    gate: Math.min(L.runGates.length, old.gate + 1),
    heirTiers: nextHeirTiers(state),
    kogoat: {
      ...old.kogoat,
      agesUsed: lineage.ages ? [...old.kogoat.agesUsed, lineage.era] : [...old.kogoat.agesUsed],
      pile: { ...old.kogoat.pile, gems: { ...old.kogoat.pile.gems } },
    },
    keepsakes: { packed: [], humAt: 0, ...packForNextRun(state) },
    snails: { ...old.snails },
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
    relics: [...old.relics],
    works: Object.fromEntries(Object.entries(old.works).map(([k, w]) => [k, { ...w, shares: w.shares.map((x) => ({ ...x })) }])),
  };
  const next = newGame(now);
  next.legacy = leg;
  // where the egg settles: the site picked at the send-off, if the new warren's era has it open
  // the Depths only if the line qualified at its parent's place (nextLineage marks it deep)
  const site =
    old.nextSite === 'depths'
      ? lineage.deep
        ? 'depths'
        : 'old-cave'
      : siteOpen(state, old.nextSite, lineage.era, lineage.bloodline)
        ? old.nextSite
        : 'old-cave';
  // the deep line: a Depths warren descended from one starts at the top of the band its parent reached
  const depth = site === 'depths' ? bandTop(parentDepth(state, lineage.parent)) : 0;
  next.legacy.depth = depth;
  settle(next, site);
  if (depth) enterDepths(next, depth);
  next.fears = state.fears;
  next.losses.died = 0;
  next.settings = state.settings;
  next.seed = state.seed;
  const b = TUNING.boosts;
  for (const r of ['wood', 'stone', 'greens'] as const) next.res[r] += b.stores.each * rank(next, 'stores');
  next.rooms.den.size += b.den.each * rank(next, 'den');
  // keepsakes come along with the egg
  for (const id of leg.keepsakes.came) next.oddities[id] = { count: state.oddities[id]?.count ?? 1, firstAt: now };
  kinArrive(next, kin, now);
  // the long tunnel: every new warren starts with a discovery
  if (workActive(next, 'tunnel')) tunnelFind(next, now);
  kogoatComesAlong(state, next, now);
  snailsComeAlong(state, next, now);
  return next;
}

/** How deep a parent warren got in the Depths (1 if it never went down). */
function parentDepth(state: GameState, run: number): number {
  if (run === state.legacy.run) return state.legacy.site === 'depths' ? Math.max(1, state.legacy.depth) : 1;
  return state.legacy.line.find((e) => e.run === run)?.depth ?? 1;
}

/** The long tunnel leads somewhere: a discovery of any kind the new warren can find. */
function tunnelFind(state: GameState, now: number) {
  const kinds = kindsOpen(state);
  if (!kinds.length) return;
  const rand = rng(state);
  const kind = kinds[Math.floor(rand() * kinds.length) % kinds.length];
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

export { MILESTONES };
