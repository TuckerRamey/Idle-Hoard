// The Rooms tab: every room in one list. Kobolds put in a room work it up to
// what it fits; the rest dig it bigger.

import { aOrAn, bareRoom } from '../game/words';
import { kindOf, type ResourceId, type RoomDef, roomDef, ROOMS } from '../game/data';
import {
  arrivalSeconds,
  assign,
  assignDig,
  beds,
  capacity,
  fieldsFree,
  food,
  hoardPaces,
  lairFree,
  nextSpotAt,
  roomMult,
  roomOutput,
  subOutOfRoom,
} from '../game/economy';
import {
  archiveBoost,
  buildSubroom,
  crewCap,
  crewFull,
  digKey,
  eyrieCut,
  fits,
  forgeIronCut,
  forgeSpeed,
  freeSlots,
  hasDigCrew,
  kitchenCut,
  nextDepth,
  nurseryBoost,
  parentOf,
  population,
  refitCost,
  refitWait,
  roomChoices,
  roomSize,
  scryingBoost,
  setTrade,
  slotCount,
  slotRooms,
  slotSources,
  spare,
  subBlocked,
  subChoices,
  subsWaitingForSize,
  rawFits,
  subCost,
  subRooms,
  TRADE_GOODS,
  waitingIn,
  warCampCut,
  working,
} from '../game/rooms';
import { onDiscoveries } from '../game/expeditions';
import { addChronicle, depthOf } from '../game/state';
import { eggCap } from '../game/eggs';
import { flooded, litShare, oilMade, oilNeed } from '../game/light';
import { defenceNeeded, noise, noiseWord, raidEvery } from '../game/deep-raids';
import { guardsShort, homeDefence } from '../game/defence';
import { gearList, strengthWords } from './strength';
import { countGear, raidersOut } from '../game/state';
import { watchFull } from '../game/descend';
import { elderOf, fullName, roomOpen } from '../game/named';
import type { GameState } from '../game/state';
import { TUNING, TUNING as T } from '../game/tuning';
import { ratio, stepSpeed, tiers } from '../game/shaman';
import { $, html, setDisabled, setText, syncList } from './dom';
import { formatNumber } from './format';
import { stepPicker, stepSize } from './step';
import { setParts } from './rich';
import { digLine } from './room-lines';
import { fillWorkshop, workshopBox, workshopLine } from './workshop-view';
import { craftRate } from '../game/craft';
import { kogoatActive, kogoatBuried, kogoatRoomBonus, pilePaces } from '../game/kogoat';
import { setSnailReserve, snailCap, snailFloor, snailsActive, snailsHeld, snailsIn, snailsOff } from '../game/snails';
import { buildRoom, changeBlocked, swapRoom, tradeOf, tradeRate } from '../game/room-actions';

const MAKES: Partial<Record<string, ResourceId>> = { fields: 'greens', pens: 'meat', grove: 'wood', quarry: 'stone' };
const SNAIL_FOLD_KEY = 'idle-hoard.snails-folded';

