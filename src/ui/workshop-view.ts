// The workshop's controls, on its card in the Rooms tab: a row for each line
// (made first, on or off, how many to keep, Auto), one for the hoard pieces
// they make in their spare time (only on or off), and one setting for the iron
// the makers leave alone.

import { ART_IDS, ART_NAMES, artCost, artCount, type ArtId, artKind, artTotal, artWorth } from '../game/art';
import { resourceDef } from '../game/data';
import { lairFree } from '../game/economy';
import {
  artNow,
  craftCost,
  craftRate,
  held,
  ironFloor,
  keepOf,
  LINES,
  lineOpen,
  lineOrder,
  lineStatus,
  mendHours,
  mendingNow,
  jobHours,
  type Job,
  metalNow,
  nextArt,
  nextJob,
  pileFull,
  nudgeKeep,
  type Piece,
  setArtOn,
  setIronReserve,
  setLineAuto,
  setLineOn,
  setStar,
  sewingNow,
  toMend,
  workingOn,
} from '../game/craft';
import { entrant, layerHours } from '../game/pageant';
import { working } from '../game/rooms';
import { dragonHeat, fireBlocked, hotEnough, recipeKnown, sizeFor } from '../game/alloys';
import { mult } from '../game/research';
import { ALLOYS, countGear, type CraftLine, type GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { html, setDisabled, setHidden, setText } from './dom';
import { formatNumber } from './format';
import { gearList } from './strength';

const GRADE: Record<Piece, string> = { kits: 'expedition kits', iron: 'iron sets', mithril: 'mithril sets', adamantite: 'adamantite sets' };

/** "Making iron sets", "Stacking the pile for mithril sets", "Beating mithril sets out of the pile". */
function doing(j: Job): string {
  return j.step === 'make'
    ? `Making ${GRADE[j.piece]}`
    : j.step === 'stack'
      ? `Stacking the pile for ${GRADE[j.piece]}`
      : `Beating ${GRADE[j.piece]} out of the pile`;
}

/** "one every 1.7 h", or "4 an hour". */
function pace(hours: number): string {
  return hours >= 1 ? `one every ${formatNumber(Math.round(hours * 10) / 10)} h` : `${formatNumber(Math.round(1 / hours))} an hour`;
}

const aName = (id: ArtId) => `${/^[aeiou]/.test(ART_NAMES[id]) ? 'an' : 'a'} ${ART_NAMES[id]}`;

/** The card's note: what the makers are doing. */
export function workshopLine(s: GameState): string {
  const broken = toMend(s);
  const sets = `${formatNumber(broken)} set${broken === 1 ? '' : 's'} of war gear`;
  if (broken && !working(s, 'crafter'))
    return `${sets} need${broken === 1 ? 's' : ''} mending. Put makers here: they mend it first, for no iron.`;
  if (mendingNow(s)) {
    const h = mendHours(s) / craftRate(s);
    return `Mending ${sets} before anything else, for no iron: ${h < 1 ? 'under an hour' : `about ${formatNumber(Math.ceil(h))} h`} to go.`;
  }
  if (!working(s, 'crafter')) return 'Put makers here: they make kits and war gear out of iron and wood.';
  const on = workingOn(s);
  if (on) {
    const job = nextJob(s, on)!;
    return `${doing(job)}, about ${pace(jobHours(job) / craftRate(s))}.`;
  }
  if (sewingNow(s))
    return `Bedazzling ${entrant(s)!.name} for the pageant, about ${formatNumber(Math.max(1, Math.round(layerHours(s) / craftRate(s))))} h a layer.`;
  const art = artNow(s);
  if (art)
    return `Nothing else to do, so they're making ${aName(art)} for the hoard, about ${pace(TUNING.craft.art.hours[artKind(art)] / craftRate(s))}.`;
  if (lineOrder(s).some((l) => lineStatus(s, l).kind === 'fire')) return 'The makers are resting: the pile is waiting for the dragon.';
  const metal = lineOrder(s)
    .map((l) => lineStatus(s, l))
    .find((st) => st.kind === 'metal');
  if (metal?.kind === 'metal' && !lineOrder(s).some((l) => lineStatus(s, l).kind === 'waiting'))
    return `The makers are resting until ${metal.short === 'dust' ? `there's ${metal.metal} dust` : `the dragon is hot enough for ${metal.metal}`}.`;
  return s.craft.art.on || lineOrder(s).some((l) => ['waiting', 'metal', 'swap'].includes(lineStatus(s, l).kind))
    ? 'The makers are resting: they are short of something.'
    : 'The makers are resting: there is nothing to make.';
}

export function workshopBox(getState: () => GameState, onChange: () => void): HTMLElement {
  const box = html('<div class="workshop"></div>');
  for (const { id, name } of LINES) {
    const row = html(
      `<div class="craft-line" data-line="${id}"><div class="craft-top"><button type="button" class="small star" aria-label="Make ${name.toLowerCase()} first" title="Made first">★</button><b>${name}</b><button type="button" class="small on"></button><span class="keep"><button type="button" class="small less" aria-label="Keep fewer ${name.toLowerCase()}">−</button><span class="num n"></span><button type="button" class="small more" aria-label="Keep more ${name.toLowerCase()}">+</button></span><button type="button" class="small auto" title="Let the game pick how many to keep">Auto</button></div><div class="desc have"></div><div class="desc cost"></div><div class="desc metal" hidden></div></div>`,
    );
    const on = (sel: string, act: (s: GameState) => void) =>
      row.querySelector(sel)!.addEventListener('click', () => {
        act(getState());
        onChange();
      });
    on('.star', (s) => setStar(s, id));
    on('.on', (s) => setLineOn(s, id, !s.craft.lines[id].on));
    on('.less', (s) => nudgeKeep(s, id, -1));
    on('.more', (s) => nudgeKeep(s, id, 1));
    on('.auto', (s) => setLineAuto(s, id));
    box.append(row);
  }
  const art = html(
    `<div class="craft-art"><div class="craft-top"><b>Hoard pieces</b><button type="button" class="small on" aria-label="Make hoard pieces"></button></div><div class="desc have"></div><div class="desc next"></div></div>`,
  );
  art.querySelector('.on')!.addEventListener('click', () => {
    const s = getState();
    setArtOn(s, !s.craft.art.on);
    onChange();
  });
  box.append(art);
  const iron = html(
    `<div><div class="step-row"><label for="iron-reserve" class="desc">Leave this much iron alone</label><select id="iron-reserve"></select></div><div class="desc iron-left"></div></div>`,
  );
  const pick = iron.querySelector('select')!;
  const step = TUNING.craft.reserveStep;
  for (let i = 0; i * step <= 1 + 1e-9; i++) {
    const v = String(Math.round(i * step * 100));
    pick.append(Object.assign(document.createElement('option'), { value: v, textContent: `${v}%` }));
  }
  pick.addEventListener('change', () => {
    setIronReserve(getState(), Number(pick.value) / 100);
    onChange();
  });
  box.append(iron);
  return box;
}

export function fillWorkshop(box: HTMLElement, s: GameState) {
  const two = lineOrder(s).length > 1;
  for (const row of box.querySelectorAll<HTMLElement>('.craft-line')) {
    const id = row.dataset.line as CraftLine;
    const open = lineOpen(s, id);
    setHidden(row, !open);
    if (!open) continue;
    const l = s.craft.lines[id];
    const star = row.querySelector<HTMLButtonElement>('.star')!;
    setHidden(star, !two);
    star.setAttribute('aria-pressed', String(s.craft.star === id));
    const on = row.querySelector<HTMLButtonElement>('.on')!;
    setText(on, l.on ? 'On' : 'Off');
    on.setAttribute('aria-pressed', String(l.on));
    const keep = keepOf(s, id);
    setText(row.querySelector('.n')!, formatNumber(keep));
    setDisabled(row.querySelector('.less')!, keep <= 0);
    setDisabled(row.querySelector('.more')!, keep >= TUNING.craft.keepMax);
    row.querySelector('.auto')!.setAttribute('aria-pressed', String(l.auto));
    setText(row.querySelector('.have')!, haveLine(s, id, keep));
    const metal = id === 'gear' ? metalNow(s) : null;
    const piece = nextJob(s, id)?.piece ?? metal?.metal ?? (id === 'gear' ? 'iron' : 'kits');
    const c = craftCost(piece, s);
    const swap = piece === 'mithril' || piece === 'adamantite' ? ', and the lesser set it replaces' : '';
    setText(
      row.querySelector('.cost')!,
      `Each takes ${formatNumber(c.iron)} iron and ${formatNumber(c.wood)} mushroom wood${swap}. In store: ${formatNumber(Math.floor(s.res.iron))} and ${formatNumber(Math.floor(s.res.wood))}.`,
    );
    const line = id === 'gear' ? metalLine(s) : '';
    const el = row.querySelector<HTMLElement>('.metal')!;
    setHidden(el, !line);
    setText(el, line);
  }
  fillArt(box.querySelector<HTMLElement>('.craft-art')!, s);
  const pick = box.querySelector('select')!;
  const v = String(Math.round(s.craft.reserve * 100));
  if (pick.value !== v) pick.value = v;
  setText(
    box.querySelector('.iron-left')!,
    s.craft.reserve > 0
      ? `The makers never touch the last ${formatNumber(Math.ceil(ironFloor(s)))} iron, so research has some. Hoard pieces leave the same share of the wood and stone.`
      : 'The makers use all the iron they need.',
  );
}

/** The hoard pieces' row: what's been made, and what's next. */
function fillArt(row: HTMLElement, s: GameState) {
  const on = row.querySelector<HTMLButtonElement>('.on')!;
  setText(on, s.craft.art.on ? 'On' : 'Off');
  on.setAttribute('aria-pressed', String(s.craft.art.on));
  const { made } = s.craft.art;
  const list = ART_IDS.filter((id) => made[id]).map((id) => `${formatNumber(made[id])} ${ART_NAMES[id]}${made[id] === 1 ? '' : 's'}`);
  setText(
    row.querySelector('.have')!,
    artCount(s)
      ? `${list.join(', ')}. Worth ${formatNumber(artTotal(s))} on the hoard, before shine.`
      : 'Treasures for the hoard, made only when the makers have nothing else to do.',
  );
  setText(row.querySelector('.next')!, nextArtLine(s));
}

function nextArtLine(s: GameState): string {
  if (!s.craft.art.on) return 'Switched off: makers with nothing to do rest.';
  const id = nextArt(s);
  if (!id)
    return lairFree(s) * TUNING.hoardSpace.gemsPerPace < 1
      ? 'The hoard has no room for more. Dig the lair bigger.'
      : `Short of materials${s.craft.reserve > 0 ? `: the makers leave ${Math.round(s.craft.reserve * 100)}% of the wood, stone and iron stores alone` : ''}.`;
  const cost = Object.entries(artCost(id)).map(
    ([r, n]) => `${formatNumber(n)} ${r === 'wood' ? 'mushroom wood' : resourceDef(r as 'stone').name.toLowerCase()}`,
  );
  return `Next: ${aName(id)}, from ${cost.join(' and ')}. Worth ${formatNumber(artWorth(id))}.`;
}

/** "81 of 100: 21 mithril, 60 iron. Waiting for 40 more iron." */
function haveLine(s: GameState, id: CraftLine, keep: number): string {
  const st = lineStatus(s, id);
  const have = held(s, id);
  const away = id === 'gear' ? (s.dragon.raid?.geared ?? 0) + (s.explore.raid?.geared ?? 0) : 0;
  const mend = id === 'gear' ? toMend(s) : 0;
  const parts =
    id === 'gear' && (countGear(s.gear) > s.gear.iron || away || mend)
      ? `: ${[gearList(s.gear), mend ? `${formatNumber(mend)} being mended` : '', away ? `${formatNumber(away)} out raiding` : '']
          .filter(Boolean)
          .join(', ')}`
      : '';
  const what =
    st.kind === 'off'
      ? 'Switched off.'
      : st.kind === 'full'
        ? 'That is enough for now.'
        : st.kind === 'waiting'
          ? `Waiting for ${formatNumber(st.by)} more ${st.short === 'wood' ? 'mushroom wood' : 'iron'}.`
          : st.kind === 'swap'
            ? 'Waiting for the other sets to come home, to swap them.'
            : '';
  return `${formatNumber(have)} of ${formatNumber(keep)}${parts}. ${what}`.trim();
}

const degrees = (n: number) => `${Math.floor(n).toLocaleString('en-US')}°`;

/** The metal war gear is on: its dust, the heat, the pile, and the one thing it's waiting for. Empty before any recipe. */
function metalLine(s: GameState): string {
  const A = TUNING.alloys;
  if (!ALLOYS.some((m) => recipeKnown(s, m))) return '';
  const now = metalNow(s);
  if (!now) return '';
  const { metal } = now;
  const name = metal.charAt(0).toUpperCase() + metal.slice(1);
  const need = A.metals[metal].heat;
  const pile = s.craft.pile;
  if (pile?.stage === 'fire') {
    const why = fireBlocked(s, s.lastTick);
    const left = Math.max(1, Math.ceil(pile.fire * 60));
    const wait =
      why &&
      {
        egg: 'for the egg to hatch',
        away: 'for the dragon to come home',
        resting: 'while the dragon rests',
        hungry: 'for the dragon to be fed',
      }[why];
    return `${name}: a pile for ${formatNumber(pile.sets)} set${pile.sets === 1 ? '' : 's'}. ${wait ? `It's waiting ${wait}` : 'The dragon is breathing on it'}: ${left} minute${left === 1 ? '' : 's'} of fire to go.`;
  }
  if (pile?.stage === 'beat')
    return `${name}: the metal is ready, enough for ${formatNumber(pile.sets)} more set${pile.sets === 1 ? '' : 's'}.`;
  const heat = `Heat ${degrees(dragonHeat(s))} of ${degrees(need)}`;
  if (!hotEnough(s, metal))
    return `${name}: ${heat.toLowerCase()}. A ${formatNumber(sizeFor(metal, mult(s, 'kiln')))}-pace dragon would do it.`;
  const dust = s.craft.dust[metal];
  if (now.short === 'dust')
    return `${name}: out of dust. ${heat}. Win a raid ${metal === 'mithril' ? 'on the dwarf hold or anywhere stronger' : 'on the walled city or anywhere stronger'}, or anywhere in the Depths, to bring some home. Explorers find a little too.`;
  return `${name}: dust for ${formatNumber(dust)} set${dust === 1 ? '' : 's'}. ${heat}. Pile ${formatNumber(pile?.sets ?? 0)} of ${formatNumber(pileFull(s, metal))}.`;
}
