// The workshop's controls, on its card in the Rooms tab: a row for each line
// (made first, on or off, how many to keep, Auto) and one setting for the
// iron the makers leave alone.

import {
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
  nextPiece,
  nudgeKeep,
  type Piece,
  setIronReserve,
  setLineAuto,
  setLineOn,
  setStar,
  toMend,
  workingOn,
} from '../game/craft';
import { working } from '../game/rooms';
import type { CraftLine, GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { html, setDisabled, setHidden, setText } from './dom';
import { formatNumber } from './format';

const GRADE: Record<Piece, string> = { kits: 'expedition kits', gear: 'iron sets', runed: 'runed sets' };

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
    const piece = nextPiece(s, on)!;
    const hours = TUNING.craft.hours[piece] / craftRate(s);
    const each = hours >= 1 ? `one every ${formatNumber(Math.round(hours * 10) / 10)} h` : `${formatNumber(Math.round(1 / hours))} an hour`;
    return `Making ${GRADE[piece]}, about ${each}.`;
  }
  return lineOrder(s).some((l) => lineStatus(s, l).kind === 'waiting')
    ? 'The makers are resting: they are short of something.'
    : 'The makers are resting: there is nothing to make.';
}

export function workshopBox(getState: () => GameState, onChange: () => void): HTMLElement {
  const box = html('<div class="workshop"></div>');
  for (const { id, name } of LINES) {
    const row = html(
      `<div class="craft-line" data-line="${id}"><div class="craft-top"><button type="button" class="small star" aria-label="Make ${name.toLowerCase()} first" title="Made first">★</button><b>${name}</b><button type="button" class="small on"></button><span class="keep"><button type="button" class="small less" aria-label="Keep fewer ${name.toLowerCase()}">−</button><span class="num n"></span><button type="button" class="small more" aria-label="Keep more ${name.toLowerCase()}">+</button></span><button type="button" class="small auto" title="Let the game pick how many to keep">Auto</button></div><div class="desc have"></div><div class="desc cost"></div></div>`,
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
    const piece = nextPiece(s, id) ?? id;
    const c = craftCost(piece, s);
    const swap = piece === 'runed' ? ', and the iron set it replaces' : '';
    setText(
      row.querySelector('.cost')!,
      `Each takes ${formatNumber(c.iron)} iron and ${formatNumber(c.wood)} mushroom wood${swap}. In store: ${formatNumber(Math.floor(s.res.iron))} and ${formatNumber(Math.floor(s.res.wood))}.`,
    );
  }
  const pick = box.querySelector('select')!;
  const v = String(Math.round(s.craft.reserve * 100));
  if (pick.value !== v) pick.value = v;
  setText(
    box.querySelector('.iron-left')!,
    s.craft.reserve > 0
      ? `The makers never touch the last ${formatNumber(Math.ceil(ironFloor(s)))} iron, so research has some.`
      : 'The makers use all the iron they need.',
  );
}

/** "81 of 100: 60 iron, 21 runed. Waiting for 40 more iron." */
function haveLine(s: GameState, id: CraftLine, keep: number): string {
  const st = lineStatus(s, id);
  const have = held(s, id);
  const away = id === 'gear' ? (s.dragon.raid?.geared ?? 0) : 0;
  const mend = id === 'gear' ? toMend(s) : 0;
  const parts =
    id === 'gear' && (s.runed >= 1 || away || mend)
      ? `: ${[
          s.gear >= 1 ? `${formatNumber(Math.floor(s.gear))} iron` : '',
          s.runed >= 1 ? `${formatNumber(Math.floor(s.runed))} runed` : '',
          mend ? `${formatNumber(mend)} being mended` : '',
          away ? `${formatNumber(away)} out raiding` : '',
        ]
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
          : st.piece === 'runed'
            ? 'Swapping iron sets for runed ones.'
            : '';
  return `${formatNumber(have)} of ${formatNumber(keep)}${parts}. ${what}`.trim();
}