/** "a, b and c". */
function joinList(xs: string[]): string {
  return xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

const UNIT: Record<string, string> = { research: 'research', explore: 'exploring', refine: 'worth refined' };

export class RoomsView {
  private list = $('#rooms');
  private pop = $('#pop-line');
  private lightLine = $('#light-line');
  private newcomer = $<HTMLSelectElement>('#newcomer');
  private optionsKey = '';
  private snailBox = $('#snail-box');
  private snailLine = $('#snail-line');
  private snailHeld = $('#snail-held');
  private snailWhere = $('#snail-where');
  private snailFold = $<HTMLButtonElement>('#snail-fold');
  private snailFolded = false;
  private snailReserve = $<HTMLSelectElement>('#snail-reserve');
  private slotBox = $('#slot-box');
  private slotLine = $('#slot-line');
  private slotFrom = $<HTMLSelectElement>('#slot-from');
  private slotTo = $<HTMLSelectElement>('#slot-to');
  private slotGo = $<HTMLButtonElement>('#slot-go');
  private slotNote = $('#slot-note');
  private slotKey = '';

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {
    stepPicker($('.tab-panel[data-tab="rooms"] .step'));
    this.newcomer.addEventListener('change', () => {
      this.getState().newcomer = this.newcomer.value;
      this.onChange();
    });
    const S = TUNING.snails;
    for (let i = 0; i * S.reserveStep <= S.reserveMax + 1e-9; i++) {
      const v = Math.round(i * S.reserveStep * 100);
      this.snailReserve.appendChild(
        Object.assign(document.createElement('option'), { value: String(v), textContent: v >= 100 ? 'off (100%)' : `${v}%` }),
      );
    }
    try {
      this.snailFolded = localStorage.getItem(SNAIL_FOLD_KEY) === '1';
    } catch {
      /* no storage */
    }
    this.foldSnails();
    this.snailFold.addEventListener('click', () => {
      this.snailFolded = !this.snailFolded;
      try {
        localStorage.setItem(SNAIL_FOLD_KEY, this.snailFolded ? '1' : '0');
      } catch {
        /* no storage */
      }
      this.foldSnails();
    });
    this.snailReserve.addEventListener('change', () => {
      setSnailReserve(this.getState(), Number(this.snailReserve.value) / 100);
      this.onChange();
    });
    this.slotFrom.addEventListener('change', () => this.onChange());
    this.slotTo.addEventListener('change', () => this.onChange());
    this.slotGo.addEventListener('click', () => {
      const s = this.getState();
      const from = this.slotFrom.value;
      const to = this.slotTo.value;
      const t = s.lastTick;
      const line = from === 'free' ? buildRoom(s, to, t) : swapRoom(s, from, to, t);
      if (line) {
        addChronicle(s, t, line);
        this.onChange();
      }
    });
  }

  update() {
    const s = this.getState();
    // the same order as the scene: the lair, the den, the work rooms, then the lab, the shaman circle and the workshop; each subroom right under its parent
    const order = ['lair', 'den', ...slotRooms(s).map((r) => r.id), 'lab', 'shrine', 'crafter'].flatMap((id) => [
      id,
      ...subRooms(s)
        .filter((r) => parentOf(s, r.id) === id)
        .map((r) => r.id),
    ]);
    const open = ROOMS.filter((r) => roomOpen(s, r.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const away = onDiscoveries(s) + raidersOut(s);
    setText(
      this.pop,
      `${formatNumber(population(s))} kobolds, ${formatNumber(beds(s))} beds. ${s.idle ? `${formatNumber(s.idle)} idle. ` : ''}${away ? `${formatNumber(away)} out at discoveries or raiding. ` : ''}${s.eggs ? `${formatNumber(s.eggs)} egg${s.eggs === 1 ? '' : 's'} waiting for a bed (the den keeps up to ${formatNumber(eggCap(s))} warm). ` : ''}`,
    );
    this.light(s);
    const key = open.map((r) => r.id).join();
    if (key !== this.optionsKey) {
      this.optionsKey = key;
      const opts: [string, string][] = [['auto', 'Where needed'], ['idle', 'Idle'], ...open.map((r): [string, string] => [r.id, r.name])];
      this.newcomer.replaceChildren(...opts.map(([v, t]) => Object.assign(document.createElement('option'), { value: v, textContent: t })));
    }
    if (this.newcomer.value !== s.newcomer) this.newcomer.value = s.newcomer;
    this.snails(s, open);
    this.slots(s);
    syncList(
      this.list,
      open,
      (r) => r.id,
      (r) => this.row(r),
      (el, r) => this.fill(el, r),
    );
  }

  /** The Depths: lantern oil, how much of the work is lit, and the sunless sea. */
  private light(s: GameState) {
    const on = depthOf(s) > 0;
    this.lightLine.hidden = !on;
    if (!on) return;
    const need = oilNeed(s);
    const made = oilMade(s);
    const lit = litShare(s);
    const net = made - need;
    let t = `Lantern oil: ${formatNumber(s.oil)}/${formatNumber(TUNING.depths.oilCap)}, ${formatNumber(made)} rendered and ${formatNumber(need)} burned an hour.`;
    if (s.oil > 1e-6 && net < 0) t += ` It runs out in ${formatNumber(Math.ceil(s.oil / -net))} h.`;
    if (lit < 1) t += ` Only ${Math.round(lit * 100)}% of the work is lit; the rest goes at half pace. Put more herders on the grubs.`;
    if (flooded(s))
      t += ` The sunless sea is getting in: every room but the pumps works at ${Math.round(TUNING.depths.flooded * 100)}% until ${TUNING.depths.pumpers} pumpers work the pumps.`;
    const n = noise(s);
    t += ` The warren is ${noiseWord(n)} (noise ${n.toFixed(2)}): something comes up out of the dark about every ${formatNumber(raidEvery(s))} h.`;
    if (s.deepRaid.at > 0) {
      const now = s.lastTick;
      const home = homeDefence(s, now);
      const h = Math.max(0, (s.deepRaid.at - now) / 3_600_000);
      const need = defenceNeeded(s);
      const away = home.watch + home.idle;
      const have = (n: number) => `${formatNumber(Math.floor(n))}${n < need ? ' (not enough)' : ''}`;
      const short = guardsShort(s, now, need);
      t += ` The next is in about ${h < 1 ? 'under an hour' : `${formatNumber(Math.ceil(h))} h`}. Defence needed: ${formatNumber(Math.ceil(need))}${s.deepRaid.warned ? '' : ', if the warren gets no louder; it is settled when the drums sound'}. Defence you have: ${have(away + home.dragonHome)} with the dragon home and rested, ${have(away)} without it (Watch ${formatNumber(home.watch)}, idle ${formatNumber(home.idle)}).${short ? ` ${formatNumber(short)} more on the Watch would hold it without the dragon.` : ''}`;
    }
    setText(this.lightLine, t);
  }

  /** Hidden, the snail box shows only the reserve. */
  private foldSnails() {
    this.snailBox.classList.toggle('folded', this.snailFolded);
    this.snailFold.textContent = this.snailFolded ? '+' : '−';
    this.snailFold.title = this.snailFolded ? 'Show the snails' : 'Hide the snails';
    this.snailFold.setAttribute('aria-expanded', String(!this.snailFolded));
  }

  /** The snail box: how many, which rooms they're growing, and the reserve, the one thing about them the player controls. */
  private snails(s: GameState, open: RoomDef[]) {
    const on = snailsActive(s);
    this.snailBox.hidden = !on;
    if (!on) return;
    const v = String(Math.round(s.legacy.snails.reserve * 100));
    if (this.snailReserve.value !== v) this.snailReserve.value = v;
    if (this.snailFolded) return;
    const n = s.snails.n;
    const per = TUNING.snails.pacesPerHour;
    setText(
      this.snailLine,
      `${formatNumber(n)} of ${formatNumber(snailCap(s))} snails. They do not appear to be doing anything. Each one grows the room it sits in by ${formatNumber(per)} pace${per === 1 ? '' : 's'} an hour, at the room's dig cost, and every few hours they move to the smallest rooms.`,
    );
    const off = snailsOff(s);
    const held = snailsHeld(s);
    const rooms = open.filter((r) => snailsIn(s, r.id) > 0);
    const where = rooms.map((r, i) => {
      const k = snailsIn(s, r.id);
      const grow = off || held ? '' : `, +${formatNumber(k * per)} pace${k * per === 1 ? '' : 's'} an hour`;
      return i === 0
        ? `the ${r.name.toLowerCase()} (${k} snail${k === 1 ? '' : 's'}${grow})`
        : `the ${r.name.toLowerCase()} (${k}${grow ? `, +${formatNumber(k * per)}` : ''})`;
    });
    const stopped = off
      ? ' They have stopped: the reserve is off, so they never dig.'
      : held
        ? ' They have stopped: the warren is under the line.'
        : '';
    setText(this.snailWhere, `${where.length ? `In ${joinList(where)}.` : 'In no room right now.'}${stopped}`);
    const f = snailFloor(s);
    setText(
      this.snailHeld,
      off
        ? 'They will not touch any wood or stone. Nobody told them. They just know.'
        : `They will not touch the last ${formatNumber(f.wood)} wood or ${formatNumber(f.stone)} stone. Nobody told them. They just know.`,
    );
  }

  /** The room box: dig a new room, or swap a room for another kind. Hidden until there's a choice to make. */
  private slots(s: GameState) {
    const choices = roomChoices(s);
    const held = slotRooms(s);
    this.slotBox.hidden = choices.length === 0;
    if (this.slotBox.hidden) return;
    const from: [string, string][] = [
      ['free', 'A new room'] as [string, string],
      ...held.map((r): [string, string] => [r.id, `The ${r.name.toLowerCase()}`]),
    ];
    const to: [string, string][] = choices.map((r) => [r.id, r.name]);
    const key = `${from.map((x) => x[0]).join()}|${to.map((x) => x[0]).join()}`;
    if (key !== this.slotKey) {
      this.slotKey = key;
      const keepFrom = this.slotFrom.value;
      const keepTo = this.slotTo.value;
      this.slotFrom.replaceChildren(...from.map(([v, t]) => Object.assign(document.createElement('option'), { value: v, textContent: t })));
      this.slotTo.replaceChildren(...to.map(([v, t]) => Object.assign(document.createElement('option'), { value: v, textContent: t })));
      if (from.some((x) => x[0] === keepFrom)) this.slotFrom.value = keepFrom;
      if (to.some((x) => x[0] === keepTo)) this.slotTo.value = keepTo;
    }
    const extra = slotSources(s);
    const free = freeSlots(s);
    const deep = nextDepth(s);
    const shallow = `${slotCount(s)} sit near the surface${extra.length ? ` (${extra.join(' and ')} added ${extra.length === 1 ? 'one' : extra.length === 2 ? 'two' : extra.length})` : ''}`;
    setText(
      this.slotLine,
      `Work rooms: ${held.length}. ${shallow}; ${free > 0 ? `${free} more can be dug there` : `the next is dug ${deep} step${deep === 1 ? '' : 's'} deeper, in harder stone: its fit-out costs ×${+(T.slots.deepRefit ** deep).toFixed(2)} and digging it bigger ×${+(T.slots.deepDig ** deep).toFixed(2)}`}. Each kind of room can be held once.`,
    );
    const isFree = this.slotFrom.value === 'free';
    this.slotGo.textContent = isFree ? 'Build' : 'Swap';
    const blocked = changeBlocked(s, this.slotTo.value, isFree ? undefined : this.slotFrom.value);
    setDisabled(this.slotGo, !!blocked);
    const c = refitCost(s, !isFree);
    const def = roomDef(this.slotTo.value);
    setText(
      this.slotNote,
      `${def?.does ?? ''} ${isFree ? 'A new room' : 'A swapped room keeps its size and its kobolds, but any elder there goes back to the crowd. It'} costs ${formatNumber(c.wood)} wood and ${formatNumber(c.stone)} stone and starts work after ${refitWait()}.${blocked ? ` ${blocked}` : ''}`.trim(),
    );
  }

  private row(r: RoomDef): HTMLElement {
    const li = html(
      `<li class="room"><div class="row-main"><div class="room-head"><b></b><span class="goat"></span><span class="snail"></span><span class="count num"></span></div><div class="stats"></div><div class="desc note"></div><div class="dig"></div><div class="sub elder"></div><div class="sub-build"></div></div><div class="job-buttons"><div class="crew-buttons"><button type="button" class="small minus" aria-label="Take kobolds out">−</button><button type="button" class="small plus" aria-label="Put kobolds in">+</button></div></div></li>`,
    );
    li.classList.toggle('subroom', !!r.parent);
    li.querySelector('b')!.textContent = r.parent ? `↳ ${r.name}` : r.name;
    if (!r.parent && r.makes) {
      // the dig crew: kobolds who only dig, even with spots free
      const dig = html(
        `<div class="crew-buttons dig-buttons" title="Dig crew: kobolds here only dig the room bigger"><button type="button" class="small dig-minus" aria-label="Take diggers out">⛏−</button><button type="button" class="small dig-plus" aria-label="Put diggers in">⛏+</button></div>`,
      );
      li.querySelector('.job-buttons')!.appendChild(dig);
      dig.querySelector('.dig-minus')!.addEventListener('click', () => {
        if (assignDig(this.getState(), r.id, -stepSize())) this.onChange();
      });
      dig.querySelector('.dig-plus')!.addEventListener('click', () => {
        if (assignDig(this.getState(), r.id, stepSize())) this.onChange();
      });
    }
    li.querySelector('.sub-build')!.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-sub]')?.dataset.sub;
      if (!id) return;
      const s = this.getState();
      const line = buildSubroom(s, id, s.lastTick);
      if (line) {
        addChronicle(s, s.lastTick, line);
        this.onChange();
      }
    });
    if (r.id === 'trading-post') {
      const row = html(
        `<div class="step-row trade"><select class="trade-from" aria-label="Sell"></select> <span class="desc">for</span> <select class="trade-to" aria-label="Buy"></select></div>`,
      );
      const opts = () =>
        TRADE_GOODS.map((g) =>
          Object.assign(document.createElement('option'), { value: g, textContent: g === 'wood' ? 'mushroom wood' : g }),
        );
      const from = row.querySelector<HTMLSelectElement>('.trade-from')!;
      const to = row.querySelector<HTMLSelectElement>('.trade-to')!;
      from.replaceChildren(...opts());
      to.replaceChildren(...opts());
      const change = () => {
        if (setTrade(this.getState(), from.value as ResourceId, to.value as ResourceId)) this.onChange();
      };
      from.addEventListener('change', change);
      to.addEventListener('change', change);
      li.querySelector('.stats')!.after(row);
    }
    if (r.id === 'crafter') {
      li.classList.add('has-workshop');
      li.append(workshopBox(this.getState, this.onChange));
    }
    li.querySelector('.row-main')!.setAttribute('title', r.description);
    li.querySelector('.minus')!.addEventListener('click', () => {
      if (assign(this.getState(), r.id, -stepSize())) this.onChange();
    });
    li.querySelector('.plus')!.addEventListener('click', () => {
      if (assign(this.getState(), r.id, stepSize())) this.onChange();
    });
    return li;
  }

  private fill(li: HTMLElement, r: RoomDef) {
    const s = this.getState();
    // a subroom shows the most it can work: its spots, or its cap if that's lower
    const f = r.parent ? Math.min(fits(s, r.id), crewCap(s, r.id)) : fits(s, r.id);
    const size = roomSize(s, r.id);
    const sp = spare(s, r.id);
    const wait = waitingIn(s, r.id);
    setText(
      li.querySelector('.count')!,
      `${r.makes ? `${formatNumber(working(s, r.id))} / ${formatNumber(f)} working` : `${formatNumber(size)} paces`}${sp ? ` · ${formatNumber(sp)} digging` : ''}${wait ? ` · ${formatNumber(wait)} waiting` : ''}`,
    );
    const stats: [string, string][] = [];
    let note = '';
    const res = MAKES[kindOf(r.id)];
    const fed = kindOf(r.id) === 'fields' ? 1 : food(s).factor;
    const goat = li.querySelector('.goat') as HTMLElement;
    const bonus = kogoatRoomBonus(s, r.id);
    const goatHere = bonus > 0 || (r.id === 'lair' && kogoatActive(s) && kogoatBuried(s));
    setParts(goat, goatHere ? [{ icon: 'kogoat' }] : []);
    goat.title =
      bonus > 0
        ? `The Kogoat is here: this room works ${Math.round(bonus * 100)}% better.`
        : goatHere
          ? 'The Kogoat is buried in its pile.'
          : '';
    const sn = snailsIn(s, r.id);
    const snail = li.querySelector('.snail') as HTMLElement;
    setParts(snail, sn ? [{ icon: 'snail' }, { num: String(sn) }] : []);
    snail.title = sn ? `${sn} snail${sn === 1 ? '' : 's'} here.` : '';
    if (r.id === 'lair') {
      stats.push([formatNumber(s.dragon.size), 'dragon'], [formatNumber(hoardPaces(s)), 'hoard'], [formatNumber(lairFree(s)), 'free']);
      const pile = pilePaces(s);
      if (pile >= 0.01) note = `The Kogoat's pile takes ${formatNumber(pile)} paces in a corner. It is not part of the hoard.`;
    } else if (r.id === 'den') {
      stats.push([formatNumber(beds(s)), 'beds']);
      const next = toNext(s, r.id, size);
      if (next !== null) stats.push([formatNumber(next), 'paces to next bed']);
    } else {
      if (res) {
        stats.push(
          [formatNumber(roomOutput(s, r.id) * fed), `${res} / h`],
          [`${formatNumber(s.res[res])}/${formatNumber(capacity(s, res))}`, 'stored'],
        );
        if (kindOf(r.id) === 'fields' && s.legacy.committed > 0) {
          const stay = (s.crews[r.id] ?? 0) - fieldsFree(s, r.id);
          note = `${formatNumber(s.legacy.committed)} kobolds committed to the grand work eat from these fields until the send-off. ${stay > 0 ? `${formatNumber(stay)} of the crowd here must stay to feed everyone, and the room can't be swapped.` : "The room can't be swapped until the send-off."}`;
        }
        if (kindOf(r.id) === 'pens' && working(s, r.id))
          note = r.noGreens
            ? 'The frogs catch their own flies: they eat no greens.'
            : `The grubs eat ${formatNumber(working(s, r.id) * TUNING.pensGreensPerHerder)} greens an hour.`;
        if (r.also && working(s, r.id))
          note =
            `${note} Also ${formatNumber(working(s, r.id) * r.also.rate * roomMult(s, r.id) * fed)} ${r.also.res === 'wood' ? 'mushroom wood' : r.also.res} an hour.`.trim();
      } else if (r.id === 'shrine') {
        const steps = tiers(s);
        const work = roomOutput(s, r.id) * fed;
        const k = ratio(s);
        const fmt = (x: number) => (Math.round(x * 10) / 10).toLocaleString('en-US');
        for (const [from] of steps) stats.push([fmt(work * stepSpeed(from)), `${from} / h`]);
        note = steps.length
          ? `${fmt(k)} of a metal make 1 of the next (+${Math.round((10 / k - 1) * 100)}% worth). Time is split across the steps; higher metals go slower.`
          : 'Research the kobold shaman to teach them to turn copper into silver.';
      } else if (r.makes === 'effect') {
        const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
        const bonus: Record<string, [number, string]> = {
          kitchen: [kitchenCut(s), 'greens saved'],
          nursery: [nurseryBoost(s), 'faster arrivals'],
          archive: [archiveBoost(s), 'faster research'],
          'dwarf-forge': [forgeSpeed(s), 'faster crafting'],
          'scrying-pool': [scryingBoost(s), 'more discoveries'],
          'war-camp': [warCampCut(s), 'sooner home from raids'],
          eyrie: [eyrieCut(s), 'sooner home from raids'],
        };
        const b = bonus[r.id];
        if (b) stats.push([pct(b[0]), b[1]]);
        const most = crewCap(s, r.id);
        if (Number.isFinite(most))
          note = crewFull(s, r.id)
            ? `Full: ${formatNumber(most)} ${r.worker}s is the most the ${r.name.toLowerCase()} takes, and the bonus stops there.`
            : `Takes at most ${formatNumber(most)} ${r.worker}s.`;
        if (subOutOfRoom(s, r.id))
          note = `Out of room: the ${bareRoom(roomDef(parentOf(s, r.id))!.name)} has no more spots. Dig it bigger to fit more ${r.worker}s.`;
        if (r.id === 'brood') {
          const every = arrivalSeconds(s);
          stats.push([Number.isFinite(every) ? formatNumber((24 * 3600) / every) : '0', 'hatching a day']);
          if (!Number.isFinite(every))
            note = working(s, r.id)
              ? 'Nothing hatches while the food only just covers everyone.'
              : 'Put brood-keepers here: nobody wanders into the Depths.';
        }
        if (r.id === 'dwarf-forge') stats.push([pct(forgeIronCut(s)), 'less iron for gear']);
        if (r.id === 'watch') {
          const home = homeDefence(s, s.lastTick);
          stats.push([formatNumber(home.watch), 'might at home']);
          note = home.guards
            ? `${formatNumber(countGear(home.guardGear))} of ${formatNumber(home.guards)} guards have gear${countGear(home.guardGear) ? ` (${gearList(home.guardGear)})` : ''}. Their gear stays here when the dragon raids. ${strengthWords(s, { n: home.guards, gear: home.guardGear, trained: home.guardTrained }, { one: 'One guard', best: 'The best guard' }, true)}${watchFull(s) ? ' At full strength: half the losses on the stair down.' : ''}`
            : 'Put guards here: they hold the warren while the dragon is out.';
        }
      } else if (r.makes === 'craft') {
        stats.push([formatNumber(craftRate(s) * fed), 'work / h']);
        note = workshopLine(s);
        fillWorkshop(li.querySelector<HTMLElement>('.workshop')!, s);
      } else if (r.makes === 'trade') {
        const { from, to } = tradeOf(s);
        stats.push([formatNumber(tradeRate(s) * fed), `${to} / h`]);
        note = `Each one costs ${T.newRooms.trade.ratio} ${from}.`;
        const row = li.querySelector('.trade');
        const f = row?.querySelector<HTMLSelectElement>('.trade-from');
        const t = row?.querySelector<HTMLSelectElement>('.trade-to');
        if (f && f.value !== from) f.value = from;
        if (t && t.value !== to) t.value = to;
      } else if (r.makes === 'train') {
        stats.push([formatNumber(Math.floor(s.trained)), 'trained']);
        note = `Every trainer who spends a day here fights ×${T.combat.trained} as hard on raids, with or without kit.`;
      } else if (r.makes) stats.push([formatNumber(roomOutput(s, r.id) * fed), `${UNIT[r.makes] ?? ''} / h`]);
      const refit = s.rooms[r.id]?.refit;
      if (refit)
        note = `Being fitted out: ready in ${formatNumber(Math.max(1, Math.ceil((refit - s.lastTick) / 3_600_000)))} h. The kobolds here wait.`;
      if (r.parent) {
        // a subroom has no size of its own: it works in its parent's spots, and takes them first
        const p = roomDef(parentOf(s, r.id))!;
        stats.push([formatNumber(fits(s, r.id)), `spots in the ${bareRoom(p.name)}`]);
        if (!note && r.makes === 'train')
          note = `Every trainer who spends a day here fights ×${T.combat.trained} as hard on raids, with or without kit.`;
        if (refit)
          note = `Being fitted out: ready in ${formatNumber(Math.max(1, Math.ceil((refit - s.lastTick) / 3_600_000)))} h. The kobolds here wait. Work in the ${bareRoom(p.name)} goes on.`;
      } else {
        const next = toNext(s, r.id, size);
        stats.push([formatNumber(size), next === null ? 'paces' : `paces, +1 at ${formatNumber(size + next)}`]);
      }
    }
    setStats(li.querySelector('.stats')!, stats);
    setText(li.querySelector('.note')!, note);
    const crew = s.crews[digKey(r.id)] ?? 0;
    setParts(li.querySelector<HTMLElement>('.dig')!, digLine(s, r.id, size, sp));
    const e = elderOf(s, r.id);
    setText(li.querySelector('.elder')!, e ? `Elder: ${fullName(e)}` : '');
    setDisabled(li.querySelector('.minus')!, (s.crews[r.id] ?? 0) < 1);
    setDisabled(li.querySelector('.plus')!, s.idle < 1 || crewFull(s, r.id) || subOutOfRoom(s, r.id));
    const dm = li.querySelector<HTMLButtonElement>('.dig-minus');
    if (dm) {
      setDisabled(dm, crew < 1);
      setDisabled(li.querySelector<HTMLButtonElement>('.dig-plus')!, s.idle < 1 || !hasDigCrew(s, r.id));
    }
    this.subBuild(li, r, s);
  }

  /** On a parent's card: the subrooms it could hold, each with a build button. */
  private subBuild(li: HTMLElement, r: RoomDef, s: GameState) {
    const el = li.querySelector<HTMLElement>('.sub-build')!;
    const choices = r.parent ? [] : subChoices(s, r.id);
    const later = r.parent ? [] : subsWaitingForSize(s, r.id);
    const c = subCost();
    const key = `${choices.map((x) => `${x.id}${subBlocked(s, x.id) ? 0 : 1}`).join()}|${later.map((x) => x.id).join()}`;
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    el.replaceChildren(
      ...choices.map((x) => {
        const why = subBlocked(s, x.id);
        const b = html('<div class="sub-offer note"><button type="button" class="small sub-btn"></button> <span></span></div>');
        const btn = b.querySelector('button')!;
        btn.dataset.sub = x.id;
        btn.textContent = `Build ${aOrAn(x.name.toLowerCase())}`;
        b.querySelector('span')!.textContent =
          `${x.does ?? ''} Sits in this room, takes no slot, uses some of its spots. ${formatNumber(c.wood)} wood and ${formatNumber(c.stone)} stone, ready in ${refitWait()}.${why ? ` ${why}` : ''}`;
        setDisabled(b.querySelector('button')!, !!why);
        return b;
      }),
      // subrooms that only wait for this room to be dug bigger (T, 9 Dec)
      ...later.map((x) => {
        const b = html('<div class="sub-offer note"></div>');
        b.textContent = `${x.name}: opens once this room fits ${x.needs?.parentSpots ?? 0} workers (${formatNumber(rawFits(s, r.id))} now). ${x.does ?? ''}`;
        return b;
      }),
    );
  }
}

/** Value-and-label pairs in fixed cells, reusing the spans so nothing jumps. */
function setStats(el: Element, stats: [string, string][]) {
  while (el.children.length > stats.length) el.lastElementChild!.remove();
  while (el.children.length < stats.length)
    el.appendChild(html('<span class="stat"><span class="v num"></span><span class="k"></span></span>'));
  stats.forEach(([v, k], i) => {
    const cell = el.children[i];
    if (!cell) return;
    setText(cell.querySelector('.v')!, v);
    setText(cell.querySelector('.k')!, k);
  });
}

/** Paces left to dig before the next bed or worker fits, or null. */
function toNext(s: GameState, room: string, size: number): number | null {
  const at = nextSpotAt(s, room);
  return at === null ? null : Math.ceil(Math.max(0, at - size) - 1e-9);
}
