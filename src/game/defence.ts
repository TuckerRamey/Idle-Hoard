// Defence at home (plans/combat.md, step 2). When something marches on the
// warren (deep raids in the Depths, the dragonslayer crusade), the warren's
// strength at home is the dragon if it's home and rested, with hoard fury,
// plus Watch guards and idle kobolds, all with their kit, training and the
// line's hardiness, through the same raid boosts. The fight uses the same
// margin scale as raids: luck of ±combat.luck, and close fights cost more.

import { GEMS, TARGETS, type ResourceId } from './data';
import { hoardValue } from './economy';
import { pickCause, recordDeath } from './fears';
import {
  allKit,
  bandMight,
  damageGear,
  damageShare,
  dragonPower,
  fightResult,
  lootShare,
  marginLoss,
  raidBoost,
  watchGuards,
  winChance,
  type FightResult,
} from './raids';
import { mult } from './research';
import type { GameState } from './state';
import { HOUR, TUNING } from './tuning';
import { giftBonus } from './forms';

const C = TUNING.combat;

/** The dragon fights harder for its hoard: 1 + hoardFury per tenfold of worth. */
export function hoardFury(state: GameState): number {
  return 1 + C.hoardFury * Math.log10(1 + hoardValue(state));
}

/** The dragon defends only when it's hatched, home and rested. */
export function dragonHome(state: GameState, t: number): boolean {
  const d = state.dragon;
  return d.hatched && !d.raid && t >= d.restUntil;
}

export interface HomeDefence {
  dragon: number;
  watch: number;
  idle: number;
  /** All of it, through the raid boosts. */
  total: number;
  guards: number;
  idleKobolds: number;
  /** Kit worn by guards, then by idle kobolds (runed first, counted in the kit). */
  guardKit: number;
  idleKit: number;
  guardRuned: number;
  idleRuned: number;
  guardTrained: number;
  idleTrained: number;
}

/** The warren's strength at home. Kit and training go to the Watch first, then the idle. */
export function homeDefence(state: GameState, t: number, guards = watchGuards(state)): HomeDefence {
  const idleKobolds = Math.max(0, Math.floor(state.idle));
  const kit = allKit(state);
  const runed = Math.max(0, Math.floor(state.runed));
  const trained = Math.max(0, Math.floor(state.trained));
  const guardKit = Math.min(guards, kit);
  const guardRuned = Math.min(guardKit, runed);
  const guardTrained = Math.min(guards, trained);
  const idleKit = Math.min(idleKobolds, kit - guardKit);
  const idleRuned = Math.min(idleKit, runed - guardRuned);
  const idleTrained = Math.min(idleKobolds, trained - guardTrained);
  const boost = raidBoost(state);
  const dragon = dragonHome(state, t) ? dragonPower(state) * hoardFury(state) * boost : 0;
  // Watch drills (Depths research) make the guards fight harder
  const watch = bandMight(state, guards, guardKit, guardTrained, guardRuned) * C.watch * mult(state, 'watch') * boost;
  const idle = bandMight(state, idleKobolds, idleKit, idleTrained, idleRuned) * C.idle * boost;
  return {
    dragon,
    watch,
    idle,
    total: dragon + watch + idle,
    guards,
    idleKobolds,
    guardKit,
    idleKit,
    guardRuned,
    idleRuned,
    guardTrained,
    idleTrained,
  };
}

/** Share of stores (and of homeHoard of the hoard) taken when beaten at home: all at homeLossFull or worse. */
export function homeLossSeverity(margin: number): number {
  if (margin >= 1) return 0;
  return Math.min(1, (1 - margin) / (1 - C.homeLossFull));
}

export interface DefenceOutcome {
  won: boolean;
  margin: number;
  result: FightResult;
  /** Share of the attackers' trophies taken, on a win. */
  trophies: number;
  /** Defenders lost: guards (for the caller to take from the Watch) and idle (already taken). */
  guardsLost: number;
  idleLost: number;
  /** What the attackers carried off, by resource, and gems by count. */
  taken: Partial<Record<ResourceId, number>>;
  gemsTaken: number;
  hurt: boolean;
  /** Sets of gear left needing mending. */
  damaged: number;
  lines: string[];
}

/**
 * Fight off an attack of `attack` strength at home. Applies everything but
 * Watch casualties (the caller owns the Watch) and trophies (each attacker
 * leaves different ones).
 */
