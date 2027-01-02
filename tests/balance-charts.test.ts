// `npm run charts`: the balance curves, worked out straight from the formulas
// and TUNING (no scripted player), written to balance/charts.html. That page
// isn't kept in the repo: GitHub rebuilds it after every merge to main.
// Skipped in a plain `npm test`.
//
// The curves show the best case a run allows: every heirloom at the highest
// tier it can have by then (one tier a run, so run n has tier n − 1), and
// every research project that raises raid power or shine done. Legacy boosts
// (War chief, Dragon-friend and so on) are left out, since how many a player
// buys depends on their points. Where a formula needs game state, it is
// written out here from TUNING; keep those in step with the rules if they change.
import { ART_KINDS } from '../src/game/art';
import { fireHolds, heatAt, sizeFor } from '../src/game/alloys';
import { ALLOYS, type Grade } from '../src/game/state';
import { it } from 'vitest';
import { TUNING } from '../src/game/tuning';
import { hoardNeed } from '../src/game/dragon';
import { damageShare, dragonMight, lootShare, marginLoss, winChance } from '../src/game/raids';
import { crusadeArmy } from '../src/game/defence';
import { DEEP_TARGETS, DISCOVERY_KINDS, placeName, roomDef, ROOMS, TARGETS } from '../src/game/data';
import { METALS } from '../src/game/kogoat';
import { CREW_CAPS } from '../src/game/rooms';
import { ADAPTATIONS, SITES, TRUE_FORMS } from '../src/game/sites';
import { giftName } from '../src/game/forms';
import { projectCost, RESEARCH, STARTING_TREE, tierOf } from '../src/game/research';
import { newGame } from '../src/game/state';
import { bestFocuses, focusOutput } from '../src/game/colonies';
import { FOCUSES, SITE_KINDS } from '../src/game/colony-sites';
import { artifactWorth, ruinPoints } from '../src/game/guarded';
import { guardHours, guardPower } from '../src/game/snoop';
import { terrorCost, terrorName, terrorRichness, terrorSize, terrorWeight } from '../src/game/terrors';
import { WORKS, workNeeds } from '../src/game/works';
import { chalicesWanted, feastMeat } from '../src/game/moots';
import { WEIRD } from '../src/game/pageant';
import { KINDS, statLine } from '../src/game/kinds';
import { CONTESTS, lairsOf, rivalIn, rivalScore } from '../src/game/rivals';
import { hoardCesrium } from '../src/game/legacy';
import { BOOSTS } from '../src/game/heirlooms';
import { SHOP, shopPrice } from '../src/game/shop';
import { CHATTER, rippleRadius } from '../src/render/chatter';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const L = TUNING.legacy;

/** Product of every research multiplier of a kind (projects that repeat are left out). */
function researchMult(kind: string): number {
  let m = 1;
  for (const p of RESEARCH) {
    if (p.repeats) continue;
    for (const e of p.effects) if (e.kind === kind && 'mult' in e) m *= e.mult;
  }
  return m;
}

/** Best heirloom tier in run n: one tier a run, up to platinum. */
const tierIn = (run: number) => Math.min(4, run - 1);
const range = (a: number, b: number, step: number) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);
const round = (v: number, d = 0) => Math.round(v * 10 ** d) / 10 ** d;
const METAL_VALUE: Record<string, number> = { copper: 1, silver: 10, gold: 100, platinum: 1_000, gems: 1 };
/** Worth on the hoard of a load of loot (stores, oil, eggs and arms aren't hoard). */
const lootWorth = (L: Record<string, number>) => Object.entries(L).reduce((a, [k, n]) => a + (METAL_VALUE[k] ?? 0) * n, 0);
const LOOT_NAME: Record<string, string> = { gems: 'worth of gems', wood: 'wood', oil: 'oil', eggs: 'eggs', arms: 'giant-forged arms' };
const lootWords = (L: Record<string, number>, otherOnly = false) =>
  Object.entries(L)
    .filter(([k]) => !otherOnly || !(k in METAL_VALUE))
    .map(([k, n]) => `${n.toLocaleString('en-US')} ${LOOT_NAME[k] ?? k}`)
    .join(', ') || '-';

/** The dragon's own might at a size. */
function dragonPowerAt(size: number) {
  return dragonMight(size);
}

/** Seconds between arrivals with a full larder and no den elder, at an appeal and warren size. */
function arrivalSeconds(appeal: number, pop: number, hat: number) {
  const crowd = (1 + (pop / TUNING.crowdScale) ** TUNING.crowdPower) * Math.min(1, ((pop + 1) / TUNING.earlyKobolds) ** 2);
  return Math.max(TUNING.minArrivalSeconds, ((TUNING.secondsPerAppeal / Math.max(1, appeal)) * crowd) / hat);
}

/** ln(n!) */
function lnFact(n: number): number {
  let s = 0;
  for (let i = 2; i <= n; i++) s += Math.log(i);
  return s;
}

/**
 * Kobold noises: the chance a ripple reaches at least n kobolds (the first one counted). Each kobold that makes the
 * noise passes it to up to `picks` others, each echoing with chance p: a branching process whose total size has an
 * exact formula, P(size = n) = (1/n) · C(picks·n, n−1) · p^(n−1) · (1−p)^(picks·n − n + 1). It assumes there are always
 * enough quiet kobolds in reach, so it's the most a ripple can do; a small or spread-out warren cuts it short sooner.
 */
export function rippleAtLeast(p: number, picks: number, max: number): number[][] {
  const exact = (n: number) =>
    Math.exp(
      lnFact(picks * n) -
        lnFact(n - 1) -
        lnFact(picks * n - n + 1) -
        Math.log(n) +
        (n - 1) * Math.log(p) +
        (picks * n - n + 1) * Math.log(1 - p),
    );
  const pts: number[][] = [];
  let below = 0;
  for (let n = 1; n <= max; n++) {
    pts.push([n, 1 - below]);
    below += exact(n);
  }
  return pts;
}

/** Kobolds of strength `each` it takes to be sure of beating `power`, even with the worst luck. */
const sureBand = (power: number, each: number) => Math.ceil(power / (1 - TUNING.combat.luck) / each - 1e-9);

