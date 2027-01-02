// The kobolds' own raids, on the guarded places snooped out in the terrors
// (snoop.ts). The dragon doesn't fit down the tunnels, so only the band counts:
// its gear, training, line and raid boosts. One band is out at a time, whatever
// the dragon is doing. A place is taken once, and can't be split, so a band goes
// only when it's at least as strong as the guards.

import { takeGuarded } from './guarded';
import { challengeOn } from './heirlooms';
import { bandHome, bandLeaves, type FightResult, fightResult, raidOdds } from './raids';
import { mult } from './research';
import { warCampCut } from './rooms';
import { guardedTargets } from './snoop';
import type { GameState } from './state';
import type { TargetDef } from './data';
import { HOUR } from './tuning';

/** A guarded place by its raid id. */
export function terrorTarget(state: GameState, id: string): TargetDef | undefined {
  return guardedTargets(state).find((x) => x.id === id);
}

/** Hours there and back, on foot: what hurries every raid helps, but not what hurries the dragon. */
export function terrorTripHours(state: GameState, target: TargetDef): number {
  return target.hours * (1 - warCampCut(state)) * mult(state, 'raidTrip');
}

/** Why no band can set out right now, or null if one can. */
export function terrorRaidBlocked(state: GameState): string | null {
  if (challengeOn(state, 'peaceful')) return 'No raids: this is a Peaceful hoard run.';
  if (challengeOn(state, 'unhurt')) return 'No raids: nobody gets hurt this run.';
  if (state.explore.raid) return 'A band is already out in the terrors.';
  return null;
}

/** Send `sent` kobolds from Idle to a guarded place. It takes at least one, and a band as strong as the guards. */
export function sendTerrorRaid(state: GameState, id: string, sent: number, t: number): boolean {
  const target = terrorTarget(state, id);
  if (!target || terrorRaidBlocked(state) || Math.min(Math.floor(sent), state.idle) < 1) return false;
  if (raidOdds(state, target, Math.min(Math.floor(sent), state.idle)).tooWeak) return false;
  state.explore.raid = bandLeaves(state, target, sent, t + terrorTripHours(state, target) * HOUR * 1000);
  return true;
}

const WIN_LINE: Partial<Record<FightResult, string>> = {
  'narrow win': 'Bruised but winning, the kobolds',
  'crushing win': 'Hardly out of breath, the kobolds',
};

/** The band comes home once its time is up. Returns chronicle lines and how many died. */
export function terrorRaidStep(state: GameState, t: number, rand: () => number): { lines: string[]; died: number } {
  const out = { lines: [] as string[], died: 0 };
  const raid = state.explore.raid;
  if (!raid || t < raid.until) return out;
  state.explore.raid = null;
  const target = terrorTarget(state, raid.target);
  if (!target?.guarded) {
    // the place is gone (a save edited by hand): everyone just comes home
    state.idle += raid.sent;
    for (const g of Object.keys(raid.gear) as (keyof typeof raid.gear)[]) state.gear[g] += raid.gear[g];
    state.trained += raid.trained ?? 0;
    return out;
  }
  const { won, margin, lost, mended, tail } = bandHome(state, raid, target, t, rand, out.lines);
  out.died = lost;
  const last = { target: target.id, place: target.name, at: t, won, hurt: false, sent: raid.sent, lost, ...mended };
  const place = target.name.charAt(0).toLowerCase() + target.name.slice(1);
  if (won) {
    const held = takeGuarded(state, target.guarded, t, rand);
    state.explore.lastRaid = { ...last, loot: held.loot };
    out.lines.push(`${WIN_LINE[fightResult(margin)] ?? 'The kobolds'} came back from ${place} with ${held.loot}.${tail}`, ...held.lines);
  } else {
    // only a band that left before it had to be strong enough
    state.explore.lastRaid = { ...last, loot: '' };
    out.lines.push(`The raid on ${place} went badly. The kobolds came home empty-handed, and it is still down there.${tail}`);
  }
  return out;
}