export function defendHome(
  state: GameState,
  attack: number,
  foe: string,
  causes: string[],
  t: number,
  rand: () => number,
  guards = watchGuards(state),
): DefenceOutcome {
  const def = homeDefence(state, t, guards);
  const ratio = def.total / Math.max(1e-9, attack);
  const q = rand();
  const won = q < winChance(ratio);
  const margin = ratio * (1 + C.luck - q * 2 * C.luck);
  const lossK = TUNING.raidLossBase * mult(state, 'raidLoss') * (1 - giftBonus(state, 'tough-hides'));
  const share = marginLoss(lossK, margin, won);
  const out: DefenceOutcome = {
    won,
    margin,
    result: fightResult(margin),
    trophies: won ? lootShare(margin) : 0,
    guardsLost: 0,
    idleLost: 0,
    taken: {},
    gemsTaken: 0,
    hurt: false,
    damaged: 0,
    lines: [],
  };
  // defenders fall at the raid rate; kit halves it
  let lostRuned = 0;
  const fall = (n: number, kitted: number, runed: number) => {
    let lost = 0;
    let lostKit = 0;
    for (let i = 0; i < n; i++) {
      const k = i < kitted;
      if (rand() < share * (k ? TUNING.gearLoss : 1)) {
        lost++;
        if (k) lostKit++;
        if (i < runed) lostRuned++;
        const line = recordDeath(state, pickCause(causes, rand), foe, t);
        if (line) out.lines.push(line);
      }
    }
    return { lost, lostKit };
  };
  const g = fall(def.guards, def.guardKit, def.guardRuned);
  const i = fall(def.idleKobolds, def.idleKit, def.idleRuned);
  out.guardsLost = g.lost;
  out.idleLost = i.lost;
  state.idle = Math.max(0, state.idle - i.lost);
  const lostIron = g.lostKit + i.lostKit - lostRuned;
  const woreRuned = def.guardRuned + def.idleRuned;
  const woreIron = def.guardKit + def.idleKit - woreRuned;
  // some of the gear that came through needs mending
  const back = damageGear(state, { runed: woreRuned - lostRuned, iron: woreIron - lostIron }, damageShare(margin, won), rand);
  out.damaged = back.damaged;
  state.runed = Math.max(0, state.runed - woreRuned + back.runed);
  state.gear = Math.max(0, state.gear - woreIron + back.iron);
  // the trained fall in the same share as those beside them
  const fell = (trained: number, lost: number, n: number) => (n ? (trained * lost) / n : 0);
  state.trained = Math.max(0, state.trained - fell(def.guardTrained, g.lost, def.guards) - fell(def.idleTrained, i.lost, def.idleKobolds));
  if (!won) {
    const sev = homeLossSeverity(margin);
    for (const r of ['wood', 'stone', 'iron', 'greens', 'meat'] as const) {
      const n = Math.floor(state.res[r] * C.homeStores * sev);
      if (n > 0) {
        state.res[r] -= n;
        out.taken[r] = n;
      }
    }
    for (const r of ['copper', 'silver', 'gold', 'platinum'] as const) {
      const n = Math.floor(state.res[r] * C.homeHoard * sev);
      if (n > 0) {
        state.res[r] -= n;
        out.taken[r] = n;
      }
    }
    for (const x of GEMS) {
      const n = Math.floor((state.gems[x.id] ?? 0) * C.homeHoard * sev);
      if (n > 0) {
        state.gems[x.id] = (state.gems[x.id] ?? 0) - n;
        out.gemsTaken += n;
      }
    }
    if (def.dragon > 0 && margin < C.hurtBelow) {
      out.hurt = true;
      state.dragon.restUntil = Math.max(
        state.dragon.restUntil,
        t + TUNING.hurtRestHours * Math.max(1, 1 / Math.max(0.1, margin)) * HOUR * 1000,
      );
    }
  }
  return out;
}

/** The dragonslayer crusade's strength: the king's castle × crusade.castle × the era's danger × returnGrowth per time before. */
export function crusadeArmy(era: number, timesBefore = 0): number {
  const castle = TARGETS.find((x) => x.id === 'kings-castle')?.power ?? 20_000;
  const k = C.crusade;
  return castle * k.castle * k.dangerPerEra ** Math.max(0, era - 1) * k.returnGrowth ** Math.max(0, timesBefore);
}
