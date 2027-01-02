// The Dragon tab: what it needs, and raids. Before a raid goes, every place
// shows the odds and the likely losses for the kobolds you'd send.

import { eggRoom } from '../game/eggs';
import { roomFor } from '../game/rooms';
import { gameNow } from '../game/clock';
import { GEMS, METALS, resourceDef, type TargetDef, TARGETS } from '../game/data';
import { depthOf } from '../game/state';
import { growBoost, hoardWanted, isAdult, isJewelled, jewels, look, meatGrowing, meatNeed, seasonCost, seasoningNow } from '../game/dragon';
import { prideFor } from '../game/ages';
import { kindOfDragon, statLine } from '../game/kinds';
import { adultGrow, garnishOn, garnishPerDay, growRate } from '../game/dragon-step';
import { unlocked } from '../game/research';
import { DRAGON_FORMS, formName } from '../game/forms';
import type { GameState, Seasoning } from '../game/state';
import { pilePaces } from '../game/kogoat';
import { food, hoardPaces, hoardValue, lairFree, lairUsable, roomOutput } from '../game/economy';
import { formatHours } from '../game/format-time';
import {
  carryWeight,
  dragonCarry,
  foundPlaces,
  dragonPower,
  raidBlocked,
  raidOdds,
  raidPlaces,
  raidPower,
  raidsOpen,
  rebuildHours,
  sendRaid,
  targetLoot,
  targetPower,
  tripHours,
  winsAt,
} from '../game/raids';
import { recipeKnown } from '../game/alloys';
import { raidDust } from '../game/craft';
import { TUNING } from '../game/tuning';
import { aOrAn } from '../game/words';
import { $, html, setDisabled, setHidden, setText, syncList } from './dom';
import { formatNumber } from './format';
import { gearWords, goingWords, lastRaidBox, oddsWords } from './raid-words';