export function balanceData() {
  const shineResearch = researchMult('shine');
  const raidResearch = researchMult('raidPower');
  const runs = [1, 2, 3, 4, 5];

  // 1. raw hoard (before shine) the dragon needs at each size, by run
  const hoard = runs.map((run) => {
    const shine = L.egg.shine[tierIn(run)]! * shineResearch;
    return { label: `Run ${run}`, shine: round(shine, 2), pts: range(10, 1000, 10).map((s) => [s, round(hoardNeed(s) / shine)]) };
  });

  // 2. trained kobolds in iron kit needed for an even fight at each gate place, in the run it's the gate
  const CB = TUNING.combat;
  const ironTrained = CB.kit.iron * CB.trained;
  const gates = [...new Set([...L.runGates, 'walled-city', 'ancient-keep', 'kings-castle'])].map((id, i) => {
    const t = TARGETS.find((x) => x.id === id)!;
    const run = i + 1;
    const mult = raidResearch * L.egg.raid[tierIn(run)]!;
    return {
      label: t.name,
      run,
      power: t.power,
      mult: round(mult, 3),
      pts: range(TUNING.raidSize, 1200, 10).map((s) => [s, Math.max(0, Math.ceil((t.power / mult - dragonPowerAt(s)) / ironTrained))]),
    };
  });

  // 2b. dragon might by size; how a fight goes by ratio; carrying home from the market town by wins there
  const might = [{ label: 'Dragon might', pts: range(TUNING.raidSize, 1200, 10).map((s) => [s, round(dragonMight(s))]) }];
  const lossK = TUNING.raidLossBase;
  const fight = [
    { label: 'Win chance', pts: range(0.5, 2.5, 0.05).map((x) => [round(x, 2), round(winChance(x) * 100, 1)]) },
    {
      label: 'Loot brought home, on a win',
      pts: range(0.5, 2.5, 0.05).map((x) => [round(x, 2), x < 1 ? 0 : round(lootShare(x) * 100, 1)]),
    },
    {
      label: 'Kobolds lost (without kit)',
      pts: range(0.5, 2.5, 0.05).map((x) => [round(x, 2), round(marginLoss(lossK, x, x >= 1) * 100, 1)]),
    },
  ];
  const mt = TARGETS.find((x) => x.id === 'market-town')!;
  const worthOf: Record<string, number> = { copper: 1, silver: 10, gold: 100, platinum: 1000 };
  const carried = (m: number, cap: number) => {
    let left = cap,
      got = 0,
      all = 0;
    for (const k of ['platinum', 'gold', 'silver', 'copper']) {
      const n = (mt.loot[k as keyof typeof mt.loot] ?? 0) * m;
      const take = Math.min(n, Math.floor(left / CB.weight.coin));
      left -= take * CB.weight.coin;
      got += take * worthOf[k]!;
      all += n * worthOf[k]!;
    }
    return all ? got / all : 1;
  };
  const carry300 = [0, 20, 50, 100].map((p) => ({
    label: p ? `Dragon + ${p} porters` : 'Dragon alone',
    pts: range(0, 12, 1).map((w) => [
      w,
      round(carried(Math.min(TUNING.raids.lootCap, TUNING.raids.lootGrowth ** w), 300 * CB.dragonCarry + p * CB.koboldCarry) * 100, 1),
    ]),
  }));

  // 2c. the first crusade (era 4): Watch guards in iron kit, trained, needed to hold, with the dragon home on the hoard it needs, a full line and run-5 boosts
  const lineFull = (TUNING.gifts.slots + TUNING.adaptations.slots) * 3;
  const hardy = CB.hardiness ** lineFull;
  const boost5 = raidResearch * L.egg.raid[tierIn(5)]!;
  const crusade = {
    army: Math.round(crusadeArmy(4)),
    ranks: lineFull,
    hardy: round(hardy, 2),
    sets: [
      {
        label: 'Full line, iron kit',
        pts: range(400, 1200, 20).map((s) => [
          s,
          Math.max(
            0,
            Math.ceil(
              (crusadeArmy(4) / boost5 - dragonMight(s) * (1 + CB.hoardFury * Math.log10(1 + hoardNeed(s)))) /
                (ironTrained * hardy * CB.watch),
            ),
          ),
        ]),
      },
      {
        label: 'No gifts or adaptations, iron kit',
        pts: range(400, 1200, 20).map((s) => [
          s,
          Math.max(
            0,
            Math.ceil(
              (crusadeArmy(4) / boost5 - dragonMight(s) * (1 + CB.hoardFury * Math.log10(1 + hoardNeed(s)))) / (ironTrained * CB.watch),
            ),
          ),
        ]),
      },
    ],
  };

  // 3. days to grow the warren, at a 300-pace dragon on the hoard it needs and 10 kinds of oddity
  const appeal =
    TUNING.baseAppeal +
    TUNING.appealPerWorthDecade * Math.log10(1 + hoardNeed(300)) +
    TUNING.appealPerDragonPace * 300 +
    TUNING.appealPerOddity * 10;
  // The Kogoat case: three burials (copper, silver, gold), so its lost-kobold encounter is on,
  // with the copper, silver and gold it buried itself in on its pile, and the town bell at its top level.
  const K = TUNING.kogoat;
  const pile = K.buryPieces * (1 + 10 + 100);
  const pileAppeal = K.pileAppealPerWorthDecade * Math.log10(1 + pile);
  const bell = 1 + 0.03 * TUNING.keepsakes.maxLevel;
  const lostPerHour = (K.lostKobolds[0] + K.lostKobolds[1]) / 2 / ((K.encounterHours[0] + K.encounterHours[1]) / 2);
  const warrenCases = [
    { label: 'Run 1, no bonuses', hat: L.hat.beds[0], appeal, boost: 1, lost: 0 },
    { label: 'Run 3, hat tier 2', hat: L.hat.beds[tierIn(3)], appeal, boost: 1, lost: 0 },
    {
      label: 'Run 3, plus the Kogoat and town bell',
      hat: L.hat.beds[tierIn(3)],
      appeal: appeal + pileAppeal,
      boost: bell,
      lost: lostPerHour,
    },
  ];
  const warren = warrenCases.map((c) => {
    let t = 0;
    const pts: number[][] = [];
    for (let k = 10; k <= 1200; k++) {
      if (k % 10 === 0) pts.push([k, round(t / 86_400, 2)]);
      // arrivals and lost kobolds both add to the warren: combine their rates
      const rate = 1 / arrivalSeconds(c.appeal, k, c.hat! * c.boost) + c.lost / 3600;
      t += 1 / rate;
    }
    return { label: c.label, pts };
  });

  // 4. lab-worker hours for a median project at each tier (cost by tier: base × tierCostRise per tier past the first)
  const pts = STARTING_TREE.filter((p) => !p.repeats)
    .map((p) => p.points)
    .sort((a, b) => a - b);
  const median = pts[Math.floor(pts.length / 2)];
  const research = [0, 4].map((tier) => ({
    label: `Notebook tier ${tier}`,
    pts: range(1, 10, 1).map((t) => [
      t,
      round((median! * TUNING.tierCostRise ** (t - 1)) / (TUNING.perWorkerPerHour.research * L.notebook.research[tier]!), 1),
    ]),
  }));
  // every project by tier: points and the biggest resource cost, starting tree and the rest
  const fresh = newGame(0);
  const maxTier = Math.max(...RESEARCH.map(tierOf));
  const tiers = range(1, maxTier, 1).map((t) => {
    const all = RESEARCH.filter((p) => tierOf(p) === t);
    const start = all.filter((p) => p.start);
    const costs = all.map((p) => ({ p, c: projectCost(fresh, p) }));
    let big = { amount: 0, res: '', name: '' };
    for (const { p, c } of costs)
      for (const [r, n] of Object.entries(c.cost)) if ((n ?? 0) > big.amount) big = { amount: n ?? 0, res: r, name: p.name };
    const each = costs.map(({ c }) => c.points);
    return {
      tier: t,
      start: start.length,
      others: all.length - start.length,
      lo: round(Math.min(...each)),
      hi: round(Math.max(...each)),
      startPoints: round(start.reduce((a, p) => a + projectCost(fresh, p).points, 0)),
      resRise: round(TUNING.tierResourceRise ** (t - 1), 2),
      big,
    };
  });
  // Dragon-taught: each form's project, its tier and its cost
  const formName = (id: string) =>
    (
      ({
        ...Object.fromEntries(TRUE_FORMS.map((f) => [f.id, f.name])),
        copper: 'Copper dragon',
        silver: 'Silver dragon',
        gold: 'Gold dragon',
        platinum: 'Platinum dragon',
        jewelled: 'Jewelled',
      }) as Record<string, string>
    )[id] ?? id;
  const taught = RESEARCH.filter((p) => p.branch === 'dragon').map((p) => {
    const c = projectCost(fresh, p);
    return {
      form: formName(p.taughtBy ?? ''),
      name: p.name,
      tier: tierOf(p),
      points: round(c.points),
      cost: Object.entries(c.cost)
        .map(([r, n]) => `${(n ?? 0).toLocaleString('en-US')} ${r}`)
        .join(', '),
      does: p.description.split('. ').slice(1).join('. '),
    };
  });
  const treePoints = round(STARTING_TREE.reduce((a, p) => a + projectCost(fresh, p).points, 0));
  // when key 1 lands: days for a lab to research the whole starting tree. Points a researcher an
  // hour for each lab are worked out in plans/bloodlines.md 7c from perWorkerPerHour.research
  // (1.3) and the lab's bonuses: Lab notebooks and an elder; the silver notebook and a stronger
  // elder; every lab bonus and 5 ranks of Remembered lore; plus Rune-marked 3 and 10 ranks.
  const key1 = [
    { lab: 'Run 1 (Lab notebooks, an elder)', rate: 2.0 },
    { lab: 'Mid (silver notebook, a stronger elder)', rate: 3.2 },
    { lab: 'Late (every lab bonus, 5 ranks of Remembered lore)', rate: 10.9 },
    { lab: 'Late, Rune-marked 3 and 10 ranks of Remembered lore', rate: 21.4 },
  ].map((r) => ({ ...r, d30: round(treePoints / (r.rate * 30) / 24, 1), d100: round(treePoints / (r.rate * 100) / 24, 1) }));

  // 5. wood and stone to dig the lair big enough for the dragon (hoard's own room left out)
  const k = TUNING.digCostStep / Math.log(1 + TUNING.digCostRise);
  const base = TUNING.digCostBase.wood + TUNING.digCostBase.stone;
  const dug = (size: number, from = TUNING.lairStart) =>
    base * k * ((1 + TUNING.digCostRise) ** (size / TUNING.digCostStep) - (1 + TUNING.digCostRise) ** (from / TUNING.digCostStep));
  const lair = range(100, 500, 5).map((s) => [s, round(Math.max(0, dug(s / TUNING.lairShare)))]);

  // 6. wood and stone to dig the den for a warren, plain and with every bonus a well-played run has:
  // digging research, a den elder with Thrifty and three Snugs (four perks), bed research, and the hat
  const digResearch = researchMult('digCost');
  const bedResearch = researchMult('beds');
  const snug = 1 + TUNING.perk.snug * (TUNING.elderPerks - 1);
  const thrifty = 1 - TUNING.perk.thrifty;
  const denCases = [
    { label: 'No bonuses', beds: 1, cost: 1 },
    { label: 'Run 3, all bonuses', beds: bedResearch * snug * L.hat.beds[tierIn(3)]!, cost: digResearch * thrifty },
    { label: 'Run 5, all bonuses', beds: bedResearch * snug * L.hat.beds[tierIn(5)]!, cost: digResearch * thrifty },
  ];
  const den = denCases.map((c) => ({
    label: c.label,
    pacesPerBed: round(TUNING.pacesPerBed / c.beds, 2),
    costMult: round(c.cost, 3),
    pts: range(50, 1200, 10).map((n) => [
      n,
      round(Math.max(0, dug(Math.max(TUNING.denStart, (n * TUNING.pacesPerBed) / c.beds), TUNING.denStart)) * c.cost),
    ]),
  }));

  // 7. the snails: how many over a run by Snail burrow rank, and what they'd spend an hour against room size
  const SN = TUNING.snails;
  const snailCount = [0, 2, 4].map((r) => {
    const cap = SN.cap + TUNING.boosts.snails.each * r;
    let n = Math.min(SN.start, cap);
    const pts: number[][] = [];
    for (let h = 0; h <= 120; h += 1) {
      if (h > 0 && h % SN.breedHours === 0) n = Math.min(cap, n + Math.max(1, Math.ceil(n / SN.breedPer)));
      pts.push([h, n]);
    }
    return { label: `Burrow rank ${r} (cap ${cap})`, cap, pts };
  });
  const snailFull = snailCount.map((c) => c.pts.find((p) => p[1]! >= c.cap)![0]);
  // every snail in a room of this size, each at its pace an hour; wood per hour (stone is the same)
  const snailCost = snailCount.map((c) => ({
    label: `${c.cap} snails`,
    pts: range(20, 1000, 10).map((size) => [
      size,
      round(
        c.cap *
          SN.pacesPerHour *
          TUNING.digCostBase.wood *
          (1 + TUNING.digCostRise) ** (Math.max(0, size - TUNING.workRoomDigOffset) / TUNING.digCostStep),
        1,
      ),
    ]),
  }));
  const snails = {
    count: snailCount,
    cost: snailCost,
    full: snailFull,
    pacesPerHour: SN.pacesPerHour,
    digPerKobold: TUNING.digPacesPerHour,
    woodPerWorker: TUNING.perWorkerPerHour.wood,
    breedHours: SN.breedHours,
    breedPer: SN.breedPer,
    reserve: SN.reserveStart,
    storeHours: TUNING.storageHours,
    pacesPerWorker: TUNING.pacesPerWorker,
    roomStart: TUNING.roomStart,
  };

  // 8. elders: how long an empty room seat waits for a name, and for an elder, by crew size.
  // A room tells a story every stories.hours worker-hours (well fed), and while its seat is
  // empty the story names someone. The named kobold becomes elder after elderHours more.
  const elders = {
    storyHours: TUNING.stories.hours,
    elderHours: TUNING.elderHours,
    candidateHours: TUNING.candidateHours,
    candidatesMax: TUNING.candidatesMax,
    sets: [
      { label: 'Until someone is named', pts: range(1, 60, 1).map((n) => [n, round(TUNING.stories.hours / n, 2)]) },
      { label: 'Until they are elder', pts: range(1, 60, 1).map((n) => [n, round(TUNING.stories.hours / n + TUNING.elderHours, 2)]) },
    ],
  };

  // 9. food: how many kobolds the moss fields keep arriving, by fields size. Fields full, nothing
  // in store, no research or elders. Arrivals stop when greens made = greens eaten and come at
  // full speed with arrivalFoodKobolds kobolds' worth of eating to spare. Herders' animals eat pensGreensPerHerder each.
  const G = TUNING.perWorkerPerHour.greens;
  const eat = TUNING.greensPerKobold;
  const herd = TUNING.pensGreensPerHerder;
  const spareK = TUNING.arrivalFoodKobolds;
  const fieldFit = (size: number) => Math.floor(size / TUNING.pacesPerWorker + 1e-9);
  const food = {
    roomStart: TUNING.fieldsStart,
    pacesPerWorker: TUNING.pacesPerWorker,
    greens: G,
    eat,
    herd,
    spareK,
    startGreens: TUNING.startStock.greens,
    sets: [
      { label: 'Arrivals stop, pens empty', pts: range(10, 150, 10).map((s) => [s, round((fieldFit(s) * G) / eat, 1)]) },
      { label: 'Full speed, pens empty', pts: range(10, 150, 10).map((s) => [s, round(Math.max(0, (fieldFit(s) * G) / eat - spareK), 1)]) },
      {
        label: 'Arrivals stop, pens as full as the fields',
        pts: range(10, 150, 10).map((s) => [s, round((fieldFit(s) * (G - herd)) / eat, 1)]),
      },
      {
        label: 'Full speed, pens as full as the fields',
        pts: range(10, 150, 10).map((s) => [s, round(Math.max(0, (fieldFit(s) * (G - herd)) / eat - spareK), 1)]),
      },
    ],
  };

  // 10. digging a work room: wood for each worker's space, and in all from the starting room.
  // Work rooms dig as if workRoomDigOffset paces smaller than they are. Stone is the same.
  const workDug = (from: number, to: number) =>
    TUNING.digCostBase.wood *
    k *
    ((1 + TUNING.digCostRise) ** ((to - TUNING.workRoomDigOffset) / TUNING.digCostStep) -
      (1 + TUNING.digCostRise) ** ((from - TUNING.workRoomDigOffset) / TUNING.digCostStep));
  const startFit = Math.floor(TUNING.roomStart / TUNING.pacesPerWorker);
  const P = TUNING.pacesPerWorker;
  const workDig = {
    startFit,
    offset: TUNING.workRoomDigOffset,
    sets: [
      {
        label: 'In all, from the starting room',
        pts: range(startFit + 1, 100, 1).map((n) => [n, round(workDug(TUNING.roomStart, n * P))]),
      },
      { label: "For this worker's space alone", pts: range(startFit + 1, 100, 1).map((n) => [n, round(workDug((n - 1) * P, n * P), 1)]) },
    ],
  };

  // 11. the start: digger-hours to dig a work room from its starting size, with a room's first
  // easyDigPaces cleared easyDigMult times as fast, and without (no research or elders).
  const D0 = TUNING.digPacesPerHour;
  const easyHours = (to: number, from = TUNING.roomStart) => {
    const easyTo = Math.min(to, TUNING.easyDigPaces);
    const easy = Math.max(0, easyTo - from) / (D0 * TUNING.easyDigMult);
    return easy + Math.max(0, to - Math.max(from, TUNING.easyDigPaces)) / D0;
  };
  const start = {
    roomStart: TUNING.roomStart,
    fieldsStart: TUNING.fieldsStart,
    denStart: TUNING.denStart,
    easyPaces: TUNING.easyDigPaces,
    easyMult: TUNING.easyDigMult,
    perWorker: TUNING.pacesPerWorker,
    perBed: TUNING.pacesPerBed,
    greens: G,
    eat,
    spareK,
    digPerHour: D0,
    sets: [
      {
        label: 'Easy first ' + TUNING.easyDigPaces + ' paces',
        pts: range(TUNING.roomStart, 200, 5).map((s) => [s, round(easyHours(s), 1)]),
      },
      { label: 'Normal speed all the way', pts: range(TUNING.roomStart, 200, 5).map((s) => [s, round((s - TUNING.roomStart) / D0, 1)]) },
    ],
  };

  // carry-over, by run
  const carry = runs.map((run) => {
    const t = tierIn(run);
    const shine = L.egg.shine[t];
    return {
      run,
      tier: t,
      shine,
      raid: L.egg.raid[t],
      grow: L.scale.grow[t],
      meat: L.scale.meat[t],
      research: L.notebook.research[t],
      beds: L.hat.beds[t],
      ceiling: round((TUNING.hoardNeedStep * Math.log(shine!)) / Math.log(TUNING.hoardNeedGrowth), 1),
      ceilingAdult: round((TUNING.hoardNeedStep * Math.log(shine!)) / Math.log(TUNING.adultNeedGrowth), 0),
      hoursTo300: round((300 - TUNING.hatchSize) / (TUNING.growPerHour * L.scale.grow[t]!)),
      gate: L.runGates[run - 1] ? TARGETS.find((x) => x.id === L.runGates[run - 1])!.name : 'none (runs stay open)',
    };
  });

  // growing past Adult: days to Elder and Ancient on each seasoning, and what it costs a day
  const metalValue: Record<string, number> = { copper: 1, silver: 10, gold: 100, platinum: 1000 };
  const ELDER = 600;
  const ANCIENT = 1000;
  const seasons = [
    ['Plain meat', TUNING.adultSlow, 'none'] as const,
    ...Object.entries<number>(TUNING.seasonGrow).map(([m, g]) => [m[0]!.toUpperCase() + m.slice(1), g, m] as const),
  ];
  const daysFor = (paces: number, g: number) => round(paces / (TUNING.growPerHour * g) / 24, 1);
  const costDay = (size: number, m: string) =>
    m === 'none' ? '' : `${Math.round((hoardNeed(size) * TUNING.seasonCostPerDay) / metalValue[m]!).toLocaleString('en-US')} ${m}`;
  const adult = {
    size: TUNING.adultSize,
    elder: ELDER,
    ancient: ANCIENT,
    need: [TUNING.adultSize, ELDER, ANCIENT].map((x) => round(hoardNeed(x))),
    rows: seasons.map(([name, g, m]) => ({
      name,
      grow: g,
      toElder: daysFor(ELDER - TUNING.adultSize, g),
      toAncient: daysFor(ANCIENT - ELDER, g),
      atAdult: costDay(TUNING.adultSize, m),
      atElder: costDay(ELDER, m),
      atAncient: costDay(ANCIENT, m),
    })),
  };
  // the gem garnish: gems eaten growing from one size to another = ∫ size × garnishPerPaceDay d(days),
  // with days per pace = 1 ÷ (growPerHour × growth × 24)
  const gemsBetween = (a: number, b: number, g: number) =>
    Math.round((TUNING.garnishPerPaceDay * (b * b - a * a)) / 2 / (TUNING.growPerHour * g * 24));
  const garnish = {
    perDay: [TUNING.adultSize, ELDER, ANCIENT].map((x) => round(x * TUNING.garnishPerPaceDay, 1)),
    jewelledGems: TUNING.jewelledAt * TUNING.jewelEaten,
    rows: seasons.map(([name, g]) => ({
      name,
      toElder: gemsBetween(TUNING.adultSize, ELDER, g),
      toAncient: gemsBetween(ELDER, ANCIENT, g),
    })),
  };

  const eye = TUNING.boosts.eye.each;
  const appealAt = (worth: number, size: number) =>
    TUNING.baseAppeal + TUNING.appealPerWorthDecade * Math.log10(1 + worth) + TUNING.appealPerDragonPace * size;
  const late = appealAt(1e9, 300);

  // metal forms at Elder: what each does for the rest of the run, against something already known
  const FM = TUNING.forms;
  const forms = [
    {
      form: 'Copper dragon',
      does: `shinies ×${FM.copperShinies}`,
      worth: `about ${round((FM.copperShinies - 1) / eye, 2)} ranks of Chief's eye, for the explorers' shinies only`,
    },
    {
      form: 'Silver dragon',
      does: `refining ×${FM.silverRefine}`,
      worth: `about ${round((FM.silverRefine - 1) / eye, 2)} ranks of Chief's eye, for the shamans only`,
    },
    {
      form: 'Gold dragon',
      does: `appeal +${FM.goldAppeal}`,
      worth: `arrivals +${Math.round((FM.goldAppeal / late) * 100)}% at appeal ${round(late, 0)}`,
    },
    {
      form: 'Platinum dragon',
      does: 'a 5th trick for every elder',
      worth: `an elder's 5th lands ${TUNING.elderPerks * TUNING.elderPerkDays} days after taking the seat`,
    },
  ];

  // gifts the line carries, by rank, and how long a line takes to fill
  const GF = TUNING.gifts;
  const giftIds = ['magpie-eyed', 'silver-tongued', 'gold-hungry', 'platinum-throated', 'sharp-eyed', 'tough-hides'] as const;
  const gifts = {
    slots: GF.slots,
    inherit: GF.inherit,
    rows: giftIds.map((id) => ({
      gift: id,
      ranks: GF[id].map((x) => `${Math.round(x * 100)}%`),
      eye: round(GF[id][GF[id].length - 1]! / eye, 1),
    })),
    fullRuns: Math.ceil((GF.slots * 3) / GF.inherit),
  };

  // eras and generations down one line, run by run (each warren from the last)
  const GEN = L.generationsPerEra;
  const eras = range(1, 12, 1).map((run) =>
    run === 1 ? { run, era: 0, gen: 0 } : { run, era: 1 + Math.floor((run - 2) / GEN), gen: 1 + ((run - 2) % GEN) },
  );

  // ranks a line can hold at the start of each era: one branch down the line, against joining lines.
  // Each run passes down `inherit` rank of each kind. Joining builds the start of an era from
  // `joinAncestors` branches run side by side through the era before, once a line has reached
  // `joinFromEra` (the first branch to get there opens it, so its era can already start joined).
  const fullRanks = GF.slots * GF['magpie-eyed'].length;
  let one = { ranks: 0, runs: 1 };
  let join = { ranks: 0, runs: 1 };
  const joinRows = range(2, 5, 1).map((era) => {
    // once the line is full there's nothing left to join for, so it goes back to one branch
    const branches = era >= L.joinFromEra && join.ranks < fullRanks ? L.joinAncestors : 1;
    one = { ranks: Math.min(fullRanks, one.ranks + GEN * GF.inherit), runs: one.runs + GEN };
    join = { ranks: Math.min(fullRanks, join.ranks + branches * GEN * GF.inherit), runs: join.runs + branches * GEN };
    return { era, oneRanks: one.ranks, oneRuns: one.runs, joinRanks: join.ranks, joinRuns: join.runs };
  });
  const joining = {
    rows: joinRows,
    full: fullRanks,
    slots: GF.slots,
    inherit: GF.inherit,
    ancestors: L.joinAncestors,
    fromEra: L.joinFromEra,
    gen: GEN,
  };

  // grand works: what committing costs. A committed kobold eats upkeep× a kobold's greens instead of its own food,
  // so each costs (upkeep − 1) of a kobold's greens more than before. Early: base rates. Late: every greens
  // research (mults and flats) and the eating research, no elders or kitchen. With the larder: kobolds eat larderEat×.
  const W = TUNING.works;
  const PWg = TUNING.perWorkerPerHour.greens;
  let greensMult = 1;
  let greensFlat = 0;
  let eatMult = 1;
  for (const p of RESEARCH) {
    if (p.repeats) continue;
    for (const e of p.effects) {
      if (e.kind === 'mult' && e.target === 'greens') greensMult *= e.mult;
      if (e.kind === 'flat' && e.target === 'greens') greensFlat += e.add;
      if (e.kind === 'eat') eatMult *= e.mult;
    }
  }
  const lateField = (PWg + greensFlat) * greensMult;
  const extra = (eatK: number) => (W.upkeep - 1) * eatK;
  const earlyEat = TUNING.greensPerKobold;
  const lateEat = TUNING.greensPerKobold * eatMult;
  const works = {
    upkeep: W.upkeep,
    earlyField: PWg,
    lateField: round(lateField, 1),
    earlyExtra: round(extra(earlyEat), 2),
    lateExtra: round(extra(lateEat), 2),
    larderExtra: round(extra(lateEat * W.larderEat), 2),
    rows: [10, 20, 30, 50, 70, 100, 150].map((n) => ({
      n,
      spareEarly: round(n * extra(earlyEat)),
      earlyWorkers: round((n * extra(earlyEat)) / PWg, 1),
      spareLate: round(n * extra(lateEat)),
      lateWorkers: round((n * extra(lateEat)) / lateField, 1),
      larderWorkers: round((n * extra(lateEat * W.larderEat)) / lateField, 1),
    })),
    list: WORKS.map((w) => {
      const nd = workNeeds(w.id);
      return {
        name: w.name,
        era: w.era,
        total: nd.total,
        warrens: nd.warrens,
        each: nd.each,
        spareMin: round(nd.each * extra(earlyEat)),
        workersMin: round((nd.each * extra(earlyEat)) / PWg, 1),
        does: w.does,
      };
    }),
  };

  // the Depths: every danger, eating and legacy points by depth, and the hatching that replaces arrivals
  const DP = TUNING.depths;
  const depths = {
    band: DP.foundingBand,
    placeRise: DP.placeRise,
    broodHours: DP.broodHours,
    greens: DP.greens,
    rows: [1, 2, 3, 4, 5, 6, 8, 10, 12].map((d) => ({
      depth: d,
      danger: round(DP.danger * DP.dangerRise ** (d - 1), 2),
      eat: round(DP.eatRise ** (d - 1), 2),
      points: round(1 + DP.pointsPerDepth * d, 2),
      greensWorker: round(PWg * DP.greens, 1),
      feeds: round((PWg * DP.greens) / (TUNING.greensPerKobold * DP.eatRise ** (d - 1)), 2),
    })),
    goal: [1, 2, 3, 4, 6, 8, 10, 12].map((d) => {
      const pts = DP.stairPoints * DP.stairRise ** (d - 1);
      return {
        depth: d,
        source: round(DP.bigPower * DP.placeRise ** (d - 1)),
        band: DP.foundingBand + DP.foundingPer * d,
        stair: round(pts),
        hours10: round(pts / (10 * TUNING.perWorkerPerHour.explore), 1),
        seamSize: round(1 + DP.seamsSize * d, 2),
        seamSpeed: round(1 + DP.seamsSpeed * d, 2),
        seams: round((1 + DP.seamsSize * d) * (1 + DP.seamsSpeed * d), 2),
        danger: round(DP.danger * DP.dangerRise ** (d - 1), 2),
      };
    }),
    relics: [0, 1, 2, 3, 4, 6, 8, 10].map((n) => ({ n, might: round(DP.relicMight ** n, 2) })),
    walk: DP.walkLoads,
    weights: TUNING.combat.weight,
    adamantiteDepth: DP.adamantiteDepth,
    hatch: [1, 3, 5, 10, 20].map((k) => ({
      keepers: k,
      perDay: round((24 / DP.broodHours) * k, 1),
      daysTo200: round((200 - DP.foundingBand) / ((24 / DP.broodHours) * k), 1),
    })),
    // lantern oil: what the work rooms burn, and the herders it takes to keep them lit
    oil: [20, 50, 100, 200, 400].map((w) => {
      const burn = w * DP.oilPerWorker;
      const herders = (x: number) => Math.ceil(x / DP.oilPerHerder - 1e-9);
      return {
        workers: w,
        burn: round(burn, 1),
        herders: herders(burn),
        clear: herders(burn / 1.5),
        sight: herders((burn * (1 - DP.darksightLight[2]!)) / 1.5),
        magma: herders(burn * DP.magmaOil),
        share: round((herders(burn) / w) * 100, 1),
      };
    }),
    light: {
      dark: DP.dark,
      cap: DP.oilCap,
      glow: DP.glowLights,
      sight: DP.darksightLight,
      pumpers: DP.pumpers,
      flooded: DP.flooded,
      magma: DP.magmaOil,
      mossLit: DP.mossLit,
      heatForge: DP.heatForge,
      cityBrood: DP.cityBrood,
      bandSize: DP.band,
    },
    // PR 4: deep places, noise, deep raids and guards, where worth comes from
    places: DEEP_TARGETS.map((t) => {
      const at = t.deep!.band * DP.band + 1 + t.deep!.slot;
      const k = DP.dangerRise ** (at - 1);
      const L = Object.fromEntries(Object.entries(t.loot).map(([x, n]) => [x, Math.round((n ?? 0) * k)])) as Record<string, number>;
      return {
        name: t.name,
        depth: at,
        big: t.deep!.big,
        power: round(t.power * k),
        loot: lootWords(L),
        worth: round(lootWorth(L)),
        hours: t.hours,
      };
    }),
    noise: [
      [30, 1_000, 0],
      [100, 100_000, 10],
      [200, 1_000_000, 20],
      [400, 10_000_000, 40],
      [800, 1e9, 80],
    ].map(([kobolds, hoard, dig]) => {
      const N = DP.noise;
      const n =
        N.base + (N.per100 * kobolds!) / 100 + N.perDecade * Math.max(0, Math.log10(hoard! / N.quietHoard)) + (N.per10Diggers * dig!) / 10;
      return {
        kobolds,
        hoard,
        dig,
        noise: round(n, 2),
        every: round(DP.raidEvery / n, 1),
        word: n < 0.75 ? 'hushed' : n < 1.25 ? 'murmuring' : n < 2 ? 'loud' : 'booming',
      };
    }),
    guards: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15].map((d) => {
      const strength = DP.raidBase * DP.danger * DP.dangerRise ** (d - 1);
      const iron = TUNING.combat.kit.iron * TUNING.combat.trained * TUNING.combat.watch;
      const adamantite = TUNING.combat.kit.adamantite * TUNING.combat.trained * TUNING.combat.watch;
      // a dragon growing with the layers (assumed: 250 paces on layer 1, 50 more a layer)
      const size = 250 + 50 * (d - 1);
      const dragon = (size + (size * size) / TUNING.combat.dragonSquare) * (1 + TUNING.combat.hoardFury * 5);
      return {
        depth: d,
        strength: round(strength),
        iron: Math.ceil(strength / iron),
        adamantite: Math.ceil(strength / adamantite),
        dragon: round(dragon),
        size,
        homeIron: Math.max(0, Math.ceil((strength - dragon) / iron)),
      };
    }),
    worth: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((d) => {
      const band = Math.floor((d - 1) / DP.band) % 4;
      const slot = (d - 1) % DP.band;
      const k = DP.dangerRise ** (d - 1);
      const pick = (big: boolean) => DEEP_TARGETS.find((t) => t.deep!.band === band && t.deep!.slot === slot && t.deep!.big === big)!;
      const scaled = (t: (typeof DEEP_TARGETS)[number]) =>
        Object.fromEntries(Object.entries(t.loot).map(([x, n]) => [x, Math.round((n ?? 0) * k)])) as Record<string, number>;
      return {
        depth: d,
        band: ['Fungal deep', 'Sunless sea', 'Buried city', 'Magma roots'][band],
        quick: round(lootWorth(scaled(pick(false)))),
        big: round(lootWorth(scaled(pick(true)))),
        other: lootWords(scaled(pick(true)), true),
        seams: round((1 + DP.seamsSize * d) * (1 + DP.seamsSpeed * d), 2),
      };
    }),
    deepRaid: {
      base: DP.raidBase,
      every: DP.raidEvery,
      warn: DP.warnHours,
      noise: DP.noise,
      watch: TUNING.combat.watch,
      lore: DP.loreChance,
      watchStair: DP.watchStair,
    },
    bands: [
      ['The fungal deep', 0],
      ['The sunless sea', 1],
      ['The buried city', 2],
      ['The magma roots', 3],
    ].map(([name, b]) => ({
      name,
      depths: `${(b as number) * DP.band + 1} to ${((b as number) + 1) * DP.band}, then every ${4 * DP.band} more`,
      rooms: ROOMS.filter((r) => r.band === b)
        .map((r) => {
          const kind = r.kind!;
          const base =
            TUNING.perWorkerPerHour[kind === 'fields' ? 'greens' : kind === 'pens' ? 'meat' : kind === 'grove' ? 'wood' : 'stone'];
          const rate = r.rate ?? base;
          return `${r.name} (for the ${roomDef(kind)?.name.toLowerCase()}): ${rate} a worker against ${base}${r.also ? `, and ${r.also.rate} ${r.also.res}` : ''}${r.noGreens ? ', eats no greens' : ''}`;
        })
        .join('; '),
    })),
  };

  // room slots and the rooms that open later: each one's bonus at full size, against the same kobolds in an old room
  const NR = TUNING.newRooms;
  const PW = TUNING.perWorkerPerHour;
  const full = (b: { per: number; cap: number }) => Math.round(b.cap / b.per);
  const pct = (x: number) => `${round(x * 100, 1)}%`;
  const newRooms = [
    {
      room: 'Kitchen (in the moss fields)',
      opens: `Proper kitchen (after Better cooking), once the moss fields fit ${NR.subroomSpots}`,
      each: `${pct(NR.kitchen.per)} greens saved`,
      full: `${pct(NR.kitchen.cap)} at ${full(NR.kitchen)} cooks, the most it takes`,
      vs: `beats putting the cooks in the moss fields once the warren has ${Math.round(PW.greens / (TUNING.greensPerKobold * NR.kitchen.per))}+ kobolds (base rates)`,
    },
    {
      room: 'Nursery (in the den)',
      opens: `a warren of ${NR.clutchAt} kobolds: they start laying eggs (no research)`,
      each: `arrivals +${pct(NR.nursery.per)}`,
      full: `+${pct(NR.nursery.cap)} at ${full(NR.nursery)} nurses, the most it takes`,
      vs: `${round(NR.nursery.cap / TUNING.boosts.eye.each, 1)} ranks of Chief's eye, for arrivals only`,
    },
    {
      room: 'Archive (in the lab)',
      opens: `Lab notebooks, once the lab fits ${NR.subroomSpots}`,
      each: `research +${pct(NR.archive.per)}`,
      full: `+${pct(NR.archive.cap)} at ${full(NR.archive)} scribes, the most it takes`,
      // scribes take lab spots: research goes as (spots − scribes) × (1 + per × scribes)
      vs: `a scribe beats the researcher it pushes out once the lab has ${Math.round(1 / NR.archive.per)}+ spots; a full archive in a ${NR.subroomSpots}-spot lab is +${round((((NR.subroomSpots - full(NR.archive)) * (1 + NR.archive.cap)) / NR.subroomSpots - 1) * 100)}% research`,
    },
    {
      room: 'Training pit (in the pens)',
      opens: `War drums, once the pens fit ${NR.subroomSpots}`,
      each: `each kobold trained fights ×${TUNING.combat.trained} (a day each)`,
      full: `plain ${TUNING.combat.kit.none} to ${TUNING.combat.kit.none * TUNING.combat.trained}, iron kit ${TUNING.combat.kit.iron} to ${TUNING.combat.kit.iron * TUNING.combat.trained}`,
      vs: `10 trainers train 10 a day; a 100-pace dragon alone is ${Math.round(dragonPowerAt(100))} might`,
    },
    {
      room: 'Trading post',
      opens: 'a win at the market town',
      each: `${NR.trade.perHour} of a good an hour for ${NR.trade.perHour * NR.trade.ratio} of another`,
      full: `${(NR.trade.perHour * 10 * 24).toLocaleString('en-US')} a day with 10 traders`,
      vs: `a quarrier cuts ${PW.stone} stone an hour, so a trader is worth ${round(NR.trade.perHour / PW.stone, 1)} quarriers when there's a surplus`,
    },
    {
      room: 'Dwarf forge (in the quarry)',
      opens: `a win at the dwarf hold, once the quarry fits ${NR.subroomSpots}`,
      each: `crafting +${pct(NR.forge.per)}, gear iron −${pct(NR.forge.iron)}`,
      full: `×${1 + NR.forge.cap} crafting, −${pct(NR.forge.ironCap)} iron at ${full(NR.forge)} smiths, the most it takes`,
      vs: 'ten smiths make the same crew of makers twice as fast, and take no spots in the workshop',
    },
    {
      room: 'Scrying pool (in the shaman circle)',
      opens: `a win at the wizard's tower, once the shaman circle fits ${NR.subroomSpots}`,
      each: `discoveries +${pct(NR.scrying.per)} as often`,
      full: `+${pct(NR.scrying.cap)} at ${full(NR.scrying)} seers, the most it takes`,
      vs: `as many finds as ${round((NR.scrying.cap * 100) / 10, 0)} more explorers per 10 already out (but no extra shinies)`,
    },
    {
      room: 'War camp',
      opens: 'a win at the walled city',
      each: `raids home ${pct(NR.warCamp.per)} sooner`,
      full: `${pct(NR.warCamp.cap)} sooner at ${full(NR.warCamp)} quartermasters, the most it takes`,
      vs: `the walled city's ${TARGETS.find((x) => x.id === 'walled-city')!.hours}-hour trip becomes ${round(TARGETS.find((x) => x.id === 'walled-city')!.hours * (1 - NR.warCamp.cap), 1)} hours`,
    },
  ];
  const SL = TUNING.slots;
  // rooms past the shallow ones (balance list, 9 Dec): each a step deeper, fit-out ×deepRefit and digging ×deepDig a step.
  // Wood (stone is the same) to fit out each room and to dig it from its start to room for 20 workers, by how many work rooms
  // the warren has, with no source of shallow rooms and with all three on the surface (Wide halls, the dwarf masons, the long tunnel).
  const to20 = workDug(TUNING.roomStart, 20 * TUNING.pacesPerWorker);
  const deepRooms = range(SL.start, 14, 1);
  const deepAt = (n: number, sources: number) => Math.max(0, n - SL.start - sources);
  const deep = {
    start: SL.start,
    refit: SL.refit.wood,
    deepRefit: SL.deepRefit,
    deepDig: SL.deepDig,
    to20: round(to20),
    sets: [
      { label: 'Fit-out, no extra shallow rooms', pts: deepRooms.map((n) => [n, round(SL.refit.wood * SL.deepRefit ** deepAt(n, 0))]) },
      {
        label: 'Fit-out, with Wide halls, the masons and the tunnel',
        pts: deepRooms.map((n) => [n, round(SL.refit.wood * SL.deepRefit ** deepAt(n, 3))]),
      },
      { label: 'Digging it to fit 20, no extra shallow rooms', pts: deepRooms.map((n) => [n, round(to20 * SL.deepDig ** deepAt(n, 0))]) },
      { label: 'Digging it to fit 20, with all three', pts: deepRooms.map((n) => [n, round(to20 * SL.deepDig ** deepAt(n, 3))]) },
    ],
  };
  // subrooms (T, 6 Dec; built 9 Dec): each takes its parent's working spots, so a full one is that many more spots to dig.
  // Digging is costed from a parent just big enough for subrooms to open (subroomSpots, shallow), to that + the subroom's crew
  // (keeping all its own workers). The den's subrooms take no beds.
  const ownSpots = TUNING.newRooms.subroomSpots;
  const subRows = ROOMS.filter((r) => r.parent).map((r) => {
    const b = CREW_CAPS[r.id];
    const crew = b ? full(b) : null;
    const den = r.parent === 'den';
    const paces = crew === null ? null : crew * TUNING.pacesPerWorker;
    const from = ownSpots * TUNING.pacesPerWorker;
    return {
      sub: r.name,
      parent: roomDef(r.parent!)!.name,
      crew: crew ?? 'no cap (space only)',
      paces: paces === null ? '' : den ? `${paces} of the den's (no beds lost)` : paces,
      wood: paces === null || den ? '' : round(workDug(from, from + paces)),
    };
  });
  // terrors (plans/exploration.md): rings of finds by area, each ring's finds dearer and richer. Hours are for the base
  // rate, before research or an elder.
  const PWx = TUNING.perWorkerPerHour.explore;
  const EXPLORERS = 10;
  const NT = 8;
  const mid = (k: (typeof DISCOVERY_KINDS)[number]) => (k.amount[0] + k.amount[1]) / 2;
  // odds of each kind in a terror, with every kind open
  const oddsAt = (n: number) => {
    const all = DISCOVERY_KINDS.reduce((a, k) => a + terrorWeight(k, n), 0);
    return DISCOVERY_KINDS.map((k) => ({ k, share: terrorWeight(k, n) / all }));
  };
  // kobold-hours to work out an average find (supply caches take none)
  const findWork = (n: number) =>
    oddsAt(n).reduce((a, { k, share }) => a + (k.cache ? 0 : share * Math.min(mid(k) / k.rate, TUNING.findCapHours)), 0);
  const cu = DISCOVERY_KINDS.find((k) => k.id === 'copper-seam')!;
  let foundAll = 0;
  let hoursAll = 0;
  const terrorRows = range(1, NT, 1).map((n) => {
    const perHour = (EXPLORERS * PWx) / terrorCost(n);
    foundAll += terrorSize(n);
    hoursAll += terrorSize(n) / perHour;
    return {
      n,
      name: terrorName(n),
      size: terrorSize(n),
      all: foundAll,
      cost: round(terrorCost(n), 1),
      copper: round(mid(cu) * terrorRichness(n)),
      hours: round(hoursAll),
      hours30: round(hoursAll / 3),
      hands: round(perHour * findWork(n)),
    };
  });
  // hours for 10 explorers to make each find, at other rises and with the old ×1.05 a find
  const findHours = (cost: (find: number) => number) => {
    let h = 0;
    const pts: number[][] = [];
    for (let f = 1; f <= foundAll; f++) {
      h += cost(f) / (EXPLORERS * PWx);
      if (f % 4 === 0) pts.push([f, round(h, 1)]);
    }
    return pts;
  };
  const byTerror = (rise: number) => (f: number) =>
    TUNING.discoveryPoints * rise ** Math.floor(Math.sqrt((f - 1) / TUNING.terrorFinds) + 1e-9);
  // guarded places: the kobolds raid them without the dragon, so what counts is how many it takes for a sure win
  // in each grade of gear, with no boosts or line.
  const guardRows = range(1, NT, 1).map((n) => {
    const p = guardPower(n);
    const iron = sureBand(p, CB.kit.iron * CB.trained);
    return {
      n,
      power: p,
      bare: sureBand(p, CB.kit.none),
      iron,
      mithril: sureBand(p, CB.kit.mithril * CB.trained),
      adamantite: sureBand(p, CB.kit.adamantite * CB.trained),
      hours: guardHours(n),
      artifact: artifactWorth(n),
      each: round(artifactWorth(n) / iron),
      ruin: ruinPoints(n),
      vein: round(mid(cu) * terrorRichness(n) * TUNING.guarded.veinRich),
    };
  });
  const guardSets = [
    { label: 'No gear or training', pts: guardRows.map((r) => [r.n, r.bare]) },
    { label: 'Trained, in iron', pts: guardRows.map((r) => [r.n, r.iron]) },
    { label: 'Trained, in mithril', pts: guardRows.map((r) => [r.n, r.mithril]) },
    { label: 'Trained, in adamantite', pts: guardRows.map((r) => [r.n, r.adamantite]) },
  ];
  const finds = {
    rows: terrorRows,
    sets: [
      { label: `×${TUNING.terrorRise} a terror (the game)`, pts: findHours(byTerror(TUNING.terrorRise)) },
      { label: '×1.3 a terror', pts: findHours(byTerror(1.3)) },
      { label: '×1.8 a terror', pts: findHours(byTerror(1.8)) },
      { label: 'Before terrors (×1.05 a find)', pts: findHours((f) => TUNING.discoveryPoints * 1.05 ** (f - 1)) },
    ],
    caches: [] as { size: number; amount: number }[],
    explorers: EXPLORERS,
    work: [round(findWork(1)), round(findWork(NT))],
    guards: guardRows,
    guardSets,
    guardedTuning: TUNING.guarded,
    raidBoost: round(raidResearch, 2),
    odds: DISCOVERY_KINDS.filter((k) => !k.cache).map((k) => ({
      label: k.name,
      pts: range(1, NT, 1).map((n) => [n, round(oddsAt(n).find((o) => o.k === k)!.share * 100, 1)]),
    })),
    kindOdds: TUNING.terrorOdds,
    cap: TUNING.findCapHours,
    paces: TUNING.cachePaces,
    rise: TUNING.terrorRise,
    growth: TUNING.terrorGrowth,
    max: TUNING.maxDiscoveries,
  };
  // supply caches: wood (or stone) for cachePaces of the lair at its size
  finds.caches = [200, 500, 1000, 1500, 2000].map((size) => {
    let n = 0;
    for (let i = 0; i < TUNING.cachePaces; i++)
      n += TUNING.digCostBase.wood * (1 + TUNING.digCostRise) ** ((size + i + 0.5) / TUNING.digCostStep);
    return { size, amount: round(n) };
  });
  const slots = {
    start: SL.start,
    refit: SL.refit,
    hours: SL.refitHours,
    deepRefit: SL.deepRefit,
    deepDig: SL.deepDig,
    newRooms,
    subRows,
    ownSpots,
    clutchAt: TUNING.newRooms.clutchAt,
    ownWood: round(workDug(TUNING.roomStart, ownSpots * TUNING.pacesPerWorker)),
  };

  // sites: what a worker makes in each starting room, before research, and the rules beside it
  const ST = TUNING.sites;
  const rateOf = (id: string, base: number, m = 1) => round((roomDef(id)?.rate ?? base) * m, 2);
  const siteRows = SITES.map((x) => {
    const [f, p, g, q, e] = x.rooms;
    const pd = roomDef(p!)!;
    const r = x.res ?? {};
    const ed = roomDef(e!)!;
    return {
      site: x.name + (x.needs ? ` (needs ${x.needs === 'fire-hardened' ? 'Fire-hardened' : 'Silver-tongued'} 2)` : ''),
      era: x.era || 'any',
      greens: rateOf(f!, PW.greens, r.greens),
      meat: rateOf(p!, PW.meat, r.meat),
      grubs: pd.noGreens ? 0 : TUNING.pensGreensPerHerder,
      wood: round(rateOf(g!, PW.wood, r.wood) + (roomDef(f!)?.also?.res === 'wood' ? roomDef(f!)!.also!.rate : 0), 1),
      stone: rateOf(q!, PW.stone, r.stone),
      iron: roomDef(q!)?.also?.res === 'iron' ? roomDef(q!)!.also!.rate : 0,
      explore: ed.makes === 'explore' ? rateOf(e!, PW.explore) : 'none (eyrie)',
      // kobolds one field worker feeds, after the grubs: (greens − grubs per herder × herders needed for one dragon's meat) is left out, so this is the plain ratio
      feeds: round(rateOf(f!, PW.greens, r.greens) / TUNING.greensPerKobold, 1),
      goal: x.goal || 'none',
      adaptation: x.adaptation ? ADAPTATIONS.find((a) => a.id === x.adaptation)!.name : '',
    };
  });
  const AD = TUNING.adaptations;
  const adaptRows = [
    {
      name: 'Fire-hardened',
      what: 'seams mined faster / seam danger cut',
      ranks: AD['fire-hardened'].map((x, i) => `${pct(x)} / ${pct(AD.fireDanger[i]!)}`),
    },
    {
      name: 'Webbed feet',
      what: 'greens saved / colonies send more',
      ranks: AD['webbed-feet'].map((x, i) => `${pct(x)} / ${pct(AD.webbedColonies[i]!)}`),
    },
    { name: 'Rune-marked', what: 'research faster', ranks: AD['rune-marked'].map(pct) },
    { name: 'Lava-blooded', what: 'digging and crafting ×', ranks: AD['lava-blooded'].map((x) => `×${x}`) },
    { name: 'Storm-born', what: 'raids home sooner', ranks: AD['storm-born'].map(pct) },
  ];
  const trueRows = TRUE_FORMS.map((f) => ({
    name: f.name,
    site: SITES.find((x) => x.id === f.site)!.name,
    from: f.from === 'jewelled' ? 'any jewelled form' : `${f.from[0]!.toUpperCase()}${f.from.slice(1)} dragon`,
    run: f.text,
    gives: `+1 ${giftName(f.gift)}, +1 ${ADAPTATIONS.find((a) => a.id === f.adaptation)!.name}`,
  }));
  const sites = {
    rows: siteRows,
    adapt: adaptRows,
    trueForms: trueRows,
    slots: AD.slots,
    inherit: AD.inherit,
    fromEra: TUNING.trueFormsFromEra,
    ancient: TUNING.ancientSize,
    ventDig: ST.ventDig,
    ventSeam: ST.ventSeamDanger,
    bogDanger: ST.bogExploreDanger,
    bogSites: ST.bogColonySites,
    ruinIron: ST.ruinIron,
    ruinMishaps: ST.ruinMishaps,
    spookHours: ST.spookHours,
    volcanoSeams: ST.volcanoSeams,
    volcanoDanger: ST.volcanoSeamDanger,
    quakeHours: ST.quakeHours,
    quakeKills: ST.quakeKills,
    skyBeds: ST.skyBeds,
    skyArrivals: ST.skyArrivals,
    skyTrips: ST.skyTrips,
  };

  // kobold noises: how far ripples go, from the formula in rippleAtLeast
  const ch = CHATTER;
  const chatter = {
    chance: ch.echoChance,
    picks: ch.picks,
    cooldown: ch.cooldownMs / 1000,
    startMin: ch.startMinMs / 1000,
    startMax: ch.startMaxMs / 1000,
    radiusBase: ch.radiusBase,
    radiusPer: ch.radiusPerEcho,
    radiusMax: ch.radiusMax,
    mean: round(1 / (1 - ch.picks * ch.echoChance), 1),
    sets: [ch.echoChance - 0.05, ch.echoChance, ch.echoChance + 0.05].map((p) => ({
      label: `${Math.round(p * 100)}% echo chance${p === ch.echoChance ? ' (now)' : ''}`,
      pts: rippleAtLeast(p, ch.picks, 100).map(([n, v]) => [n, round(v! * 100, 4)]),
    })),
    radius: range(0, 30, 1).map((e) => [e + 1, rippleRadius(e)]),
  };

  // crowding (balance list 7): the wait between arrivals is × 1 + (kobolds ÷ crowdScale) ^ crowdPower.
  // The 1.8 line is the power before 7 Dec, kept for comparison.
  const crowdAt = (pop: number, p: number) => 1 + (pop / TUNING.crowdScale) ** p;
  const OLD_CROWD = 1.8;
  const crowding = {
    power: TUNING.crowdPower,
    old: OLD_CROWD,
    scale: TUNING.crowdScale,
    sets: [
      {
        label: `Crowding now (power ${TUNING.crowdPower})`,
        pts: range(0, 800, 10).map((n) => [n, round(crowdAt(n, TUNING.crowdPower), 2)]),
      },
      { label: `Before 7 Dec (power ${OLD_CROWD})`, pts: range(0, 800, 10).map((n) => [n, round(crowdAt(n, OLD_CROWD), 2)]) },
    ],
    faster: [45, 100, 200, 400, 800].map((n) => [n, round(crowdAt(n, OLD_CROWD) / crowdAt(n, TUNING.crowdPower), 2)]),
  };

  // the dragon's meat (balance list 8): growing, it eats meatPerPace × size ^ meatExponent × its growth boosts
  // (not the past-Adult seasoning); held back by the hoard or the lair, the plain amount. Run 5: every growth
  // research, the scale at its run-5 tier (grow and meat), and every dragon-meat research.
  const growResearch = researchMult('grow');
  const meatResearch = researchMult('dragonMeat');
  const meatAt = (size: number) => TUNING.meatPerPace * size ** TUNING.meatExponent;
  const run5Grow = growResearch * L.scale.grow[tierIn(5)]!;
  const run5Meat = meatResearch * L.scale.meat[tierIn(5)]!;
  const meat = {
    growResearch: round(growResearch, 2),
    run5Grow: round(run5Grow, 2),
    run5Meat: round(run5Meat, 2),
    growPerHour: TUNING.growPerHour,
    sets: [
      {
        label: 'Run 1, growing (every growth research)',
        pts: range(10, 1000, 10).map((s) => [s, round(meatAt(s) * meatResearch * growResearch, 1)]),
      },
      { label: 'Run 1, not growing', pts: range(10, 1000, 10).map((s) => [s, round(meatAt(s) * meatResearch, 1)]) },
      {
        label: 'Run 5, growing (research and the scale)',
        pts: range(10, 1000, 10).map((s) => [s, round(meatAt(s) * run5Meat * run5Grow, 1)]),
      },
      { label: 'Run 5, not growing', pts: range(10, 1000, 10).map((s) => [s, round(meatAt(s) * run5Meat, 1)]) },
    ],
    // meat a pace grown, before Adult: the same whatever the boosts
    perPace: round(meatAt(100) / TUNING.growPerHour, 1),
  };

  // colonies (balance list 9): each site at full size, the whole colony on one resource, and on its best two (primary/secondary)
  const CO = TUNING.colony;
  const P1 = CO.primaryShare;
  const colonyRows = SITE_KINDS.map((k) => {
    const pop = Math.round(CO.room * k.room);
    const all = Object.fromEntries(FOCUSES.map((f) => [f.id, focusOutput(k, f.id, pop)]));
    const [a, b] = bestFocuses(k);
    const one = (f: string) => {
      const o = all[f] as Record<string, number>;
      return Object.entries(o)
        .map(
          ([r, n]) =>
            `${round(n, r === 'kobolds' || r === 'research' || r === 'iron' ? 1 : 0).toLocaleString('en-US')}${r === 'iron' ? ' iron' : ''}`,
        )
        .join(' + ');
    };
    const best = [
      [a, P1],
      [b, 1 - P1],
    ] as const;
    return {
      site: k.name,
      pop,
      fill: round(Math.max(0, pop - CO.cost.kobolds) / (CO.growPerHour * k.grow), 0),
      ...Object.fromEntries(FOCUSES.map((f) => [f.id, `${one(f.id)} (×${k.focus[f.id]})`])),
      best: best
        .map(
          ([f, sh]) =>
            `${Math.round(sh * 100)}% ${FOCUSES.find((x) => x.id === f)!.name.toLowerCase()}: ${Object.entries(focusOutput(k, f!, pop * sh))
              .map(([r, n]) => `${round(n, r === 'kobolds' || r === 'research' || r === 'iron' ? 1 : 0).toLocaleString('en-US')} ${r}`)
              .join(' + ')}`,
        )
        .join('; '),
    };
  });
  const colonies = {
    rows: colonyRows,
    perKobold: CO.perKobold,
    primary: P1,
    base: CO.room,
    cost: CO.cost.kobolds,
    grow: CO.growPerHour,
    // bars: what each site sends at full size with the whole colony on each resource, in multiples of that resource's base rate
    sets: FOCUSES.map((f) => ({
      label: f.name,
      pts: SITE_KINDS.map((k, i) => [i, round(Math.round(CO.room * k.room) * k.focus[f.id], 1)]),
    })),
    sites: SITE_KINDS.map((k) => k.name),
  };

  // hidden raid places (balance list 5): each turns up at findShare of its strength; the dragon alone, no boosts
  const sizeForMight = (m: number) => {
    let s = TUNING.raidSize;
    while (dragonMight(s) < m && s < 5000) s += 1;
    return s;
  };
  const places = TARGETS.map((t, i) => ({
    place: t.name,
    power: t.power,
    find: round(t.power * TUNING.raids.findShare),
    start: i < 3,
    findSize: i < 3 ? 'from the start' : String(sizeForMight(t.power * TUNING.raids.findShare)),
    beatSize: String(sizeForMight(t.power)),
    gate: L.runGates.includes(t.id) ? `run ${L.runGates.indexOf(t.id) + 1}` : '',
  }));

  // the workshop (plans/crafting.md): hours for a crew to make 100 sets, and what a set takes
  const CR = TUNING.craft;
  const crew = range(3, 40, 1);
  // an elder with no tricks, and a full dwarf forge
  const led = (1 + TUNING.elderBase) * (1 + NR.forge.cap);
  const hours100 = (hours: number, k: number) => crew.map((n) => [n, round((100 * hours) / (n * k), 1)]);
  const workshop = {
    led: round(led, 2),
    sets: [
      { label: 'Iron gear', pts: hours100(CR.hours.iron, 1) },
      { label: 'Mithril gear', pts: hours100(CR.hours.mithril, 1) },
      { label: 'Adamantite gear', pts: hours100(CR.hours.adamantite, 1) },
      { label: 'Adamantite gear, elder and full forge', pts: hours100(CR.hours.adamantite, led) },
    ],
    rows: (['kits', 'iron', 'mithril', 'adamantite'] as const).map((p) => ({
      name: {
        kits: 'Expedition kit',
        iron: 'Iron gear',
        mithril: 'Mithril gear (swaps an iron set)',
        adamantite: 'Adamantite gear (swaps a lesser set)',
      }[p],
      hours: CR.hours[p],
      mend: p === 'kits' ? '-' : CR.mend * CR.hours[p],
      iron: CR.cost[p].iron,
      wood: CR.cost[p].wood,
      ironHour: round(CR.cost[p].iron / CR.hours[p], 1),
      fight: p === 'kits' ? '-' : `×${TUNING.combat.kit[p]}`,
    })),
    reserve: CR.reserveStart,
    // 100 sets sent, all in gear: what a fight leaves, and the makers who'd keep up with one fight every 8 hours
    mending: (
      [
        ['Lost, 0.8', 0.8, false],
        ['Even win, 1.0', 1, true],
        ['Clean win, 1.5', 1.5, true],
        ['Crushing win, 2.0', 2, true],
      ] as const
    ).map(([name, m, won]) => {
      const lost = 100 * marginLoss(lossK, m, won) * TUNING.gearLoss;
      const damaged = (100 - lost) * damageShare(m, won);
      const makers = (k: Grade, withLost: boolean) =>
        round((damaged * CR.mend * CR.hours[k] + (withLost ? lost * (CR.hours[k] + (k === 'iron' ? 0 : CR.hours.iron)) : 0)) / 8, 1);
      return [
        name,
        round(lost),
        round(damaged),
        round(100 - lost - damaged),
        ...(['iron', 'mithril', 'adamantite'] as const).flatMap((k) => [makers(k, false), makers(k, true)]),
      ];
    }),
    autoKits: CR.autoKits,
    autoGear: CR.autoGear,
  };

  // hoard pieces (plans/crafting.md 2d): what idle makers add, against other work and the hoard a dragon wants
  const AR = CR.art;
  const artGain = (k: (typeof ART_KINDS)[number]) => AR.worth[k] - (k === 'metal' ? AR.metalWorth : 0);
  const sum = (f: (k: (typeof ART_KINDS)[number]) => number) => ART_KINDS.reduce((a, k) => a + f(k), 0);
  // all four kinds in turn, and the three that take no hoard metal
  const artHour = sum(artGain) / sum((k) => AR.hours[k]);
  const plainHour = (sum(artGain) - artGain('metal')) / (sum((k) => AR.hours[k]) - AR.hours.metal);
  const copperSeam = DISCOVERY_KINDS.find((k) => k.gives === 'copper')!.rate;
  const aDay = (perHour: number) => range(0, 40, 2).map((n) => [n, Math.round(n * 24 * perHour)]);
  const art = {
    sets: [
      { label: 'Idle makers', pts: aDay(artHour) },
      { label: 'Idle makers, elder and full forge', pts: aDay(artHour * led) },
      { label: 'Explorers (copper only)', pts: aDay(TUNING.perWorkerPerHour.shinies) },
      { label: 'Copper miners', pts: aDay(copperSeam) },
    ],
    rows: ART_KINDS.map((k) => [
      { portrait: 'Kobold portrait', idol: 'Stone idol', chalice: 'Iron chalice', metal: 'Metal piece' }[k],
      AR.hours[k],
      k === 'metal'
        ? `${AR.metalWorth.toLocaleString('en-US')} worth of one hoard metal`
        : Object.entries(AR.cost[k])
            .map(([r, n]) => `${n} ${r}`)
            .join(', '),
      AR.worth[k],
      artGain(k),
      artGain(k) / AR.hours[k],
    ]),
    // ten idle makers, no elder or forge: a day against the hoard wanted, and what ten days of it adds to the run's cesrium
    need: [100, 200, 400, 600, 1000].map((size) => {
      const need = hoardNeed(size);
      const day = 10 * 24 * artHour;
      return [
        size,
        need,
        day,
        `${round((day / need) * 100, 2)}%`,
        round(hoardCesrium(need), 1).toFixed(1),
        `+${round(hoardCesrium(need + 10 * day) - hoardCesrium(need), 2).toFixed(2)}`,
      ];
    }),
    hour: round(artHour),
    plainHour: round(plainHour),
    ledHour: round(artHour * led),
    led: round(led, 2),
    metalShare: AR.metalShare,
  };

  // the special metals: the dragon's heat by size, and what each metal takes
  const AL = TUNING.alloys;
  const kiln = RESEARCH.flatMap((p) => p.effects).reduce((k, e) => (e.kind === 'kiln' ? k * e.mult : k), 1);
  const heatPts = range(20, 1200, 10);
  const alloys = {
    kiln: round(kiln, 2),
    heat: [
      { label: "The dragon's heat", pts: heatPts.map((n) => [n, Math.round(heatAt(n))]) },
      { label: 'With firebrick lining', pts: heatPts.map((n) => [n, Math.round(heatAt(n, kiln))]) },
      ...ALLOYS.map((m) => ({
        label: `${m === 'mithril' ? 'Mithril' : 'Adamantite'} needs`,
        pts: heatPts.map((n) => [n, AL.metals[m].heat]),
      })),
    ],
    needs: [...ALLOYS].reverse().map((m) => {
      const lacks = 100;
      const size = sizeFor(m);
      return [
        m === 'mithril' ? 'Mithril' : 'Adamantite',
        AL.metals[m].heat,
        size,
        sizeFor(m, kiln),
        TARGETS.find((t) => t.id === AL.metals[m].from)!.name,
        lacks / (AL.winPinches * AL.setsPerPinch),
        fireHolds(size, m),
        Math.ceil(lacks / fireHolds(size, m)) * AL.fireHours,
        lacks * CR.hours[m],
      ];
    }),
    fires: [170, 200, 350, 500, 600, 1000, 2000].map((n) => [
      n,
      Math.round(heatAt(n)),
      ...[...ALLOYS].reverse().map((m) => (heatAt(n) >= AL.metals[m].heat ? fireHolds(n, m) : '-')),
    ]),
    stages: AL.stages
      .map((s) => `×${s.heat} from ${s.from}`)
      .slice(1)
      .join(', '),
    degrees: AL.degrees,
    pinch: AL.setsPerPinch,
    winPinches: AL.winPinches,
    pocket: AL.pocket,
    stack: round(AL.stackShare, 2),
    fireHours: AL.fireHours,
  };

  // the Kogoat's piles: what has to come in before it can bury itself in each, and two ways to get it
  const PER = TUNING.refinePieces;
  const made: Record<string, number> = { silver: PER.copper, gold: PER.silver, platinum: PER.gold };
  const pileRows = ([...METALS, 'gems'] as const).map((k) => {
    const need = k === 'gems' ? K.buryGems : K.buryPieces;
    const come = need / K.takeShare;
    // whole loot carried home, growing with each win at that place in one run
    const wins = (loot: number) => {
      let got = 0;
      let n = 0;
      while (got < come && n < 1000) got += loot * Math.min(TUNING.raids.lootCap, TUNING.raids.lootGrowth ** n++);
      return n;
    };
    const places = TARGETS.filter((t) => (t.loot[k] ?? 0) > 0)
      .slice(-2)
      .map((t) => ({ name: t.name, loot: t.loot[k]!, wins: wins(t.loot[k]!) }));
    return {
      kind: k,
      need,
      come,
      worth: come * METAL_VALUE[k]!,
      shamanHours: made[k] ? round(come / (made[k] / TUNING.refineRatio)) : 0,
      places,
    };
  });
  // cesrium: what a run's biggest hoard brings, and what the shop of ages asks
  const shop = {
    cesrium: [1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12].map((w) => [w, round(hoardCesrium(w), 1)]),
    boosts: BOOSTS.map((b) => {
      const t = TUNING.boosts[b.id];
      const rise = 'rise' in t ? t.rise : L.rankRise;
      return [b.name, t.cost, Math.ceil(t.cost * rise), Math.ceil(t.cost * rise ** 2), t.max || 'no limit'];
    }),
    items: SHOP.map((x) => [x.name, x.shelf, shopPrice(x) / TUNING.shop.perTier, shopPrice(x)]),
    C: L.cesrium,
    perTier: TUNING.shop.perTier,
    // kobold traits: level n is open after n layers first finished; price and effect by level, all in one trait
    traits: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15].map((n) => {
      const TR = TUNING.traits;
      let total = 0;
      for (let i = 0; i < n; i++) total += Math.round(TR.price * TR.rise ** i);
      const x = (v: number) => '×' + v.toFixed(2);
      return [
        n,
        Math.round(TR.price * TR.rise ** (n - 1)),
        total,
        x(Math.max(1 - TR.cap, TR.scalesDeaths ** n)),
        `+${Math.round(TR.eyesExplore * n * 100)}%, light ${x(Math.max(1 - TR.cap, TR.eyesLight ** n))}`,
        `${x(TR.clawsMight ** n)}, dig +${Math.round(TR.clawsDig * n * 100)}%`,
        `+${Math.round(TR.backsCarry * n * 100)}%`,
        x(TUNING.depths.relicMight ** n * TR.clawsMight ** n),
        x(1.1 ** n),
      ];
    }),
  };
  const kogoat = {
    share: K.takeShare,
    rows: pileRows,
    // how full each pile gets, by wins in one run at the first place that brings a fair amount of it
    sets: (
      [
        ['copper', 'village'],
        ['silver', 'market-town'],
        ['gold', 'walled-city'],
        ['platinum', 'ancient-keep'],
        ['gems', 'wizard-tower'],
      ] as const
    ).map(([k, id]) => {
      const t = TARGETS.find((x) => x.id === id)!;
      const need = pileRows.find((r) => r.kind === k)!.need;
      let got = 0;
      return {
        label: `${k[0]!.toUpperCase()}${k.slice(1)}, from the ${placeName(t)}`,
        pts: range(0, 20, 1).map((w) => {
          if (w) got += t.loot[k]! * Math.min(TUNING.raids.lootCap, TUNING.raids.lootGrowth ** (w - 1)) * K.takeShare;
          return [w, round(Math.min(100, (got / need) * 100), 1)];
        }),
      };
    }),
  };

  return {
    alloys,
    workshop,
    art,
    kogoat,
    shop,
    made: new Date().toISOString().slice(0, 10),
    crowding,
    meat,
    colonies,
    places,
    deep,
    findShare: TUNING.raids.findShare,
    chatter,
    shineResearch: round(shineResearch, 3),
    raidResearch: round(raidResearch, 3),
    appeal: round(appeal, 1),
    medianPoints: median,
    gateSize: L.runGateSize,
    sizeMilestones: L.sizeMilestones,
    warRank: TUNING.boosts.war.each,
    warCost: TUNING.boosts.war.cost,
    rankRise: L.rankRise,
    pileAppeal: round(pileAppeal, 1),
    lostPerHour: round(lostPerHour, 2),
    bell,
    hoard,
    gates,
    might,
    fight,
    carry300,
    crusade,
    warren,
    research,
    lair,
    den,
    snails,
    elders,
    food,
    workDig,
    finds,
    start,
    carry,
    adult,
    garnish,
    forms,
    gifts,
    eras,
    joining,
    works,
    depths,
    dragons: dragonsData(),
    slots,
    sites,
    tiers,
    taught,
    treePoints,
    key1,
    openTiers: TUNING.openTiers,
    tierCostRise: TUNING.tierCostRise,
    tierResourceRise: TUNING.tierResourceRise,
  };
}

