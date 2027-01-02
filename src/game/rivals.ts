// The Age of Dragons' rivals (plans/age-of-dragons.md): four contests a
// season, the dragon to beat in each, and where it lives. Only the facts that
// follow from the season number; the warren's own side is in ages.ts.

import type { TargetDef } from './data';
import { nth } from './dice';
import { kindDef } from './kinds';
import { TUNING } from './tuning';
import { aOrAn } from './words';

const D = TUNING.dragons;

export const CONTESTS = ['hoard', 'wingspan', 'warren', 'pageant'] as const;
export type Contest = (typeof CONTESTS)[number];

export const CONTEST_NAMES: Record<Contest, string> = {
  hoard: 'The hoard',
  wingspan: 'The wingspan',
  warren: 'The warren',
  pageant: 'The pageant',
};

export interface Rival {
  name: string;
  /** Its kind (kinds.ts): beating it lets eggs hatch as one. None for a wild dragon. */
  kind?: string;
}

/** Who holds each contest, season by season (it goes round again after the last). A rival stays until another takes its place. */
const HOLDERS: Record<Contest, Rival[]> = (() => {
  const verdigris = { name: 'Old Verdigris', kind: 'copper' };
  const moonrazor = { name: 'Moonrazor', kind: 'silver' };
  const marigold = { name: 'Marigold', kind: 'gold' };
  const thunderwick = { name: 'Thunderwick', kind: 'storm' };
  const anvil = { name: 'Anvil', kind: 'forge' };
  const keeps = { name: 'Keeps-It-All', kind: 'hoard' };
  const pondlight = { name: 'Pondlight', kind: 'jade' };
  const nimbus = { name: 'Nimbus the Long', kind: 'cloud' };
  const slagmother = { name: 'Slagmother', kind: 'magma' };
  const pale = { name: 'The Pale Duchess', kind: 'platinum' };
  const runes = { name: 'Ninefold', kind: 'rune-king' };
  const cinder = { name: 'King Cinder', kind: 'ember-king' };
  const noon = { name: 'Noonscale', kind: 'sun' };
  return {
    hoard: [verdigris, verdigris, verdigris, keeps, keeps, pale, pale, pale],
    wingspan: [moonrazor, moonrazor, thunderwick, thunderwick, nimbus, nimbus, cinder, cinder],
    warren: [{ name: 'Grubjaw' }, { name: 'Mossback Meg', kind: 'moss' }, anvil, anvil, slagmother, slagmother, noon, noon],
    pageant: [{ name: 'Preen' }, marigold, marigold, pondlight, pondlight, runes, runes, { name: 'Countess Facet', kind: 'jewelled' }],
  };
})();

/** "a copper dragon". */
export function rivalSort(r: Rival): string {
  return aOrAn(kindDef(r.kind)?.name ?? 'wild dragon');
}

export const SEASONS_NAMED = HOLDERS.hoard.length;

export function rivalIn(season: number, contest: Contest): Rival {
  return nth(HOLDERS[contest], (Math.max(1, season) - 1) % SEASONS_NAMED);
}

/** The number to beat. It stays still all season. */
export function rivalScore(season: number, contest: Contest): number {
  const { from, rise, step } = D.contests[contest];
  const n = Math.max(1, season) - 1;
  return Math.round(from * rise ** n + step * n);
}

/** "1:hoard": a contest in a season, as it's kept in the save. */
export function contestKey(season: number, contest: Contest): string {
  return `${season}:${contest}`;
}

const LAIR = 'rival:';

const LAIR_FEARS: Record<Contest, string[]> = {
  hoard: ["being counted as part of someone else's hoard", 'a very greedy dragon'],
  wingspan: ['a very large wing, coming down', 'being sat on'],
  warren: ["a rival warren's kobolds", 'a dispute over whose tunnel it was'],
  pageant: ['a withering look', 'an unscheduled costume change'],
};

/** A rival's lair to raid, built from its id ("rival:3:warren"). */
export function rivalLair(id: string): TargetDef | undefined {
  if (!id.startsWith(LAIR)) return undefined;
  const [, s, c] = id.split(':');
  const season = Math.floor(Number(s));
  const contest = CONTESTS.find((x) => x === c);
  if (!contest || !(season >= 1)) return undefined;
  const { power, rise, hours, lootPerPower, platinum } = D.lairs;
  const p = Math.round(power[contest] * rise ** (season - 1));
  const worth = p * lootPerPower;
  return {
    id,
    name: `The lair of ${rivalIn(season, contest).name}`,
    power: p,
    loot: { gold: Math.round((worth * (1 - platinum)) / 100), platinum: Math.round((worth * platinum) / 1000) },
    hours,
    fears: LAIR_FEARS[contest],
    rival: season,
  };
}

/** A season's four lairs, weakest first. */
export function lairsOf(season: number): TargetDef[] {
  return CONTESTS.map((c) => rivalLair(`${LAIR}${season}:${c}`)!).sort((a, b) => a.power - b.power);
}
