// Defence at home (plans/combat.md, step 2). When something marches on the
// warren (deep raids in the Depths, the dragonslayer crusade), the warren's
// strength at home is the dragon if it's home and rested, with hoard fury,
// plus Watch guards and idle kobolds, all with their kit, training and the
// line's hardiness, through the same raid boosts. The fight uses the same
// margin scale as raids: luck of ±combat.luck, and close fights cost more.

import { cutDeaths } from './traits';
import { GEMS, TARGETS, type ResourceId } from './data';
import { hoardValue } from './economy';
import { pickCause, recordDeath } from './fears';
import {
  bestOf,
  bandMight,
  damageGear,
  damageShare,
  dragonPower,
  fightResult,
  gradeOf,
  lootShare,
  marginLoss,
  raidBoost,
  watchGuards,
  winChance,
  type FightResult,
} from './raids';
import { mult } from './research';
import { type Gear, GRADES, noGear, type GameState } from './state';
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
  /** Gear worn by the guards (the best of it), then by the idle. */
  guardGear: Gear;
  idleGear: Gear;
  guardTrained: number;
  idleTrained: number;
}

/** The warren's strength at home. Kit and training go to the Watch first, then the idle. */
export function homeDefence(state: GameState, t: number, guards = watchGuards(state)): HomeDefence {
  const idleKobolds = Math.max(0, Math.floor(state.idle));
  const trained = Math.max(0, Math.floor(state.trained));
  const guardGear = bestOf(state.gear, guards);
  const rest = noGear();
  for (const g of GRADES) rest[g] = state.gear[g] - guardGear[g];
  const idleGear = bestOf(rest, idleKobolds);
  const guardTrained = Math.min(guards, trained);
  const idleTrained = Math.min(idleKobolds, trained - guardTrained);
  const boost = raidBoost(state);
  const dragon = dragonHome(state, t) ? dragonPower(state) * hoardFury(state) * boost : 0;
  // Watch drills (Depths research) make the guards fight harder
  const watch = bandMight(state, guards, guardGear, guardTrained) * C.watch * mult(state, 'watch') * boost;
  const idle = bandMight(state, idleKobolds, idleGear, idleTrained) * C.idle * boost;
  return {
    dragon,
    watch,
    idle,
    total: dragon + watch + idle,
    guards,
    idleKobolds,
    guardGear,
    idleGear,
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
  const lossK = TUNING.raidLossBase * cutDeaths(state, mult(state, 'raidLoss') * (1 - giftBonus(state, 'tough-hides')));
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
  const back = noGear();
  const fall = (n: number, gear: Gear) => {
    let lost = 0;
    for (const x of GRADES) back[x] += gear[x];
    for (let i = 0; i < n; i++) {
      const grade = gradeOf(gear, i);
      if (rand() < share * (grade ? TUNING.gearLoss : 1)) {
        lost++;
        if (grade) back[grade] -= 1;
        const line = recordDeath(state, pickCause(causes, rand), foe, t);
        if (line) out.lines.push(line);
      }
    }
    return lost;
  };
  const guardsLost = fall(def.guards, def.guardGear);
  const idleLost = fall(def.idleKobolds, def.idleGear);
  out.guardsLost = guardsLost;
  out.idleLost = idleLost;
  state.idle = Math.max(0, state.idle - idleLost);
  // some of the gear that came through needs mending
  const { ready, damaged } = damageGear(state, back, damageShare(margin, won), rand);
  out.damaged = damaged;
  for (const x of GRADES) state.gear[x] += ready[x] - def.guardGear[x] - def.idleGear[x];
  // the trained fall in the same share as those beside them
  const fell = (trained: number, lost: number, n: number) => (n ? (trained * lost) / n : 0);
  state.trained = Math.max(
    0,
    state.trained - fell(def.guardTrained, guardsLost, def.guards) - fell(def.idleTrained, idleLost, def.idleKobolds),
  );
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
