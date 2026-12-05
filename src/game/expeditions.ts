// Expeditions and discoveries. Explorers bring back shiny things, the odd
// oddity or gem, and now and then a discovery: a place with a set amount of
// something in it and a danger rated when it's found. Kobolds sent there take
// from it until it runs out. They can die doing it, at that place's danger.
// A find of a kind already open merges into it.

import { rollSite } from './colonies';
import { perkCount } from './perks';
import { DISCOVERY_KINDS, GEMS, discoveryKind, type ResourceId } from './data';
import { recordDeath, pickCause } from './fears';
import { gemFits, generalMult } from './economy';
import { isJewelled } from './dragon';
import { addHistory, elderBonus, fullName, holderOf } from './named';
import { ODDITIES } from './oddities';
import { loreFromExplorers } from './lore';
import { kogoatStare } from './kogoat';
import { keepsakeMult } from './keepsakes';
import { mult, unlocked } from './research';
import { roomFor, scryingBoost } from './rooms';
import { adaptBonus, hasTrueForm, siteIs } from './sites';
import { deepFears, depthDanger, depthOf, seamSize, seamSpeed, stairStep } from './depths';
import type { Discovery, GameState, NamedKobold } from './state';
import { TUNING } from './tuning';

const PLACES = [
  'under the Drip',
  'past the Long Crawl',
  'behind the Grinning Rock',
  'below the old dwarf stair',
  'in the Echo Hall',
  'by the Black Pool',
  'at the bottom of the Chute',
  'beyond the Narrow Bit',
  'in the Fungus Deeps',
  'near the Hot Wall',
];

/** Exploring points for the next discovery. */
export function pointsForNext(state: GameState): number {
  // the scrying pool: discoveries turn up more often
  return (TUNING.discoveryPoints * TUNING.discoveryRise ** state.explore.found) / (1 + scryingBoost(state));
}

/** How much bigger the next discovery is than a first one: finds grow as they get rarer, plus research and the Prospector. */
export function findSize(state: GameState): number {
  return TUNING.discoveryGrowth ** state.explore.found * mult(state, 'findSize') * (1 + TUNING.perk.prospector * perkCount(state, roomFor(state, 'expedition'), 'prospector'));
}

/** A discovery's danger right now, with research. Deaths per kobold-hour. */
export function danger(state: GameState, d: Discovery): number {
  return d.danger * mult(state, 'danger') * keepsakeMult(state, 'danger') * siteDanger(state, d.kind);
}

/** "Low", "Risky"... for a danger, with how many kobold-hours per death. */
export function dangerLabel(dpkh: number): string {
  const word = dpkh < 0.004 ? 'Low' : dpkh < 0.01 ? 'Some' : dpkh < 0.02 ? 'Risky' : dpkh < 0.035 ? 'Dangerous' : 'Deadly';
  return `${word} danger (about 1 lost per ${Math.round(1 / Math.max(dpkh, 1e-6)).toLocaleString('en-US')} kobold-hours)`;
}

export function kindsOpen(state: GameState) {
  return DISCOVERY_KINDS.filter((k) => !k.requires || state.research.done.includes(k.requires));
}

function roll(lo: number, hi: number, rand: () => number) {
  return lo + (hi - lo) * rand();
}

