// The Lineage tab: heirlooms and milestones, the challenge, the shop of ages
// (the Chieftain's boosts and a shelf for each age), the end-of-run rooms,
// starting a new warren, and the Line of past runs.

import { nth } from '../game/dice';
import {
  canJoin,
  childOf,
  lineageFor,
  eraName,
  fillSlots,
  furthestEra,
  joinNeedsPick,
  nextLineage,
  pastAncestors,
} from '../game/bloodline';
import {
  DRAGON_FORMS,
  JEWELLED,
  giftLine,
  giftName,
  giftRank,
  isGift,
  keepable,
  keepableAdapt,
  needsDrop,
  needsDropAdapt,
} from '../game/forms';
import { adaptLine, adaptName, adaptRank, goalDone, isAdaptation, siteDef, SITES, TRUE_FORMS, trueFormDef } from '../game/sites';
import {
  buyRank,
  commitCap,
  commitCost,
  commitToWork,
  challengeProgress,
  failChallenge,
  legacyCard,
  newRunsOpen,
  runGateText,
  siteOpen,
  spareGreens,
  spendablePoints,
} from '../game/legacy';
import type { MetalId } from '../game/data';
import { aOrAn } from '../game/words';
import { gameNow } from '../game/clock';
import { shine } from '../game/economy';
import { buyKind, buyShopItem, buyTrait, SHELVES, SHOP, shelvesShown, shopEarned, shopOwned, shopPrice } from '../game/shop';
import { TRAITS, traitLevel, traitPrice, traitsOpen } from '../game/traits';
import { deepestTier, KEYS, keysHeld } from '../game/research';
import {
  BOOSTS,
  CHALLENGES,
  eggRaid,
  eggShine,
  hasCrown,
  hasMilestone,
  heirloomName,
  heirloomTier,
  HEIRLOOMS,
  hatBeds,
  MILESTONES,
  notebookMishap,
  notebookResearch,
  pendingRank,
  rank,
  rankCost,
  scaleGrow,
  scaleMeat,
  type BoostId,
  RAIDLESS,
  UNSAFE_SITES,
} from '../game/heirlooms';
import { eraWork, progressOf, workDef, workDone, workNeeds, WORKS, worksOffered } from '../game/works';
import { keepsakeSlots, packable, togglePack } from '../game/keepsakes';
import { BURIALS, FORMS, agesEras, kogoatActive } from '../game/kogoat';
import { ODDITIES } from '../game/oddities';
import { addChronicle, type GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { crownGrow, crownHoard, crowns, kindMet, nextKinds, seasonOpen, wantsDragons, wonIn } from '../game/ages';
import { kogoatOfAges } from '../game/kogoat';
import { kindDef, KINDS, statLine } from '../game/kinds';
import { CONTESTS } from '../game/rivals';
import { adamantiteKnown, relicMight } from '../game/depths';
import { $, confirmTap, fillSelect, html, setDisabled, setHidden, setText, syncList } from './dom';
import { formatNumber } from './format';

const pct = (x: number) => `${Math.round(Math.abs(x - 1) * 100)}%`;

function heirloomBonus(s: GameState, id: string): string {
  switch (id) {
    case 'egg':
      return `Shine ×${+eggShine(s).toFixed(2)}, raids ${pct(eggRaid(s))} stronger.`;
    case 'notebook':
      return `Research ${pct(notebookResearch(s))} faster, ${pct(notebookMishap(s))} fewer lab mishaps.`;
    case 'scale':
      return `The dragon grows ${pct(scaleGrow(s))} faster and eats ${pct(scaleMeat(s))} less meat.`;
    case 'hat':
      return `${pct(hatBeds(s))} more beds, and kobolds arrive ${pct(hatBeds(s))} faster.`;
    default:
      return '';
  }
}

const TRACK_NAME: Record<string, string> = {
  raids: 'Raids (the egg)',
  research: 'Research (the notebook)',
  size: 'Dragon size (the scale)',
  challenges: 'Challenges (the hat)',
  crown: 'The crown',
};

/** The status line at the top of Lineage: the run, the era and site, records and what the line carries. */
export function lineageLine(s: GameState): string {
  const leg = s.legacy;
  const beasts = leg.bestiary.map((id) =>
    id === 'jewelled' ? JEWELLED.name : (DRAGON_FORMS[id as MetalId]?.name ?? trueFormDef(id)?.name ?? id),
  );
  const earned = leg.earned.map(traitName);
  const blood = Object.entries(leg.bloodline)
    .map(([g, r]) => (isGift(g) ? giftLine(g, r) : isAdaptation(g) ? adaptLine(g, r) : ''))
    .filter(Boolean);
  const site = siteDef(leg.site);
  return `Run ${leg.run}, ${eraName(leg.era, leg.gen, leg.site, leg.age)}${leg.age ? `, season ${leg.season}` : ''}, in ${site.name.toLowerCase()}${s.legacy.depth ? `, depth ${s.legacy.depth}` : ''}.${site.goal ? ` Goal: ${site.goal}${goalDone(s) ? ' Done.' : ''}` : ''} The biggest dragon so far was ${formatNumber(leg.record)} paces. Shine on the hoard: ×${+shine(s).toFixed(2)}.${beasts.length ? ` Bestiary: ${beasts.join(', ')}.` : ''}${keysHeld(s) ? ` Keys to deep kobold knowledge: ${keysHeld(s)} of ${KEYS.length}, research open to tier ${deepestTier(s)}.` : ''}${blood.length ? ` The line carries ${blood.join('; ')}.` : ''}${
    WORKS.some((w) => workDone(s, w.id))
      ? ` Grand works finished: ${WORKS.filter((w) => workDone(s, w.id))
          .map((w) => w.name.toLowerCase())
          .join(', ')}.`
      : ''
  }${earned.length ? ` Earned this run: ${earned.join(', ')}.` : ''}`;
}

/** The heirloom rows: held ones, ones won for the next warren, the crown and the deep relics. */
export function heirloomRows(s: GameState): { id: string; name: string; text: string }[] {
  const leg = s.legacy;
  const held = HEIRLOOMS.filter((h) => heirloomTier(s, h.id) > 0);
  const rows: { id: string; name: string; text: string }[] = held.map((h) => ({
    id: h.id,
    name: heirloomName(s, h.id),
    text: `${h.lines[heirloomTier(s, h.id) - 1]} ${heirloomBonus(s, h.id)}`,
  }));
  if (hasCrown(s))
    rows.push({
      id: 'crown',
      name: "The old king's crown",
      text: `Far too small. Every heirloom's bonus is ${Math.round(TUNING.legacy.crown * 100)}% bigger.`,
    });
  // won this run: they go with the kobold who carries the egg to the next warren
  for (const h of HEIRLOOMS)
    if (heirloomTier(s, h.id, true) > heirloomTier(s, h.id))
      rows.push({
        id: `${h.id}-next`,
        name: `${heirloomName(s, h.id, true)}, from the next warren`,
        text: heirloomTier(s, h.id)
          ? 'Won this run. It takes its new colour when the egg goes to a new warren.'
          : 'Won this run. It works from the next warren on.',
      });
  if (hasCrown(s, true) && !hasCrown(s))
    rows.push({
      id: 'crown-next',
      name: "The old king's crown, from the next warren",
      text: 'Won this run. It works from the next warren on.',
    });
  if (leg.relics.length)
    rows.push({
      id: 'relics',
      name: `Deep relics, ${leg.relics.length}`,
      text: `One for each depth any warren has finished (${leg.relics.join(', ')}). Every line's kobolds fight ×${+relicMight(s).toFixed(2)} as hard.${adamantiteKnown(s) ? ' One of them taught the kobolds to make adamantite.' : ''}`,
    });
  const won = crowns(s);
  if (won)
    rows.push({
      id: 'dragon-crowns',
      name: `Dragon crowns, ${won}`,
      text: `One for each season of the Age of Dragons won. Every dragon wants ${pct(crownHoard(s))} less hoard and grows ${pct(crownGrow(s))} faster, for no more meat.`,
    });
  if (!rows.length) rows.push({ id: 'none', name: 'None yet', text: 'Beat the village to bring back the egg the villagers stole.' });
  return rows;
}

export class LineageView {
  private line = $('#lineage-line');
  private heirlooms = $('#heirlooms');
  private chBox = $('#challenge-box');
  private milestones = $('#milestones');
  private msSummary = $('#milestones-summary');
  private cesrium = $('#cesrium-amount');
  private points = $('#points-line');
  private boosts = $('#boosts');
  private end = $('#rooms-end');
  private gate = $('#run-gate');
  private shelves = $('#shelves');
  private card = $('#legacy-card');
  private pickId = '';
  private board = $('#challenge-board');
  private chList = $('#challenge-list');
  private pickText = $('#challenge-pick-text');
  private keepBox = $('#keepsake-box');
  private keepLine = $('#keepsake-line');
  private keepPick = $('#keepsake-pick');
  private lineBox = $('#line-box');
  private bloodBox = $('#blood-box');
  private ancestorBox = $('#ancestor-box');
  private ancestorPick = $<HTMLSelectElement>('#ancestor-pick');
  private ancestorText = $('#ancestor-text');
  private joinRow = $('#join-row');
  private joinPick = $<HTMLSelectElement>('#join-pick');
  private joinSlots = $('#join-slots');
  private joinSlotsText = $('#join-slots-text');
  private joinTraits = $('#join-traits');
  private agesRow = $('#ages-row');
  private agesPick = $<HTMLSelectElement>('#ages-pick');
  private bloodPass = $('#blood-pass');
  private giftKeep = $<HTMLSelectElement>('#gift-keep');
  private giftDropRow = $('#gift-drop-row');
  private giftDrop = $<HTMLSelectElement>('#gift-drop');
  private adaptRow = $('#adapt-row');
  private adaptKeep = $<HTMLSelectElement>('#adapt-keep');
  private adaptDropRow = $('#adapt-drop-row');
  private adaptDrop = $<HTMLSelectElement>('#adapt-drop');
  private siteBox = $('#site-box');
  private sitePick = $<HTMLSelectElement>('#site-pick');
  private siteText = $('#site-text');
  private ageBox = $('#age-box');
  private agePick = $<HTMLSelectElement>('#age-pick');
  private ageText = $('#age-text');
  private kindBox = $('#kind-box');
  private kindPick = $<HTMLSelectElement>('#kind-pick');
  private kindText = $('#kind-text');
  private lineList = $('#line');
  private workN = 0;
  private workBox = $('#work-box');
  private workTitle = $('#work-title');
  private workLine = $('#work-line');
  private workPickRow = $('#work-pick-row');
  private workPick = $<HTMLSelectElement>('#work-pick');
  private workBanners = $('#work-banners');
  private workNEl = $('#work-n');
  private workSend = $<HTMLButtonElement>('#work-send');

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
    private onNewRun: (challenge: string | null) => void,
  ) {
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-work]'))
      b.addEventListener('click', () => {
        this.workN = Math.max(
          0,
          Math.min(commitCap(this.getState(), this.chosenWork(this.getState())?.id), this.workN + Number(b.dataset.work)),
        );
        this.update();
      });
    this.workPick.addEventListener('change', () => this.update());
    this.workSend.addEventListener('click', () => {
      const s = this.getState();
      const w = this.chosenWork(s);
      if (!w || !this.workN || !confirmTap(this.workSend, `Tap again: ${this.workN} never come back`)) return;
      for (const l of commitToWork(s, w.id, this.workN)) addChronicle(s, gameNow(s), l);
      this.workN = 0;
      this.onChange();
    });
    $('#challenge-quit').addEventListener('click', () => {
      const s = this.getState();
      for (const l of failChallenge(s, 'the Chief gave it up.')) addChronicle(s, gameNow(this.getState()), l);
      this.onChange();
    });
    this.ancestorPick.addEventListener('change', () => {
      const leg = this.getState().legacy;
      leg.ancestor = Number(this.ancestorPick.value) || 0;
      leg.joinKeep = null;
      this.onChange();
    });
    this.joinPick.addEventListener('change', () => {
      const leg = this.getState().legacy;
      leg.join = Number(this.joinPick.value) || 0;
      leg.joinKeep = null;
      this.onChange();
    });
    this.agesPick.addEventListener('change', () => {
      this.getState().legacy.agesEra = Number(this.agesPick.value) || 0;
      this.onChange();
    });
    this.giftKeep.addEventListener('change', () => {
      this.getState().legacy.keep = this.giftKeep.value || null;
      this.onChange();
    });
    this.giftDrop.addEventListener('change', () => {
      this.getState().legacy.drop = this.giftDrop.value || null;
      this.onChange();
    });
    this.adaptKeep.addEventListener('change', () => {
      this.getState().legacy.keepAdapt = this.adaptKeep.value || null;
      this.onChange();
    });
    this.adaptDrop.addEventListener('change', () => {
      this.getState().legacy.dropAdapt = this.adaptDrop.value || null;
      this.onChange();
    });
    this.sitePick.addEventListener('change', () => {
      this.getState().legacy.nextSite = this.sitePick.value || 'old-cave';
      this.onChange();
    });
    this.agePick.addEventListener('change', () => {
      this.getState().legacy.nextAge = this.agePick.value === 'dragons' ? 'dragons' : '';
      this.onChange();
    });
    this.kindPick.addEventListener('change', () => {
      this.getState().legacy.dragons.hatchAs = this.kindPick.value;
      this.onChange();
    });
    const go = $<HTMLButtonElement>('#new-run');
    go.addEventListener('click', () => {
      if (!confirmTap(go, 'Tap again to start the new warren')) return;
      this.onNewRun(this.pickId || null);
    });
  }

  update() {
    const s = this.getState();
    const leg = s.legacy;
    setText(this.line, lineageLine(s));
    const rows = heirloomRows(s);
    syncList(
      this.heirlooms,
      rows,
      (r) => r.id,
      () => html('<li><div class="row-main"><b></b><div class="desc"></div></div></li>'),
      (el, r) => {
        setText(el.querySelector('b')!, r.name);
        setText(el.querySelector('.desc')!, r.text);
      },
    );
    // challenge
    const c = leg.challenge;
    setHidden(this.chBox, !c);
    if (c) {
      const def = CHALLENGES.find((x) => x.id === c.id)!;
      setText($('#challenge-name'), `Challenge: ${def.name}`);
      setText($('#challenge-status'), c.status === 'on' ? 'under way' : c.status === 'done' ? 'done' : 'given up');
      setText($('#challenge-flavour'), def.flavour);
      setText($('#challenge-text'), `Rule: ${def.rule} Goal: ${def.goal}`);
      setText($('#challenge-progress'), c.status === 'on' ? challengeProgress(s, gameNow(s)) : '');
      setText($('#challenge-reward'), this.rewardText(s, def.id));
      setHidden($('#challenge-quit'), c.status !== 'on');
    }
    this.challengeCards(this.chList, s, false);
    // milestones
    const evo = leg.kogoat.evolution;
    const secrets = leg.kogoat.foundRun
      ? BURIALS.map((b, i) => ({ id: `kogoat:${b}`, done: i < evo, text: i < evo ? `✓ ${FORMS[i]?.name ?? '???'}` : '· ???' }))
      : [];
    setText(
      this.msSummary,
      `Milestones · ${leg.milestones.length + Math.min(evo, secrets.length)} of ${MILESTONES.length + secrets.length}`,
    );
    const rowsMs = [
      ...MILESTONES.map((m) => ({ id: m.id, text: `${hasMilestone(s, m.id) ? '✓' : '·'} ${m.name} (${TRACK_NAME[m.track]})` })),
      ...secrets,
    ];
    syncList(
      this.milestones,
      rowsMs,
      (m) => m.id,
      () => document.createElement('li'),
      (el, m) => setText(el, m.text),
    );
    // legacy
    const spend = spendablePoints(s);
    setText(this.cesrium, `${formatNumber(spend)} cesrium`);
    setText(
      this.points,
      `to spend. Cesrium is a metal that doesn't keep to time: it comes from the biggest the hoard has been this run (it counts straight away and grows as the hoard does), and the first time each milestone and challenge is reached. Boosts bought now take effect from the next warren; research from the ages goes in the tree at once. It isn't hoard and the dragon never gets any.`,
    );
    syncList(
      this.boosts,
      BOOSTS.filter((b) => b.id !== 'snails' || s.legacy.snails.jarRun > 0),
      (b) => b.id,
      (b) => this.boostRow(b.id),
      (el, b) => {
        const r = rank(s, b.id);
        const p = pendingRank(s, b.id);
        const cost = rankCost(s, b.id);
        const max = TUNING.boosts[b.id].max;
        setText(el.querySelector('b')!, `${b.name}${r ? ` · rank ${r}${max ? ` of ${max}` : ''}` : ''}${p ? ` · +${p} next warren` : ''}`);
        setText(el.querySelector('.desc')!, b.text(TUNING.boosts[b.id].each));
        setText(el.querySelector('.sub')!, cost === null ? 'All ranks bought.' : `Next rank: ${formatNumber(cost)} cesrium.`);
        const go = el.querySelector('.go') as HTMLButtonElement;
        setHidden(go, cost === null);
        setDisabled(go, cost === null || spend < cost);
      },
    );
    this.updateShelves(s, spend);
    // the end-of-run rooms and a new warren
    const open = newRunsOpen(s);
    setHidden(this.end, !open);
    const need = runGateText(s);
    setHidden(this.gate, open || !need);
    if (!open && need) setText(this.gate, `Next warren: ${need}.`);
    if (open) {
      const card = legacyCard(s);
      const lines = [
        ...card.rows.map((r) => `${r.what}: ${formatNumber(r.points)}`),
        `Ending the run now gives ${formatNumber(card.total)} cesrium.`,
      ];
      syncList(
        this.card,
        lines,
        (l) => String(lines.indexOf(l)),
        () => document.createElement('li'),
        (el, l) => setText(el, l),
      );
      this.challengeCards(this.board, s, true);
      this.grandWork(s);
      this.sendOffGifts(s);
      this.sendOffAncestor(s);
      this.sendOffAge(s);
      this.sendOffSite(s);
      // keepsakes: special oddities to bring along, one per slot
      const slots = keepsakeSlots(s);
      const can = packable(s);
      const packed = leg.keepsakes.packed;
      setHidden(this.keepBox, !slots && !can.length);
      setText(
        this.keepLine,
        slots
          ? `${packed.length} of ${slots} keepsake slot${slots === 1 ? '' : 's'} packed. Each one that comes along goes up a level (up to ${TUNING.keepsakes.maxLevel}), and its perk with it.${kogoatActive(s) || s.legacy.kogoat.foundRun ? ' The Kogoat needs no slot: it comes along by itself.' : ''}`
          : `Buy a Keepsake slot above to bring a special oddity along to the next warren.${s.legacy.kogoat.foundRun ? ' The Kogoat needs no slot: it comes along by itself.' : ''}`,
      );
      syncList(
        this.keepPick,
        slots ? can : [],
        (k) => k.id,
        (k) => this.keepRow(k.id),
        (el, k) => {
          const name = ODDITIES.find((o) => o.id === k.id)?.name ?? k.id;
          const on = packed.includes(k.id);
          const lv = leg.keepsakes.levels[k.id] ?? 0;
          setText(el.querySelector('b')!, `${on ? '✓ ' : ''}${name}`);
          setText(
            el.querySelector('.desc')!,
            `Level ${lv}${on ? ` → ${Math.min(TUNING.keepsakes.maxLevel, lv + 1)}` : ''}. Makes ${k.says} better as it levels.`,
          );
          const go = el.querySelector('.go') as HTMLButtonElement;
          setText(go, on ? 'Leave' : 'Pack');
          setDisabled(go, !on && packed.length >= slots);
        },
      );
      const ch = CHALLENGES.find((x) => x.id === this.pickId);
      setText(
        this.pickText,
        ch
          ? `${ch.rule} ${ch.goal} Break the rule and the run carries on as a normal run.${ch.id === 'unhurt' && UNSAFE_SITES.includes(this.sitePick.value) ? ' This challenge keeps away from the site picked: the warren will settle the old cave instead.' : ''}${RAIDLESS.includes(ch.id) && wantsDragons(s) ? ' With no raids there is no pride, so the egg will stay out of the Age of Dragons.' : ''}`
          : 'No challenge: a normal run.',
      );
    }
    // the Line
    setHidden(this.lineBox, !leg.line.length);
    setText($('#line-summary'), `The Line · ${leg.line.length} past warren${leg.line.length === 1 ? '' : 's'}`);
    const past = [...leg.line].reverse();
    syncList(
      this.lineList,
      past,
      (e) => String(e.run),
      () => document.createElement('li'),
      (el, e) => {
        // past warrens never change, so each entry is built once (keeping its stories open or shut)
        if (el.dataset.built) return;
        el.dataset.built = '1';
        const text =
          `Run ${e.run} (${eraName(e.era, e.gen, e.site, e.age).toLowerCase()}${e.season ? `, season ${e.season}` : ''}${e.parent ? `, from run${e.parent2 ? `s ${e.parent} and ${e.parent2}` : ` ${e.parent}`}` : ''}): ${slotPips(e.pass)}Chief ${e.chief}, a ${formatNumber(e.size)}-pace dragon in ${formatNumber(e.days)} days, ${formatNumber(e.points)} cesrium.${e.form ? ` ${e.form}.` : ''}${e.site ? ` ${siteDef(e.site).name}${e.depth ? `, depth ${e.depth}` : ''}.` : ''}${e.gifts?.length ? ` Earned: ${e.gifts.map(traitName).join(', ')}.` : ''}${e.milestones.length ? ` ${e.milestones.length} milestone${e.milestones.length === 1 ? '' : 's'}.` : ''}${e.work ? ` Committed ${formatNumber(e.work.n)} to ${(workDef(e.work.id)?.name ?? 'a grand work').toLowerCase()}.` : ''}` +
          (e.storied ? ` Most storied: ${e.storied.title ? `${e.storied.name} ${e.storied.title}` : e.storied.name}.` : '');
        if (!e.stories?.length) return setText(el, text);
        const d = html('<details><summary></summary><ul class="list compact"></ul></details>');
        setText(d.querySelector('summary')!, text);
        d.querySelector('ul')!.replaceChildren(
          ...e.stories.map((k) => {
            const li = document.createElement('li');
            li.textContent = `${k.name}: ${k.lines.join(' ') || 'no stories yet.'}`;
            return li;
          }),
        );
        el.replaceChildren(d);
      },
    );
  }

  /** The work this warren would commit to: its era's, or the one picked in the box. */
  private chosenWork(s: GameState) {
    const offered = worksOffered(s);
    return eraWork(s) ?? offered.find((w) => w.id === this.workPick.value) ?? offered[0];
  }

  /** The grand work box: the era's work, its progress and banners, and committing kobolds to it. */
  private grandWork(s: GameState) {
    const leg = s.legacy;
    const offered = worksOffered(s);
    setHidden(this.workBox, !offered.length);
    if (!offered.length) return;
    const own = eraWork(s);
    setHidden(this.workPickRow, !!own);
    if (!own) {
      const key = offered.map((w) => w.id).join();
      if (this.workPick.dataset.key !== key) {
        const was = this.workPick.value;
        this.workPick.dataset.key = key;
        this.workPick.replaceChildren(...offered.map((w) => new Option(w.name, w.id)));
        if (offered.some((w) => w.id === was)) this.workPick.value = was;
      }
    }
    const w = this.chosenWork(s);
    if (!w) return;
    const id = w.id;
    const need = workNeeds(id);
    const prog = leg.works[id];
    const p = progressOf(prog, id);
    const cap = commitCap(s, id);
    this.workN = Math.min(this.workN, cap);
    setText(this.workTitle, `The grand work: ${w.name.toLowerCase()}`);
    const status = workDone(s, id)
      ? 'Finished.'
      : `It needs ${need.total} kobolds from warrens of era ${prog?.era ?? leg.era}, with at least ${need.warrens} warrens committing ${need.each} or more: ${formatNumber(p.total)} of ${need.total} so far, ${p.atMin} of ${need.warrens} warrens at ${need.each}+.`;
    const pick = own ? '' : " The first kobolds committed pick this era's work for good; the other stays on offer in later eras.";
    const here = leg.committed
      ? `${formatNumber(leg.committed)} committed from this warren; while they're here, the fields keep enough workers to feed everyone. `
      : '';
    setText(
      this.workLine,
      `${w.does} It works for every line from the warren after it's finished. ${status}${pick} Committed kobolds leave the warren for good and eat ${TUNING.works.upkeep}× a kobold's greens until the send-off, ${formatNumber(commitCost(s))} more an hour each than they eat now. ${here}Spare greens: ${formatNumber(Math.max(0, spareGreens(s)))} an hour, enough for ${formatNumber(cap)} more (${formatNumber(s.idle)} idle).`,
    );
    const banners = (prog?.shares ?? []).map(
      (x) => `${x.chief}'s warren (run ${x.run}): ${formatNumber(x.n)} kobold${x.n === 1 ? '' : 's'}`,
    );
    syncList(
      this.workBanners,
      banners,
      (b) => b,
      () => document.createElement('li'),
      (el, b) => setText(el, b),
    );
    setText(this.workNEl, String(this.workN));
    setDisabled(this.workSend, !this.workN);
  }

  /** With the hourglass: which warren the next one descends from. */
  private sendOffAncestor(s: GameState) {
    const leg = s.legacy;
    setHidden(this.ancestorBox, !leg.hourglass);
    if (!leg.hourglass) return;
    const here = childOf(leg.era, leg.gen);
    const opts: [string, string][] = [['0', `This warren (the next is ${eraName(here.era, here.gen).toLowerCase()})`]];
    for (const e of pastAncestors(s))
      opts.push([
        String(e.run),
        `Run ${e.run}: ${eraName(e.era, e.gen, e.site, e.age)}${e.form ? `, ${e.form.toLowerCase()}` : ''}${bloodText(e.pass)}`,
      ]);
    opts.push(['-1', 'From the beginning: a fresh line, era 1, no gifts']);
    fillSelect(this.ancestorPick, opts, String(leg.ancestor));
    this.sendOffJoin(s);
    const ages = agesEras(s, furthestEra(s));
    setHidden(this.agesRow, !ages.length);
    if (ages.length)
      fillSelect(
        this.agesPick,
        [['0', 'No'], ...ages.map((e): [string, string] => [String(e), `Era ${e}, generation 1 (once this era)`])],
        String(leg.agesEra),
      );
    const next = nextLineage(s);
    setText(
      this.ancestorText,
      `${next.ages ? 'The Kogoat of Ages leads it. ' : ''}${next.parent2 ? `It joins ${next.parent === leg.run ? "this warren's line" : `the line of run ${next.parent}`} with ${next.parent2 === leg.run ? "this warren's" : `run ${next.parent2}'s`}. ` : ''}The next warren: ${eraName(next.era, next.gen, undefined, wantsDragons(s) ? 'dragons' : '')}${next.gen === 1 && next.era > furthestEra(s) ? ', a new era' : ''}. It starts with ${
        Object.keys(next.bloodline).length
          ? Object.entries(next.bloodline)
              .map(([g, r]) => `${traitName(g)} ${r}`)
              .join(', ')
          : 'no gifts'
      }.`,
    );
  }

  /** With the hourglass, from era 2: a second line to join, and which traits fill the slots if both lines carry too many. */
  private sendOffJoin(s: GameState) {
    const leg = s.legacy;
    const can = canJoin(s) && !nextLineage(s).ages;
    setHidden(this.joinRow, !can);
    const next = can ? nextLineage(s) : undefined;
    const joined = next?.joined;
    const pick = !!joined && joinNeedsPick(joined);
    setHidden(this.joinSlots, !pick);
    if (!can) return;
    const first = leg.ancestor > 0 && leg.line.some((e) => e.run === leg.ancestor) ? leg.ancestor : leg.run;
    const opts: [string, string][] = [['0', 'No: one line']];
    if (first !== leg.run) opts.push([String(leg.run), `This warren (${eraName(leg.era, leg.gen, leg.site, leg.age).toLowerCase()})`]);
    for (const e of pastAncestors(s))
      if (e.run !== first)
        opts.push([
          String(e.run),
          `Run ${e.run}: ${eraName(e.era, e.gen, e.site, e.age)}${e.form ? `, ${e.form.toLowerCase()}` : ''}${bloodText(e.pass)}`,
        ]);
    fillSelect(this.joinPick, opts, opts.some((o) => o[0] === String(leg.join)) ? String(leg.join) : '0');
    if (!joined || !pick) return;
    const kept = next.bloodline;
    setText(
      this.joinSlotsText,
      `Together the two lines carry more than a line holds (${TUNING.gifts.slots} gifts and ${TUNING.adaptations.slots} adaptations), or two that can't share a line. Tick which ones fill the slots.`,
    );
    const ids = Object.keys(joined).sort(
      (a, b) => Number(isAdaptation(a)) - Number(isAdaptation(b)) || (joined[b] ?? 0) - (joined[a] ?? 0),
    );
    syncList(
      this.joinTraits,
      ids,
      (id) => id,
      () => this.joinTraitRow(),
      (el, id) => {
        const box = el.querySelector('input')!;
        box.dataset.id = id;
        box.checked = id in kept;
        // a trait can be ticked if its kind has a free slot and it doesn't clash with one already in
        box.disabled = !(id in kept) && fillSlots(joined, [...Object.keys(kept), id])[id] === undefined;
        setText(el.querySelector('span')!, `${traitName(id)} ${joined[id]}${isAdaptation(id) ? ' (adaptation)' : ''}`);
      },
    );
  }

  private joinTraitRow(): HTMLElement {
    const li = html('<li><label><input type="checkbox"> <span></span></label></li>');
    const box = li.querySelector('input')!;
    box.addEventListener('change', () => {
      const s = this.getState();
      const id = box.dataset.id!;
      const kept = Object.keys(nextLineage(s).bloodline);
      s.legacy.joinKeep = box.checked ? [...kept, id] : kept.filter((x) => x !== id);
      this.onChange();
    });
    return li;
  }

  /** At the send-off: which gift rank and which adaptation rank the line keeps, and which it lets go of if it's full. */
  private sendOffGifts(s: GameState) {
    const leg = s.legacy;
    const can = keepable(s);
    const canA = keepableAdapt(s);
    setHidden(this.bloodBox, !can.length && !canA.length);
    if (!can.length && !canA.length) return;
    const drop = needsDrop(s, leg.keep);
    const dropA = needsDropAdapt(s, leg.keepAdapt);
    const parts = [
      can.length ? `one gift rank (this run earned ${can.map(giftName).join(', ')}; a line holds ${TUNING.gifts.slots} gifts)` : '',
      canA.length
        ? `one adaptation rank (this run earned ${canA.map(adaptName).join(', ')}; a line holds ${TUNING.adaptations.slots})`
        : '',
    ].filter(Boolean);
    setText(
      this.bloodPass,
      `The line keeps ${parts.join(' and ')}, or none.${drop || dropA ? ' The line is full, so pick one to let go, or the new one is lost.' : ''}`,
    );
    setHidden(this.giftKeep.parentElement!, !can.length);
    if (can.length)
      fillSelect(
        this.giftKeep,
        [['', 'None'], ...can.map((g): [string, string] => [g, `${giftLine(g, giftRank(s, g) + 1)}`])],
        leg.keep ?? '',
      );
    setHidden(this.giftDropRow, !drop);
    if (drop)
      fillSelect(
        this.giftDrop,
        [
          ['', 'Pick one'],
          ...Object.keys(leg.bloodline)
            .filter(isGift)
            .map((g): [string, string] => [g, `${giftName(g)} ${leg.bloodline[g]}`]),
        ],
        leg.drop ?? '',
      );
    setHidden(this.adaptRow, !canA.length);
    if (canA.length)
      fillSelect(
        this.adaptKeep,
        [['', 'None'], ...canA.map((a): [string, string] => [a, adaptLine(a, adaptRank(s, a) + 1)])],
        leg.keepAdapt ?? '',
      );
    setHidden(this.adaptDropRow, !dropA);
    if (dropA)
      fillSelect(
        this.adaptDrop,
        [
          ['', 'Pick one'],
          ...Object.keys(leg.bloodline)
            .filter(isAdaptation)
            .map((a): [string, string] => [a, `${adaptName(a)} ${leg.bloodline[a]}`]),
        ],
        leg.dropAdapt ?? '',
      );
  }

  /** At the send-off: the age the Kogoat of Ages leads the egg to, and what it hatches as. */
  private sendOffAge(s: GameState) {
    const open = kogoatOfAges(s);
    const going = wantsDragons(s);
    setHidden(this.ageBox, !open);
    if (open) {
      const season = seasonOpen(s);
      const won = wonIn(s, season);
      fillSelect(
        this.agePick,
        [
          ['', 'The world as it was'],
          ['dragons', `The Age of Dragons, season ${season}${won ? ` (${won} of ${CONTESTS.length} contests won)` : ''}`],
        ],
        going ? 'dragons' : '',
      );
      setText(
        this.ageText,
        going
          ? `A world full of dragons, who would sooner brag than fight. Raid for pride, call moots, and beat the season's best rival at each of ${CONTESTS.length} contests. Contests won stay won in every later run. The next warren keeps its parent's place in the eras, its cesrium counts ×${1 + TUNING.dragons.pointsPerSeason * season}, and the Kogoat can take the egg home at any time.`
          : 'No dragons but yours. The Depths are down their own stair: pick them below, as a place to settle.',
      );
    }
    const kinds = nextKinds(s);
    setHidden(this.kindBox, !kinds.length);
    if (!kinds.length) return;
    const pick = kinds.find((k) => k.id === s.legacy.dragons.hatchAs);
    fillSelect(
      this.kindPick,
      [['', 'An ordinary dragon'], ...kinds.map((k): [string, string] => [k.id, k.name.charAt(0).toUpperCase() + k.name.slice(1)])],
      pick?.id ?? '',
    );
    setText(this.kindText, pick ? statLine(pick) : 'No tricks, and no expectations.');
  }

  /** At the send-off: where the next egg settles, among the sites the next warren's era has open. */
  private sendOffSite(s: GameState) {
    const next = lineageFor(s, 'old-cave');
    const deep = !!lineageFor(s, 'depths').deep;
    const open = SITES.filter((x) => (x.id === 'depths' ? deep : siteOpen(s, x.id, next.era, next.bloodline)));
    setHidden(this.siteBox, open.length < 2);
    if (open.length < 2) return;
    const pick = open.some((x) => x.id === s.legacy.nextSite) ? s.legacy.nextSite : 'old-cave';
    fillSelect(
      this.sitePick,
      open.map((x): [string, string] => [x.id, x.name]),
      pick,
    );
    const d = siteDef(pick);
    const forms = TRUE_FORMS.filter((f) => f.site === pick).map((f) => f.name);
    setText(
      this.siteText,
      `${d.rules}${d.goal ? ` Goal: ${d.goal} It earns ${adaptName(d.adaptation!)}.` : ''}${forms.length ? ` From era ${TUNING.trueFormsFromEra}, an Ancient dragon here can become ${forms.map((f) => aOrAn(f)).join(' or ')}.` : ''}`,
    );
  }

  private keepRow(id: string): HTMLElement {
    const li = html(
      '<li><div class="row-main"><b></b><div class="desc"></div></div><button type="button" class="small go">Pack</button></li>',
    );
    li.querySelector('.go')!.addEventListener('click', () => {
      if (togglePack(this.getState(), id)) this.onChange();
    });
    return li;
  }

  /** The ages' shelves: built once, then their rows kept up to date. */
  private updateShelves(s: GameState, spend: number) {
    if (!this.shelves.childElementCount) {
      for (const id of shelvesShown()) {
        const sec = html(`<section data-shelf="${id}"><h3></h3><ul class="list"></ul></section>`);
        setText(sec.querySelector('h3')!, SHELVES.find((x) => x.id === id)!.name);
        const ul = sec.querySelector('ul')!;
        for (const item of SHOP.filter((x) => x.shelf === id)) {
          const li = html(
            '<li><div class="row-main"><b></b><div class="desc"></div><div class="sub"></div></div><button type="button" class="small go">Buy</button></li>',
          );
          li.dataset.item = item.id;
          li.querySelector('.go')!.addEventListener('click', () => {
            if (buyShopItem(this.getState(), item.id)) this.onChange();
          });
          ul.append(li);
        }
        if (id === 'depths')
          for (const t of TRAITS) {
            const li = html(
              '<li><div class="row-main"><b></b><div class="desc"></div><div class="sub"></div></div><button type="button" class="small go">Buy a level</button></li>',
            );
            li.dataset.trait = t.id;
            li.querySelector('.go')!.addEventListener('click', () => {
              if (buyTrait(this.getState(), t.id)) this.onChange();
            });
            ul.append(li);
          }
        if (id === 'dragons') {
          ul.append(
            html(
              '<li data-kinds="none"><div class="row-main desc">Beat a rival at a moot in the Age of Dragons, and eggs can hatch as its kind.</div></li>',
            ),
          );
          for (const k of KINDS) {
            const li = html(
              '<li><div class="row-main"><b></b><div class="desc"></div><div class="sub"></div></div><button type="button" class="small go">Buy</button></li>',
            );
            li.dataset.kind = k.id;
            li.querySelector('.go')!.addEventListener('click', () => {
              if (buyKind(this.getState(), k.id)) this.onChange();
            });
            ul.append(li);
          }
        }
        this.shelves.append(sec);
      }
    }
    for (const item of SHOP) {
      const li = this.shelves.querySelector<HTMLElement>(`[data-item="${item.id}"]`);
      if (!li) continue;
      const earned = shopEarned(s, item.id);
      const owned = shopOwned(s, item.id);
      const cost = shopPrice(item);
      setText(li.querySelector('b')!, `${item.name}${owned ? ' · bought' : ''}`);
      setText(li.querySelector('.desc')!, earned ? item.text : `Not earned yet. ${item.hint}`);
      setText(li.querySelector('.sub')!, owned ? 'Yours for good.' : `${formatNumber(cost)} cesrium.`);
      const go = li.querySelector('.go') as HTMLButtonElement;
      setHidden(go, owned || !earned);
      setDisabled(go, spend < cost);
    }
    this.kindRows(s, spend);
    const open = traitsOpen(s);
    const price = traitPrice(s);
    for (const t of TRAITS) {
      const li = this.shelves.querySelector<HTMLElement>(`[data-trait="${t.id}"]`);
      if (!li) continue;
      const now = traitLevel(s, t.id);
      const bought = s.legacy.traits[t.id] ?? 0;
      setText(li.querySelector('b')!, `${t.name}${now ? `, level ${now}` : ''}`);
      setText(li.querySelector('.desc')!, `A kobold trait. ${t.text}`);
      setText(
        li.querySelector('.sub')!,
        `${bought > now ? `Level ${bought} from the next warren. ` : ''}${open ? `${open} level${open === 1 ? '' : 's'} open to buy, ${price ? `${formatNumber(price)} cesrium` : 'free'} for the next.` : 'Finish a new layer of the Depths to open another level.'}`,
      );
      const go = li.querySelector('.go') as HTMLButtonElement;
      setHidden(go, !open);
      setDisabled(go, spend < price);
    }
  }

  /** The dragon kinds met so far, on the Age of Dragons' shelf. */
  private kindRows(s: GameState, spend: number) {
    const shelf = this.shelves.querySelector<HTMLElement>('[data-shelf="dragons"]');
    if (!shelf) return;
    const met = KINDS.filter((k) => kindMet(s, k.id));
    setHidden(shelf, !kogoatOfAges(s) && !met.length);
    setHidden(shelf.querySelector<HTMLElement>('[data-kinds="none"]')!, met.length > 0);
    const price = TUNING.dragons.kinds.price;
    for (const li of shelf.querySelectorAll<HTMLElement>('[data-kind]')) {
      const k = kindDef(li.dataset.kind)!;
      const show = met.includes(k);
      setHidden(li, !show);
      if (!show) continue;
      const owned = s.legacy.dragons.kinds.includes(k.id);
      setText(li.querySelector('b')!, `${k.name.charAt(0).toUpperCase()}${k.name.slice(1)}${owned ? ' · bought' : ''}`);
      setText(li.querySelector('.desc')!, `An egg can hatch as one. ${statLine(k)}`);
      setText(
        li.querySelector('.sub')!,
        owned
          ? 'Yours for good, in every age. Pick it at the send-off.'
          : `Free in the Age of Dragons. ${formatNumber(price)} cesrium to hatch one anywhere else.`,
      );
      const go = li.querySelector<HTMLButtonElement>('.go')!;
      setHidden(go, owned);
      setDisabled(go, spend < price);
    }
  }

  /** What a challenge gives: the Chief learns something, cesrium the first time, and the hat. */
  private rewardText(s: GameState, id: string): string {
    if (hasMilestone(s, `challenge:${id}`)) return 'The Chief learns something. Done before, so no more cesrium or hat.';
    const beds = TUNING.legacy.hat.beds;
    const done = CHALLENGES.filter((x) => hasMilestone(s, `challenge:${x.id}`)).length;
    const top = beds.length - 1;
    const hat =
      done >= top ? 'the hat is as grand as it gets' : `the hat gets grander, beds ×${nth(beds, done)} to ×${nth(beds, done + 1)}`;
    return `The Chief learns something. (${TUNING.legacy.challengePoints} cesrium the first time; ${hat}.)`;
  }

  /** Whether a challenge is done (and when), tried, or new. */
  private challengeStatus(s: GameState, id: string): string {
    const leg = s.legacy;
    if (leg.challenge?.id === id && leg.challenge.status === 'on') return 'Under way now.';
    if (hasMilestone(s, `challenge:${id}`)) return leg.challengeRuns[id] ? `Done in run ${leg.challengeRuns[id]}.` : 'Done.';
    if (leg.challengeTried.includes(id)) return 'Tried before, not done yet.';
    return 'Not tried yet.';
  }

  /** The challenge cards: on the Lineage tab to read, and at the send-off to pick from. */
  private challengeCards(ul: HTMLElement, s: GameState, pickable: boolean) {
    const ids = pickable ? ['', ...CHALLENGES.map((x) => x.id)] : CHALLENGES.map((x) => x.id);
    syncList(
      ul,
      ids,
      (id) => id || 'none',
      (id) => {
        const li = html(
          '<li><div class="row-main"><b></b><div class="desc flavour"></div><div class="desc rule"></div><div class="sub reward"></div><div class="sub status"></div></div><button type="button" class="small go">Pick</button></li>',
        );
        const go = li.querySelector('.go')!;
        setHidden(go as HTMLElement, !pickable);
        go.addEventListener('click', () => {
          this.pickId = id;
          this.update();
        });
        return li;
      },
      (el, id) => {
        const def = CHALLENGES.find((x) => x.id === id);
        const picked = pickable && this.pickId === id;
        el.classList.toggle('picked', picked);
        setText(el.querySelector('b')!, `${def ? def.name : 'No challenge'}${picked ? ' · picked' : ''}`);
        setText(el.querySelector('.flavour')!, def ? def.flavour : 'A normal run.');
        setText(el.querySelector('.rule')!, def ? `Rule: ${def.rule} Goal: ${def.goal}` : '');
        setText(el.querySelector('.reward')!, def ? this.rewardText(s, def.id) : '');
        setText(el.querySelector('.status')!, def ? this.challengeStatus(s, def.id) : '');
        setDisabled(el.querySelector('.go') as HTMLButtonElement, picked);
      },
    );
  }

  private boostRow(id: BoostId): HTMLElement {
    const li = html(
      '<li><div class="row-main"><b></b><div class="desc"></div><div class="sub"></div></div><button type="button" class="small go">Buy</button></li>',
    );
    li.querySelector('.go')!.addEventListener('click', () => {
      if (buyRank(this.getState(), id)) this.onChange();
    });
    return li;
  }
}

/** " (gifts: Magpie-eyed 2, Gold-hungry 1)", or "". */
function bloodText(b: Record<string, number> | undefined): string {
  const xs = Object.entries(b ?? {});
  return xs.length ? ` (carries ${xs.map(([g, r]) => `${traitName(g)} ${r}`).join(', ')})` : '';
}

/** "Gifts ●●○ adaptations ●○○. " for the traits a warren passes down, or "" if none. */
function slotPips(b: Record<string, number> | undefined): string {
  const ids = Object.keys(b ?? {});
  if (!ids.length) return '';
  const pips = (n: number, of: number) => '●'.repeat(Math.min(n, of)) + '○'.repeat(Math.max(0, of - n));
  return `Gifts ${pips(ids.filter(isGift).length, TUNING.gifts.slots)} adaptations ${pips(ids.filter(isAdaptation).length, TUNING.adaptations.slots)}. `;
}

/** A gift's or an adaptation's name. */
function traitName(id: string): string {
  return isAdaptation(id) ? adaptName(id) : giftName(id);
}
