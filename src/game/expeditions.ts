// Expeditions and discoveries. Explorers bring back shiny things, the odd
// oddity or gem, and now and then a discovery: a place with a set amount of
// something in it and a danger rated when it's found. Kobolds sent there take
// from it until it runs out. They can die doing it, at that place's danger.
// Every find is its own place (finds stopped merging on 9 Dec); wood and
// stone finds are supply caches, carried home at once.

import { challengeOn } from './heirlooms';
import { cutDeaths } from './traits';
import { rollSite } from './colonies';
import { perkCount } from './perks';
import { DISCOVERY_KINDS, GEMS, discoveryKind, type DiscoveryKind, type ResourceId } from './data';
import { recordDeath, pickCause } from './fears';
import { dustPocket } from './craft';
import { addGem, digCost, gemFits, generalMult, store } from './economy';
import { isJewelled } from './dragon';
import { addHistory, elderBonus, fullName, holderOf } from './named';
import { ODDITIES } from './oddities';
import { loreFromExplorers } from './lore';
import { kogoatStare } from './kogoat';
import { keepsakeMult } from './keepsakes';
import { mult, unlocked } from './research';
import { roomFor, scryingBoost } from './rooms';
import { adaptBonus, hasTrueForm, siteIs } from './sites';
import { deepFears, depthDanger, seamSize, seamSpeed, stairStep } from './depths';
import { depthOf } from './state';
import type { Discovery, GameState, NamedKobold } from './state';
import { snoop } from './snoop';
import { reachTerror, terrorCost, terrorNow, terrorPlaces, terrorRichness, terrorWeight } from './terrors';
import { aOrAn } from './words';
import { TUNING } from './tuning';
import { nth, pick } from './dice';

/** Exploring points for the next discovery. */
export function pointsForNext(state: GameState): number {
  // the scrying pool: discoveries turn up more often
  return terrorCost(terrorNow(state).n) / (1 + scryingBoost(state));
}

/** How much richer the next discovery is than a first one: finds are richer the further out the explorers are, plus research and the Prospector. */
export function findSize(state: GameState, terror = terrorNow(state).n): number {
  return (
    terrorRichness(terror) *
    mult(state, 'findSize') *
    (1 + TUNING.perk.prospector * perkCount(state, roomFor(state, 'expedition'), 'prospector'))
  );
}