/** Turn up a new discovery (or more of one already open). Returns a chronicle line. */
export function discover(state: GameState, t: number, rand: () => number): { line: string; kind: string } | null {
  const kinds = kindsOpen(state);
  if (!kinds.length) return null;
  // the dwarf ruin: iron seams far more common
  const weight = (k: (typeof kinds)[number]) => k.weight * (k.id === 'iron-seam' && siteIs(state, 'dwarf-ruin') ? TUNING.sites.ruinIron : 1);
  let w = rand() * kinds.reduce((a, k) => a + weight(k), 0);
  let kind = kinds[kinds.length - 1];
  for (const k of kinds) {
    w -= weight(k);
    if (w <= 0) {
      kind = k;
      break;
    }
  }
  const deep = unlocked(state, 'deep');
  const amount = Math.round(roll(kind.amount[0], kind.amount[1], rand) * (deep ? 2 : 1) * findSize(state) * (isSeam(kind.id) ? seamSize(state) : 1));
  let dpkh = roll(kind.danger[0], kind.danger[1], rand) * (deep ? 1.5 : 1);
  let kit = false;
  if (state.kits >= 1) {
    state.kits -= 1;
    dpkh *= TUNING.kitDanger;
    kit = true;
  }
  state.explore.found += 1;
  const same = state.discoveries.find((d) => d.kind === kind.id);
  const who = finderOf(state);
  const finder = who ? fullName(who.k) : 'the explorers';
  if (same) {
    // merge: the amounts add up and the danger is averaged by amount
    same.danger = (same.left * same.danger + amount * dpkh) / (same.left + amount);
    same.left += amount;
    same.total += amount;
    if (who) addHistory(who.k, t, `Found more of the ${lc(same.name)}.`);
    return { line: `${cap(finder)} found more of the ${lc(same.name)}: about ${amount.toLocaleString('en-US')} more to take.`, kind: kind.id };
  }
  if (state.discoveries.length >= TUNING.maxDiscoveries) {
    return { line: `${cap(finder)} found ${aOrAn(kind.name.toLowerCase())}, but the warren already has more places than it can keep track of. They left it be.`, kind: kind.id };
  }
  const name = `${kind.name} ${PLACES[Math.floor(rand() * PLACES.length) % PLACES.length]}`;
  state.discoveries.push({ id: state.nextDiscoveryId++, kind: kind.id, name, left: amount, total: amount, danger: dpkh, n: 0, foundAt: t, deathAcc: 0 });
  if (who) addHistory(who.k, t, `Found the ${lc(name)}.`);
  return {
    line: `${cap(finder)} found ${aOrAn(lc(name))}: about ${amount.toLocaleString('en-US')} ${resName(kind.gives)} to take.${kit ? ' A kit made it safer.' : ''} ${dangerLabel(dpkh * mult(state, 'danger'))}.`,
    kind: kind.id,
  };
}

/**
 * A find nobody went looking for (the Kogoat's): the size of a normal find,
 * but it doesn't count as a discovery, so the next one costs no more.
 */
export function plantDiscovery(state: GameState, kindId: string, t: number, rand: () => number): { name: string; amount: number } | null {
  const kind = discoveryKind(kindId);
  if (!kind) return null;
  const deep = unlocked(state, 'deep');
  const amount = Math.round(roll(kind.amount[0], kind.amount[1], rand) * (deep ? 2 : 1) * findSize(state) * (isSeam(kind.id) ? seamSize(state) : 1));
  const dpkh = roll(kind.danger[0], kind.danger[1], rand) * (deep ? 1.5 : 1);
  const same = state.discoveries.find((d) => d.kind === kind.id);
  if (same) {
    same.danger = (same.left * same.danger + amount * dpkh) / (same.left + amount);
    same.left += amount;
    same.total += amount;
    return { name: same.name, amount };
  }
  if (state.discoveries.length >= TUNING.maxDiscoveries) return null;
  const name = `${kind.name} ${PLACES[Math.floor(rand() * PLACES.length) % PLACES.length]}`;
  state.discoveries.push({ id: state.nextDiscoveryId++, kind: kind.id, name, left: amount, total: amount, danger: dpkh, n: 0, foundAt: t, deathAcc: 0 });
  return { name, amount };
}

/** A random gem, cheap ones commonest. */
export function randomGem(rand: () => number) {
  let i = 0;
  while (i < GEMS.length - 1 && rand() < 0.35) i++;
  return GEMS[i];
}

/** Who made a find: the expedition room's named kobold, if it has one. Finds never name anyone. */
function finderOf(state: GameState): { k: NamedKobold } | null {
  const k = holderOf(state, roomFor(state, 'expedition'));
  return k ? { k } : null;
}

