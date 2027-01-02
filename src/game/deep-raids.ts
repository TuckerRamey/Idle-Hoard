// Deep raids on the warren (bloodlines step 6, PR 4). A Depths warren makes
// noise: the more kobolds, hoard and digging, the louder. Something comes up
// out of the dark about every raidEvery hours ÷ noise, heard an hour ahead
// ("drums in the deep"), as strong as raidBase × the depth's danger × noise.
// Its strength is fixed when the drums are heard, so there's a number to reach.
// It's fought as defence at home (defence.ts), with no luck: the dragon if it's
// home, the Watch, and the idle. Beaten off, it leaves trophies and maybe a page of From
// below; lost, it carries off stores and a slice of the hoard.

import { nth } from './dice';
import { DEEP_TARGETS, placeName, RESOURCES, type TargetDef } from './data';
import { defendHome, homeDefence } from './defence';
import { bandOf, depthDanger, layerSource } from './depths';
import { depthOf } from './state';
import { hoardValue } from './economy';
import { population, spare } from './rooms';
import { loreFromBelow } from './lore';
import { mendingWords, resultWords, takeLoot } from './raids';
import type { GameState } from './state';
import { HOUR, TUNING } from './tuning';

const D = TUNING.depths;

/** Kobolds digging rooms bigger right now. */
export function diggers(state: GameState): number {
  let n = 0;
  for (const id of Object.keys(state.rooms)) n += spare(state, id);
  return n;
}

/** How loud the warren is: base + per hundred kobolds + per tenfold of hoard above a quiet one + per ten diggers. */
export function noise(state: GameState): number {
  const N = D.noise;
  const worth = hoardValue(state);
  const hoard = worth > N.quietHoard ? Math.log10(worth / N.quietHoard) : 0;
  return N.base + (N.per100 * population(state)) / 100 + N.perDecade * hoard + (N.per10Diggers * diggers(state)) / 10;
}

export function noiseWord(n: number): string {
  return n < 0.75 ? 'hushed' : n < 1.25 ? 'murmuring' : n < 2 ? 'loud' : 'booming';
}

/** Hours between deep raids at this noise. */
export function raidEvery(state: GameState): number {
  return D.raidEvery / Math.max(0.1, noise(state));
}

/** How strong the next thing out of the dark is, at today's noise. */
export function deepRaidStrength(state: GameState): number {
  return D.raidBase * depthDanger(state) * noise(state);
}

/** The defence the warren needs for the next one: fixed once the drums are heard, before that a forecast at today's noise. */
export function defenceNeeded(state: GameState): number {
  const dr = state.deepRaid;
  return dr.warned && dr.strength > 0 ? dr.strength : deepRaidStrength(state);
}

const FOES = ["the fungus court's spearmen", 'eel-folk from the black water', 'ghouls from the buried streets', "the fire-giants' hounds"];

/** Who comes up out of the dark in this band. */
export function deepFoe(state: GameState): string {
  const src = layerSource(state);
  return src ? `${nth(FOES, bandOf(state.legacy.depth))} from the ${placeName(src)}` : nth(FOES, bandOf(state.legacy.depth));
}

/** The band's quick place at this depth: what beaten raiders drop as trophies. */
function trophySource(state: GameState): TargetDef {
  const d = depthOf(state);
  const slot = (Math.max(1, d) - 1) % D.band;
  return DEEP_TARGETS.find((t) => t.deep!.band === bandOf(d) && t.deep!.slot === slot && !t.deep!.big) ?? nth(DEEP_TARGETS, 0);
}

/** Hear them coming, and fight them when they arrive. */
export function deepRaidStep(state: GameState, t: number, rand: () => number): { lines: string[]; died: number } {
  const out = { lines: [] as string[], died: 0 };
  const dr = state.deepRaid;
  // only in the Depths, and only once there's a dragon to make the noise worth following
  if (!depthOf(state) || !state.dragon.hatched) {
    dr.at = 0;
    dr.warned = false;
    dr.strength = 0;
    return out;
  }
  if (!(dr.at > 0)) {
    dr.at = t + raidEvery(state) * HOUR * 1000;
    return out;
  }
  if (!dr.warned && t >= dr.at - D.warnHours * HOUR * 1000) {
    dr.warned = true;
    dr.strength = deepRaidStrength(state);
    const home = homeDefence(state, t);
    const n = (x: number) => Math.floor(x).toLocaleString('en-US');
    out.lines.push(
      `Drums in the deep. Something heard the warren, and it's coming up: ${deepFoe(state)}, about an hour away. It takes a defence of ${Math.ceil(dr.strength).toLocaleString('en-US')} to hold them. The warren has ${n(home.watch + home.idle + home.dragonHome)} with the dragon home, and ${n(home.watch + home.idle)} without it.`,
    );
  }
  if (t < dr.at) return out;
  const foe = deepFoe(state);
  const src = trophySource(state);
  const strength = defenceNeeded(state);
  const o = defendHome(state, strength, foe, src.fears, t, rand);
  out.lines.push(...o.lines);
  if (o.guardsLost) state.crews.watch = Math.max(0, (state.crews.watch ?? 0) - o.guardsLost);
  out.died = o.guardsLost + o.idleLost;
  const fell = out.died ? ` ${out.died} of the defenders fell.` : '';
  const mend = mendingWords(o.damaged);
  const Foe = foe.charAt(0).toUpperCase() + foe.slice(1);
  if (o.won) {
    const got = takeLoot(state, src, rand, o.trophies * noise(state));
    out.lines.push(
      `${Foe} came up out of the dark and were beaten back down it (${resultWords(o.result)}). They left behind ${got}.${fell}${mend}`,
    );
    if (rand() < D.loreChance)
      out.lines.push(...loreFromBelow(state, t, `One of ${foe.startsWith('the ') ? foe : `the ${foe}`} dropped something to read:`));
  } else {
    const taken = Object.entries(o.taken)
      .map(([k, n]) => `${Math.floor(n ?? 0).toLocaleString('en-US')} ${RESOURCES.find((r) => r.id === k)?.name.toLowerCase() ?? k}`)
      .concat(o.gemsTaken ? [`${o.gemsTaken} gem${o.gemsTaken === 1 ? '' : 's'}`] : []);
    out.lines.push(
      `${Foe} came up out of the dark and the warren couldn't hold them (${resultWords(o.result)}). They carried off ${taken.length ? taken.join(', ') : 'nothing much'}.${fell}${mend}${o.hurt ? ' The dragon was hurt and needs to rest.' : ''}`,
    );
  }
  dr.at = t + raidEvery(state) * HOUR * 1000;
  dr.warned = false;
  dr.strength = 0;
  return out;
}