/** The Age of Dragons: the rivals, feasts, lairs and the pageant, season by season. */
function dragonsData() {
  const G = TUNING.dragons;
  const C = TUNING.combat;
  const R = TUNING.raids;
  const seasons = range(1, 10, 1);
  const raid = researchMult('raidPower');
  const trip = (size: number) => Math.max(R.minTrip, Math.min(1, (R.fromSize / size) ** R.speedPower));
  // kobolds, trained, in one kit, for an even fight beside a dragon at the season's wingspan
  const needed = (power: number, size: number, kit: number) =>
    Math.max(0, Math.ceil((power / raid - dragonMight(size)) / (kit * C.trained)));
  const P = G.pageant;
  // maker-hours to win the pageant on layers alone, once finery and weird things have given this much
  const sewing = (score: number, other: number) => {
    let h = 0;
    for (let i = 0; i < Math.ceil(Math.max(0, score - other) / P.layer); i++) h += P.layerHours * P.layerRise ** i;
    return h;
  };
  const finery = P.finery * 7;
  const weirdAll = WEIRD.reduce((n, w) => n + w.dazzle, 0);
  const daily = ((24 / P.weirdHours) * weirdAll) / WEIRD.length;
  return {
    raid: round(raid, 2),
    mootPride: G.mootPride,
    finery,
    weirdAll,
    seasons: seasons.map((s) => [
      s,
      ...CONTESTS.map((c) => rivalScore(s, c)),
      feastMeat(s),
      chalicesWanted(s),
      `×${1 + G.pointsPerSeason * s}`,
      `×${round(G.crownHoard ** (s - 1), 2)}, ×${round(G.crownGrow ** (s - 1), 2)}`,
    ]),
    lairs: [1, 2, 3, 4, 6, 8, 10].map((s) => {
      const size = rivalScore(s, 'wingspan');
      const list = lairsOf(s);
      const low = list[0]!;
      const top = list[list.length - 1]!;
      return [
        s,
        `${low.power.toLocaleString('en-US')} to ${top.power.toLocaleString('en-US')}`,
        `${round(low.power * G.lairs.lootPerPower).toLocaleString('en-US')} to ${round(top.power * G.lairs.lootPerPower).toLocaleString('en-US')}`,
        round(low.hours * trip(size) + TUNING.raidRestHours, 1).toFixed(1),
        `${needed(low.power, size, C.kit.iron)} to ${needed(top.power, size, C.kit.iron)}`,
        `${needed(low.power, size, C.kit.mithril)} to ${needed(top.power, size, C.kit.mithril)}`,
      ];
    }),
    power: [
      ...(['warren', 'wingspan'] as const).map((c) => ({
        label: c === 'warren' ? 'Weakest rival lair' : 'Strongest rival lair',
        pts: seasons.map((s) => [s, round(G.lairs.power[c] * G.lairs.rise ** (s - 1))]),
      })),
      {
        label: "A dragon as big as the season's wingspan, with raid research",
        pts: seasons.map((s) => [s, round(dragonMight(rivalScore(s, 'wingspan')) * raid)]),
      },
    ],
    sewing: [1, 3, 7].map((days) => ({
      label: `All the finery, and ${days} day${days === 1 ? '' : 's'} of weird things`,
      pts: seasons.map((s) => [s, round(sewing(rivalScore(s, 'pageant'), finery + Math.min(weirdAll, daily * days)))]),
    })),
    kinds: KINDS.map((k) => {
      const at = seasons.find((s) => CONTESTS.some((c) => rivalIn(s, c).kind === k.id))!;
      return [k.name, at, CONTESTS.find((c) => rivalIn(at, c).kind === k.id)!, statLine(k)];
    }),
  };
}

it.runIf(env.CHARTS ?? (env.npm_lifecycle_event === 'charts' ? '1' : undefined))('balance charts', async () => {
  // no Node types in this project, so fs comes in untyped
  const mod = 'node:fs';
  const { readFileSync, writeFileSync } = (await import(/* @vite-ignore */ mod)) as {
    readFileSync: (p: URL, enc: string) => string;
    writeFileSync: (p: URL, s: string) => void;
  };
  const dir = new URL('../balance/', import.meta.url);
  const page = readFileSync(new URL('template.html', dir), 'utf8').replace('__DATA__', JSON.stringify(balanceData()));
  writeFileSync(new URL('charts.html', dir), page);
});