/** A discovery's danger right now, with research. Deaths per kobold-hour. */
export function danger(state: GameState, d: Discovery): number {
  return d.danger * cutDeaths(state, mult(state, 'danger') * keepsakeMult(state, 'danger')) * siteDanger(state, d.kind);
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

/**
 * What a new find holds and how rich it is (balance list, 9 Dec). The terror
 * it's in, research and the Prospector make it hold more and be mined that
 * much faster too, so a find pays more further out but takes about as long
 * to work out all run. A find that would take more than findCapHours of
 * work at its own rate (deep exploring, the Depths' rich seams) is made
 * richer still, so it holds just as much but empties in that time.
 */
export function rollFind(
  state: GameState,
  kind: DiscoveryKind,
  rand: () => number,
  size = findSize(state),
): { amount: number; rich: number } {
  const rich = size;
  const amount =
    roll(kind.amount[0], kind.amount[1], rand) * (unlocked(state, 'deep') ? 2 : 1) * (isSeam(kind.id) ? seamSize(state) : 1) * rich;
  const hours = amount / (kind.rate * rich);
  return { amount: Math.round(amount), rich: hours > TUNING.findCapHours ? amount / (kind.rate * TUNING.findCapHours) : rich };
}

/** Wood (or stone) to dig the lair cachePaces bigger at its size now: what a supply cache brings home. */
export function cacheAmount(state: GameState): number {
  const size = state.rooms.lair?.size ?? 0;
  let n = 0;
  for (let i = 0; i < TUNING.cachePaces; i++) n += digCost(state, size + i + 0.5, 'lair').wood;
  return Math.round(n);
}

/** A supply cache: the explorers carry it home. Returns how much was kept (the store may be full). */
function bringCache(state: GameState, kind: DiscoveryKind): { got: number; want: number } {
  const want = cacheAmount(state);
  return { got: store(state, kind.gives, want), want };
}

/** Turn up a new discovery. Returns a chronicle line. */
export function discover(state: GameState, t: number, rand: () => number): { line: string; kind: string } | null {
  const kinds = kindsOpen(state);
  if (!kinds.length) return null;
  // further out, less copper and more platinum and gems; in the dwarf ruin, iron seams far more common
  const n = terrorNow(state).n;
  const weight = (k: (typeof kinds)[number]) =>
    terrorWeight(k, n) * (k.id === 'iron-seam' && siteIs(state, 'dwarf-ruin') ? TUNING.sites.ruinIron : 1);
  let w = rand() * kinds.reduce((a, k) => a + weight(k), 0);
  let kind = nth(kinds, kinds.length - 1);
  for (const k of kinds) {
    w -= weight(k);
    if (w <= 0) {
      kind = k;
      break;
    }
  }
  const deep = unlocked(state, 'deep');
  const who = finderOf(state);
  const finder = who ? fullName(who.k) : 'the explorers';
  const dust = dustPocket(state, rand);
  if (dust) {
    // carried home at once, like a supply cache
    state.explore.found += 1;
    if (who) addHistory(who.k, t, 'Found a pocket of dust, and sneezed.');
    return { line: `${cap(finder)} found a dust pocket: ${dust}. Somebody sneezed and it came out glittering.`, kind: 'dust-pocket' };
  }
  if (kind.cache) {
    // a supply cache: carried home at once, nobody sent, nothing to fear
    state.explore.found += 1;
    const { got, want } = bringCache(state, kind);
    const what = resName(kind.gives);
    if (who) addHistory(who.k, t, `Brought home a ${lc(kind.name)}.`);
    return {
      line: `${cap(finder)} brought home ${aOrAn(lc(kind.name))}: ${Math.round(got).toLocaleString('en-US')} ${what}${got < want - 0.5 ? ` (the stores only had room for that much of the ${Math.round(want).toLocaleString('en-US')})` : ''}.`,
      kind: kind.id,
    };
  }
  // a find left be costs no kit and isn't counted: the terror still has it to find
  if (state.discoveries.length >= TUNING.maxDiscoveries) {
    return {
      line: `${cap(finder)} found ${aOrAn(kind.name.toLowerCase())}, but the warren already has more places than it can keep track of. They left it be.`,
      kind: kind.id,
    };
  }
  const { amount, rich } = rollFind(state, kind, rand);
  let dpkh = roll(kind.danger[0], kind.danger[1], rand) * (deep ? 1.5 : 1);
  let kit = false;
  if (state.kits >= 1) {
    state.kits -= 1;
    dpkh *= TUNING.kitDanger;
    kit = true;
  }
  state.explore.found += 1;
  const name = `${kind.name} ${pick(terrorPlaces(terrorNow(state).n), rand)}`;
  const found: Discovery = {
    id: state.nextDiscoveryId++,
    kind: kind.id,
    name,
    left: amount,
    total: amount,
    danger: dpkh,
    n: 0,
    foundAt: t,
    deathAcc: 0,
    ...(rich > 1 ? { rich } : {}),
  };
  state.discoveries.push(found);
  if (who) addHistory(who.k, t, `Found the ${lc(name)}.`);
  return {
    // the label shows the real danger: research, keepsakes and where the warren lives
    line: `${cap(finder)} found ${aOrAn(lc(name))}: about ${amount.toLocaleString('en-US')} ${resName(kind.gives)} to take.${kit ? ' A kit made it safer.' : ''} ${dangerLabel(danger(state, found))}.`,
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
  if (kind.cache) {
    const { got } = bringCache(state, kind);
    return { name: kind.name, amount: Math.round(got) };
  }
  const deep = unlocked(state, 'deep');
  const { amount, rich } = rollFind(state, kind, rand);
  const dpkh = roll(kind.danger[0], kind.danger[1], rand) * (deep ? 1.5 : 1);
  if (state.discoveries.length >= TUNING.maxDiscoveries) return null;
  const name = `${kind.name} ${pick(terrorPlaces(terrorNow(state).n), rand)}`;
  state.discoveries.push({
    id: state.nextDiscoveryId++,
    kind: kind.id,
    name,
    left: amount,
    total: amount,
    danger: dpkh,
    n: 0,
    foundAt: t,
    deathAcc: 0,
    ...(rich > 1 ? { rich } : {}),
  });
  return { name, amount };
}

/** A guarded vein the dragon has won, in terror `n`: richer than the others there, and kept however many places are open. */
export function plantVein(
  state: GameState,
  kindId: string,
  n: number,
  t: number,
  rand: () => number,
): { name: string; amount: number } | null {
  const kind = discoveryKind(kindId);
  if (!kind) return null;
  const { amount, rich } = rollFind(state, kind, rand, findSize(state, n) * TUNING.guarded.veinRich);
  const name = `Rich ${lc(kind.name)} ${pick(terrorPlaces(n), rand)}`;
  state.discoveries.push({
    id: state.nextDiscoveryId++,
    kind: kind.id,
    name,
    left: amount,
    total: amount,
    danger: roll(kind.danger[0], kind.danger[1], rand) * (unlocked(state, 'deep') ? 1.5 : 1),
    n: 0,
    foundAt: t,
    deathAcc: 0,
    rich,
  });
  return { name, amount };
}

/** A random gem, cheap ones commonest. */
export function randomGem(rand: () => number) {
  let i = 0;
  while (i < GEMS.length - 1 && rand() < 0.35) i++;
  return nth(GEMS, i);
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
    const before = terrorNow(state);
    const found = state.explore.found;
    const d = discover(state, t, rand);
    if (!d) break;
    out.lines.push(d.line);
    out.found.push(d.kind);
    // a find left be isn't counted, and nobody goes snooping round it
    if (state.explore.found > found) {
      const secret = snoop(state, before.n, before.size - before.found, kindsOpen(state), rand);
      if (secret) out.lines.push(secret);
    }
    const n = terrorNow(state).n;
    if (n > before.n) out.lines.push(...reachTerror(state, n, t));
    const site = rollSite(state, t, rand);
    if (site) out.lines.push(site);
  }
  // a Cloud dragon's warren spots more oddities
  const cloud = (hasTrueForm(state, 'cloud') ? TUNING.trueForms.cloudOddities : 1) * mult(state, 'oddities');
  if (rand() < points * TUNING.oddityPerPoint * cloud * (1 + TUNING.perk.lucky * perkCount(state, roomFor(state, 'expedition'), 'lucky'))) {
    const line = expeditionOddity(state, t, rand);
    if (line) out.lines.push(line);
  }
  if (
    rand() <
    points * TUNING.oddityPerPoint * (1 + TUNING.perk.lucky * perkCount(state, roomFor(state, 'expedition'), 'lucky')) * jewelledGems(state)
  )
    out.lines.push(gemFind(state, t, rand));
  return out;
}

/** An oddity from out there, with any page it brings. Null when there are none left to find. */
export function expeditionOddity(state: GameState, t: number, rand: () => number): string | null {
  const pool = ODDITIES.filter((o) => o.expedition && (o.stacks || !state.oddities[o.id]));
  if (!pool.length) return null;
  const o = pick(pool, rand);
  const n = o.stacks ? 1 + Math.floor(rand() * 3) : 1;
  const rec = state.oddities[o.id];
  if (rec) rec.count += n;
  else state.oddities[o.id] = { count: n, firstAt: t };
  const lore = loreFromExplorers(state, o.id, t);
  return [
    `The explorers brought back ${o.stacks ? `${n} more for the shelf: ${o.name.toLowerCase()}` : o.name.charAt(0).toLowerCase() + o.name.slice(1)}.`,
    ...lore,
  ].join(' ');
}

function gemFind(state: GameState, t: number, rand: () => number): string {
  // cheap gems are common; each step up is about a third as likely
  const g = randomGem(rand);
  if (!gemFits(state))
    return `An explorer came back with ${/^[AEIOU]/.test(g.name) ? 'an' : 'a'} ${g.name.toLowerCase()}, but the lair is too full to fit it on the hoard. It was left by the door, and somebody else had it by morning.`;
  const first = !state.gems[g.id];
  if (!addGem(state, g.id))
    return `An explorer came back with ${/^[AEIOU]/.test(g.name) ? 'an' : 'a'} ${g.name.toLowerCase()} for the hoard. The Kogoat was waiting by the door, and it's on the Kogoat's pile now.`;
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
    (d.rich ?? 1) *
    (discoveryKind(d.kind)?.gems ? jewelledGems(state) : 1) *
    (discoveryKind(d.kind)?.rate ?? 0) *
    mult(state, 'mult', 'mining') *
    generalMult(state) *
    elderBonus(state, roomFor(state, 'expedition'), state.lastTick) *
    (1 + TUNING.perk.foreman * perkCount(state, roomFor(state, 'expedition'), 'foreman')) *
    (isSeam(d.kind)
      ? seamSpeed(state) *
        (1 + adaptBonus(state, 'fire-hardened')) *
        (siteIs(state, 'volcano') ? TUNING.sites.volcanoSeams : 1) *
        (hasTrueForm(state, 'magma') ? TUNING.trueForms.magmaSeams : 1)
      : 1)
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
  const out = { gained: {} as Partial<Record<ResourceId, number>>, lines: [] as string[], died: 0, gems: 0, gemsLost: 0 };
  if (!(hours > 0)) return out;
  for (const d of [...state.discoveries]) {
    const kind = discoveryKind(d.kind);
    if (!kind || d.n <= 0) continue;
    const take = Math.min(d.left, d.n * mineRate(state, d) * hours);
    if (kind.gems) {
      // whole gems as they come loose, onto the hoard while there's room
      const loose = Math.floor(d.total - d.left + take + 1e-9) - Math.floor(d.total - d.left + 1e-9);
      if (loose > 0 && !state.legacy.seen.includes('gem-vein')) state.legacy.seen.push('gem-vein');
      for (let i = 0; i < loose; i++) {
        // no room on the hoard: the gem is left in the vein's spoil, counted so the player hears of it
        if (!gemFits(state)) {
          out.gemsLost += loose - i;
          break;
        }
        const g = randomGem(rand);
        if (addGem(state, g.id)) out.gems++;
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
    // nobody left there: what was owed doesn't fall on the next kobolds sent
    if (d.n <= 0 && d.deathAcc >= 1) d.deathAcc %= 1;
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
    // Nobody gets hurt: every find can kill, so nobody works one
    if (challengeOn(state, 'unhurt')) return 0;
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