/** First letter lower-cased, so "Iron seam in the Echo Hall" keeps its proper name mid-sentence. */
function lc(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** "a copper seam", "an iron seam". */
function aOrAn(s: string) {
  return `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function resName(r: ResourceId) {
  return r === 'wood' ? 'mushroom wood' : r;
}

/** Explorers' exploring points: discoveries, gems and oddities. */
export function exploreStep(state: GameState, points: number, t: number, rand: () => number): { lines: string[]; found: string[] } {
  const out = { lines: [] as string[], found: [] as string[] };
  if (!(points > 0)) return out;
  state.explore.points += points;
  // in the Depths the same points look for the next stair down
  const stair = stairStep(state, points);
  if (stair) out.lines.push(stair);
  while (state.explore.points >= pointsForNext(state)) {
    state.explore.points -= pointsForNext(state);
    const d = discover(state, t, rand);
    if (!d) break;
    out.lines.push(d.line);
    out.found.push(d.kind);
    const site = rollSite(state, t, rand);
    if (site) out.lines.push(site);
  }
  // a Cloud dragon's warren spots more oddities
  const cloud = (hasTrueForm(state, 'cloud') ? TUNING.trueForms.cloudOddities : 1) * mult(state, 'oddities');
  if (rand() < points * TUNING.oddityPerPoint * cloud * (1 + TUNING.perk.lucky * perkCount(state, roomFor(state, 'expedition'), 'lucky'))) {
    const line = expeditionOddity(state, t, rand);
    if (line) out.lines.push(line);
  }
  if (rand() < points * TUNING.oddityPerPoint * (1 + TUNING.perk.lucky * perkCount(state, roomFor(state, 'expedition'), 'lucky')) * jewelledGems(state)) out.lines.push(gemFind(state, t, rand));
  return out;
}

function expeditionOddity(state: GameState, t: number, rand: () => number): string | null {
  const pool = ODDITIES.filter((o) => o.expedition && (o.stacks || !state.oddities[o.id]));
  if (!pool.length) return null;
  const o = pool[Math.floor(rand() * pool.length) % pool.length];
  const n = o.stacks ? 1 + Math.floor(rand() * 3) : 1;
  const rec = state.oddities[o.id];
  if (rec) rec.count += n;
  else state.oddities[o.id] = { count: n, firstAt: t };
  const lore = loreFromExplorers(state, o.id, t);
  return [`The explorers brought back ${o.stacks ? `${n} more for the shelf: ${o.name.toLowerCase()}` : o.name.charAt(0).toLowerCase() + o.name.slice(1)}.`, ...lore].join(' ');
}

function gemFind(state: GameState, t: number, rand: () => number): string {
  // cheap gems are common; each step up is about a third as likely
  const g = randomGem(rand);
  if (!gemFits(state)) return `An explorer came back with ${/^[AEIOU]/.test(g.name) ? 'an' : 'a'} ${g.name.toLowerCase()}, but the lair is too full to fit it on the hoard. It was left by the door, and somebody else had it by morning.`;
  const first = !state.gems[g.id];
  state.gems[g.id] = (state.gems[g.id] ?? 0) + 1;
  state.totalEarned += g.value;
  if (first) {
    const rec = state.oddities['first-gems'];
    if (rec) rec.count++;
    else state.oddities['first-gems'] = { count: 1, firstAt: t };
  }
  return `An explorer came back with ${/^[AEIOU]/.test(g.name) ? 'an' : 'a'} ${g.name.toLowerCase()} for the hoard.${first ? ' The first one ever: it goes on the shelf.' : ''}`;
}

/** Gems turn up this much more often while the dragon is jewelled. */
export function jewelledGems(state: GameState): number {
  return (isJewelled(state) ? TUNING.jewelledGems : 1) * mult(state, 'gems');
}

/** What one kobold takes from a discovery per hour. */
export function mineRate(state: GameState, d: Discovery): number {
  return (
    (discoveryKind(d.kind)?.gems ? jewelledGems(state) : 1) *
    (discoveryKind(d.kind)?.rate ?? 0) *
    mult(state, 'mult', 'mining') *
    generalMult(state) *
    elderBonus(state, roomFor(state, 'expedition'), state.lastTick) *
    (1 + TUNING.perk.foreman * perkCount(state, roomFor(state, 'expedition'), 'foreman')) *
    (isSeam(d.kind) ? seamSpeed(state) * (1 + adaptBonus(state, 'fire-hardened')) * (siteIs(state, 'volcano') ? TUNING.sites.volcanoSeams : 1) * (hasTrueForm(state, 'magma') ? TUNING.trueForms.magmaSeams : 1) : 1)
  );
}

/** Seams: the metal and iron seams and gem veins, which the vent and Fire-hardened touch. */
export function isSeam(kind: string): boolean {
  return kind.endsWith('-seam') || kind === 'gem-vein';
}

/** Danger from where the warren lives and what its line has learned (the site and Fire-hardened). */
function siteDanger(state: GameState, kind: string): number {
  let m = (hasTrueForm(state, 'ember-king') ? TUNING.trueForms.emberDanger : 1) * depthDanger(state);
  if (siteIs(state, 'drowned-bog')) m *= TUNING.sites.bogExploreDanger;
  if (isSeam(kind)) {
    if (siteIs(state, 'fire-vent')) m *= TUNING.sites.ventSeamDanger;
    if (siteIs(state, 'volcano')) m *= TUNING.sites.volcanoSeamDanger;
    m *= 1 - adaptBonus(state, 'fire-hardened', TUNING.adaptations.fireDanger);
  }
  return m;
}

/** Work the discoveries for `hours` (already slowed by food). Kobolds can die; spent places close. */
export function discoveryStep(state: GameState, hours: number, t: number, rand: () => number) {
  const out = { gained: {} as Partial<Record<ResourceId, number>>, lines: [] as string[], died: 0 };
  if (!(hours > 0)) return out;
  for (const d of [...state.discoveries]) {
    const kind = discoveryKind(d.kind);
    if (!kind || d.n <= 0) continue;
    const take = Math.min(d.left, d.n * mineRate(state, d) * hours);
    if (kind.gems) {
      // whole gems as they come loose, onto the hoard while there's room
      const loose = Math.floor(d.total - d.left + take + 1e-9) - Math.floor(d.total - d.left + 1e-9);
      if (loose > 0 && !state.legacy.seen.includes('gem-vein')) state.legacy.seen.push('gem-vein');
      for (let i = 0; i < loose && gemFits(state); i++) {
        const g = randomGem(rand);
        state.gems[g.id] = (state.gems[g.id] ?? 0) + 1;
        state.totalEarned += g.value;
      }
    } else out.gained[kind.gives] = (out.gained[kind.gives] ?? 0) + take;
    d.left -= take;
    d.deathAcc += d.n * danger(state, d) * hours;
    while (d.deathAcc >= 1 && d.n > 0) {
      d.deathAcc -= 1;
      // in the Depths, the dark has its own ways of taking kobolds
      const cause = pickCause(depthOf(state) ? [...kind.fears, ...deepFears(state)] : kind.fears, rand);
      const saved = kogoatStare(state, cause, t);
      if (saved) {
        out.lines.push(saved);
        continue;
      }
      d.n -= 1;
      out.died++;
      const line = recordDeath(state, cause, d.name, t);
      if (line) out.lines.push(line);
    }
    if (d.left <= 1e-6) {
      state.idle += d.n;
      state.discoveries.splice(state.discoveries.indexOf(d), 1);
      out.lines.push(`The ${lc(d.name)} is worked out.${d.n ? ` Its ${d.n} kobold${d.n === 1 ? '' : 's'} came home.` : ''}`);
    }
  }
  return out;
}

/** Send idle kobolds to a discovery (k > 0) or bring some home (k < 0). */
export function assignDiscovery(state: GameState, id: number, k: number): number {
  const d = state.discoveries.find((x) => x.id === id);
  if (!d || Number.isNaN(k) || k === 0) return 0;
  if (k > 0) {
    const n = Math.min(Math.floor(k), state.idle);
    state.idle -= n;
    d.n += n;
    return n;
  }
  const n = Math.min(Math.floor(-k), d.n);
  d.n -= n;
  state.idle += n;
  return -n;
}

export function onDiscoveries(state: GameState): number {
  return state.discoveries.reduce((a, d) => a + d.n, 0);
}