export class DragonView {
  private facts = $('#dragon-facts');
  private line = $('#raid-line');
  private send = $('#raid-send');
  private count = $('#raid-n');
  private strength = $('#raid-strength');
  private list = $('#targets');
  private last = $('#last-raid');
  private seasonRow = $('#season-row');
  private season = $<HTMLSelectElement>('#seasoning');
  private garnishRow = $('#garnish-row');
  private garnish = $<HTMLInputElement>('#garnish');
  private garnishCost = $('#garnish-cost');
  private n = 0;

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {
    this.garnish.addEventListener('change', () => {
      this.getState().dragon.garnish = this.garnish.checked;
      this.onChange();
    });
    this.season.addEventListener('change', () => {
      this.getState().dragon.seasoning = this.season.value as Seasoning;
      this.onChange();
    });
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-raid]'))
      b.addEventListener('click', () => {
        this.n = Math.max(0, Math.min(this.getState().idle, this.n + Number(b.dataset.raid)));
        this.update(gameNow(this.getState()));
      });
  }

  update(now: number) {
    const s = this.getState();
    const d = s.dragon;
    const facts: string[] = [];
    if (!d.hatched)
      facts.push(
        `Still an egg. It hatches once the hoard is worth ${formatNumber(TUNING.hatchWorth)} (${formatNumber(hoardValue(s))} now).`,
      );
    else {
      const form = formName(s, isJewelled(s));
      facts.push(
        `${look(d.size).name}${form ? ` (${form})` : ''}, ${formatNumber(d.size)} cubic paces. It grows ${formatNumber(growRate(s))} paces an hour while it's happy.`,
      );
      const kind = kindOfDragon(s);
      if (kind) facts.push(`It hatched as ${aOrAn(kind.name)}. ${statLine(kind)}`);
      if (d.form) facts.push(`${DRAGON_FORMS[d.form].name}: ${DRAGON_FORMS[d.form].text}`);
      if (isAdult(s)) {
        const used = seasoningNow(s);
        const how =
          used === 'none'
            ? `plain meat, so it grows at ${Math.round(TUNING.adultSlow * 100)}% speed`
            : `meat seasoned with ${used}, so it grows ×${adultGrow(s)}${used !== d.seasoning ? ` (out of ${d.seasoning}, so the kobolds use ${used})` : ''}`;
        facts.push(
          `Adult: it's eating ${how}.${unlocked(s, 'seasoning') ? '' : ' Spiced meat (research) lets the kobolds season it with metal.'}`,
        );
      }
      const set = jewels(s);
      if (garnishOn(s) || set.length) {
        const eaten = GEMS.filter((g) => (d.eaten[g.id] ?? 0) > 0).map(
          (g) => `${g.name.toLowerCase()} ${Math.min(d.eaten[g.id] ?? 0, TUNING.jewelEaten)}/${TUNING.jewelEaten}`,
        );
        facts.push(
          `Hide: ${set.length} jewel${set.length === 1 ? '' : 's'} (+${Math.round(set.length * TUNING.jewelShine * 100)}% shine)${isJewelled(s) ? ', so it is jewelled: gems turn up half again as often' : `, jewelled at ${TUNING.jewelledAt}`}. Ten of a kind set a jewel.${eaten.length ? ` Eaten: ${eaten.join(', ')}.` : ''}`,
        );
      }
      const boost = growBoost(s);
      facts.push(
        `Meat: it eats ${formatNumber(meatGrowing(s))} an hour while it grows${boost > 1 + 1e-9 ? ` (its growth boosts, ×${+boost.toFixed(2)}, make it hungrier too)` : ''}, and ${formatNumber(meatNeed(s))} while the hoard or the lair holds it back. A hungry dragon doesn't grow and won't raid. The pens make ${formatNumber(roomOutput(s, roomFor(s, 'pens')) * food(s).factor)}, and ${formatNumber(s.res.meat)} is in store.`,
      );
      facts.push(
        `Hoard: it wants ${formatNumber(hoardWanted(s))} worth to keep growing, and the hoard is worth ${formatNumber(hoardValue(s))}.`,
      );
      facts.push(
        `Lair: ${formatNumber(lairUsable(s))} paces to share${pilePaces(s) >= 0.01 ? ` (after the ${formatNumber(pilePaces(s))} paces of the Kogoat's pile, which is its own)` : ''}. The hoard takes ${formatNumber(hoardPaces(s))}, the dragon ${formatNumber(d.size)}, and ${formatNumber(lairFree(s))} are free. New metal can't go on the hoard once it's full; refining copper into silver frees nine tenths of its room.`,
      );
      facts.push(
        `Might on a raid: ${formatNumber(dragonPower(s))} on its own, before boosts. It carries ${formatNumber(d.size * dragonCarry(s))} weight of loot home.`,
      );
    }
    this.seasoning(s);
    this.garnishing(s);
    syncList(
      this.facts,
      facts,
      (_f) => String(facts.indexOf(_f)),
      () => document.createElement('li'),
      (el, f) => setText(el, f),
    );
    const open = raidsOpen(s);
    setHidden(this.send, !open);
    this.n = Math.min(this.n, s.idle);
    setText(this.count, String(this.n));
    if (!open)
      setText(
        this.line,
        d.hatched
          ? `Once the dragon reaches ${TUNING.raidSize} paces it can raid the settlements above (${formatNumber(d.size)} now).`
          : 'The egg has to hatch first.',
      );
    else if (d.raid)
      setText(
        this.line,
        `Away raiding, back in ${formatHours((d.raid.until - now) / 1000)} with ${d.raid.sent} kobold${d.raid.sent === 1 ? '' : 's'}.`,
      );
    else if (now < d.restUntil) setText(this.line, `Resting for another ${formatHours((d.restUntil - now) / 1000)}.`);
    else
      setText(
        this.line,
        `Kobolds who go along come from Idle (${formatNumber(s.idle)} idle) and add power, more with war gear (${gearWords(s)}). Some may not come back.${depthOf(s) ? " Down here the dragon raids deep places: its own depth's and those above it in this band." : foundPlaces(s).length < TARGETS.length ? ' There are more places out there. Word of them will come as the warren grows stronger, or with what a raid brings home.' : ''}`,
      );
    this.showStrength(s, open);
    lastRaidBox(this.last, d.lastRaid, now);
    syncList(
      this.list,
      open ? raidPlaces(s) : [],
      (t) => t.id,
      (t) => this.row(t),
      (el, t) => this.fill(el, t, now),
    );
  }

  /** What one of the kobolds going is worth, and what the band wears. */
  private showStrength(s: GameState, open: boolean) {
    const n = this.n;
    setHidden(this.strength, !open || !n);
    if (!open || !n) return;
    setText(this.strength, goingWords(s, n));
  }

  /** The garnish switch, once Jewelled feasts is done. */
  private garnishing(s: GameState) {
    const open = unlocked(s, 'garnish');
    setHidden(this.garnishRow, !open);
    if (!open) return;
    this.garnish.checked = s.dragon.garnish;
    setText(this.garnishCost, `(${formatNumber(garnishPerDay(s))} gems a day, cheapest kinds not yet in its hide first)`);
  }

  /** The seasoning picker, once Spiced meat is done. */
  private seasoning(s: GameState) {
    const open = unlocked(s, 'seasoning');
    setHidden(this.seasonRow, !open);
    if (!open) return;
    const opts: [Seasoning, string][] = [['none', `Plain meat (×${TUNING.adultSlow} growth past Adult)`]];
    for (const m of METALS)
      opts.push([m, `${resourceDef(m).name} (×${TUNING.seasonGrow[m]}, ${formatNumber(seasonCost(s, m) * 24)} a day)`]);
    const key = opts.map((o) => o[1]).join('|');
    if (this.season.dataset.key !== key && document.activeElement !== this.season) {
      this.season.dataset.key = key;
      this.season.replaceChildren(
        ...opts.map(([v, label]) => {
          const o = document.createElement('option');
          o.value = v;
          o.textContent = label;
          return o;
        }),
      );
    }
    if (this.season.value !== s.dragon.seasoning && document.activeElement !== this.season) this.season.value = s.dragon.seasoning;
  }

  private row(t: TargetDef): HTMLElement {
    const li = html(
      `<li><div class="row-main"><div><b></b></div><div class="desc loot"></div><div class="sub odds"></div></div><button type="button" class="small go">Raid</button></li>`,
    );
    li.querySelector('b')!.textContent = t.name;
    li.querySelector('.go')!.addEventListener('click', () => {
      if (sendRaid(this.getState(), t.id, this.n, gameNow(this.getState()))) {
        this.n = 0;
        this.onChange();
      }
    });
    return li;
  }

  private fill(li: HTMLElement, t: TargetDef, now: number) {
    const s = this.getState();
    const o = raidOdds(s, t, this.n);
    const blocked = raidBlocked(s, t, now);
    const w = winsAt(s, t.id);
    const pride = prideFor(s, t);
    const dust = raidDust(s, t);
    const A = TUNING.alloys;
    const loot = Object.entries(targetLoot(s, t))
      .map(([k, n]) => `${formatNumber(n ?? 0)} ${LOOT_WORDS[k] ?? k}`)
      .join(', ');
    setText(
      li.querySelector('.loot')!,
      `${loot}${dust ? `, and ${dust} dust for ${A.winPinches * A.setsPerPinch} sets` : ''}.${t.id === A.mithrilFrom && !recipeKnown(s, 'mithril') ? ' Beating it teaches the kobolds to make mithril.' : ''}${pride ? ` Beating it earns ${pride} pride.` : ''} ${formatHours(tripHours(s, t) * 3600)} there and back; ${formatHours(rebuildHours(s, t) * 3600)} to rebuild after.${w ? ` Beaten ${w} time${w === 1 ? '' : 's'} this run: richer and better guarded each time.` : ''}`,
    );
    const def = targetPower(s, t);
    const hurt = o.worst === 'rout' ? ' If it goes badly the dragon will be hurt.' : '';
    const W = TUNING.combat.weight;
    const L = targetLoot(s, t);
    const DP = TUNING.depths;
    const weight =
      ((L.copper ?? 0) + (L.silver ?? 0) + (L.gold ?? 0) + (L.platinum ?? 0)) * W.coin +
      (L.iron ?? 0) * W.iron +
      ((L.greens ?? 0) + (L.wood ?? 0) + (L.oil ?? 0)) * DP.storeWeight +
      Math.min(L.eggs ?? 0, eggRoom(s)) * DP.eggWeight +
      (L.arms ?? 0) * DP.armsWeight;
    const lift = carryWeight(s, this.n, o.geared);
    const carry =
      weight > lift ? ` It can carry ${formatNumber(lift)} of the ${formatNumber(weight)} weight of loot; the best is taken first.` : '';
    const dragonPart = raidPower(s, 0);
    const split = `Defences: ${formatNumber(def)} vs ${formatNumber(o.power)} (dragon ${formatNumber(dragonPart)}, kobolds ${formatNumber(Math.max(0, o.power - dragonPart))}).`;
    setText(
      li.querySelector('.odds')!,
      blocked && !blocked.startsWith('The dragon')
        ? `Defences: ${formatNumber(def)}. ${blocked}`
        : `${split} ${oddsWords(o, this.n)}${hurt}${carry}`,
    );
    setDisabled(li.querySelector('.go')!, !!blocked);
  }
}

const LOOT_WORDS: Record<string, string> = {
  gems: 'worth of gems',
  wood: 'mushroom wood',
  oil: 'lantern oil',
  eggs: "kobold eggs (they hatch once there's a bed)",
  arms: 'sets of giant-forged arms (as good as adamantite)',
};
