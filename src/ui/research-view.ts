// The Research tab: what's being worked on, then one folding section per
// category. Each holds what can be picked now, the next locked projects and
// what they need, and that category's done projects. A category shows once it
// has something in it, and the ones folded stay folded.

import { gameNow } from '../game/clock';
import { resourceDef, type ResourceId } from '../game/data';
import { researchPacesLeft } from '../game/dragon';
import { food, roomOutput } from '../game/economy';
import { formatHours } from '../game/format-time';
import {
  available,
  BRANCHES,
  type Branch,
  cancelResearch,
  inTree,
  isDone,
  timesDone,
  projectCost,
  RESEARCH,
  researchDef,
  researchOpen,
  shortOf,
  startResearch,
  type ResearchDef,
} from '../game/research';
import { addChronicle, type GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { $, html, setBar, setDisabled, setHidden, setText, syncList } from './dom';
import { formatNumber } from './format';

const FOLD_KEY = 'idle-hoard-research-folded';

interface Section {
  box: HTMLDetailsElement;
  head: HTMLElement;
  count: HTMLElement;
  list: HTMLElement;
  doneBox: HTMLDetailsElement;
  doneSummary: HTMLElement;
  doneList: HTMLElement;
}

export class ResearchView {
  private line = $('#research-line');
  private cur = $('#research-current');
  private curName = $('#research-name');
  private curEta = $('#research-eta');
  private curBar = $('#research-current .bar > div');
  private sections = new Map<Branch, Section>();
  private folded = new Set<string>();

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {
    $('#research-cancel').addEventListener('click', () => {
      if (cancelResearch(this.getState())) this.onChange();
    });
    try {
      for (const b of JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]') as string[]) this.folded.add(b);
    } catch {
      /* no storage */
    }
    const root = $('#research-sections');
    for (const b of BRANCHES) {
      const box = html<HTMLDetailsElement>(
        `<details class="research-cat"><summary><b></b> <span class="desc count"></span></summary><ul class="list"></ul><details class="folded done" hidden><summary></summary><ul class="list compact"></ul></details></details>`,
      );
      box.open = !this.folded.has(b.id);
      box.hidden = true;
      box.querySelector('b')!.textContent = b.name;
      box.addEventListener('toggle', () => {
        if (box.open) this.folded.delete(b.id);
        else this.folded.add(b.id);
        try {
          localStorage.setItem(FOLD_KEY, JSON.stringify([...this.folded]));
        } catch {
          /* no storage */
        }
      });
      root.appendChild(box);
      const doneBox = box.querySelector('.done') as HTMLDetailsElement;
      this.sections.set(b.id, {
        box,
        head: box.querySelector(':scope > summary')!,
        count: box.querySelector('.count')!,
        list: box.querySelector(':scope > ul')!,
        doneBox,
        doneSummary: doneBox.querySelector('summary')!,
        doneList: doneBox.querySelector('ul')!,
      });
    }
  }

  update(_now: number) {
    const s = this.getState();
    const rate = roomOutput(s, 'lab') * food(s).factor;
    if (!researchOpen(s)) {
      const r = researchPacesLeft(s);
      setText(
        this.line,
        r === null
          ? 'Once the egg hatches and grows a little, the dragon will teach the kobolds how to find things out.'
          : `When the dragon reaches ${TUNING.researchSize} paces (${formatNumber(s.dragon.size)} now) it will teach the kobolds the scientific method.`,
      );
    } else
      setText(
        this.line,
        `The lab makes ${formatNumber(rate)} research an hour.${s.research.banked >= 0.1 ? ` ${formatNumber(s.research.banked)} saved up for the next project.` : ''} Projects further down the tree cost more.`,
      );
    const c = s.research.current;
    setHidden(this.cur, !c);
    if (c) {
      const def = researchDef(c.id)!;
      setText(this.curName, def.name);
      const left = c.need - c.have - s.research.banked;
      setText(this.curEta, rate > 0 ? `about ${formatHours((Math.max(0, left) / rate) * 3600)} to go` : 'nobody in the lab');
      setBar(this.curBar, c.have / c.need);
    }
    const isOpen = researchOpen(s);
    for (const b of BRANCHES) {
      const sec = this.sections.get(b.id)!;
      const all = isOpen ? RESEARCH.filter((p) => p.branch === b.id && inTree(s, p)) : [];
      const open = all.filter((p) => available(s, p) && p.id !== c?.id);
      // the next locked projects: anything with at least one of its needs done
      const next = all.filter((p) => !isDone(s, p.id) && !available(s, p) && p.requires.some((r) => isDone(s, r)));
      const done = all.filter((p) => isDone(s, p.id));
      const ready = open.filter((p) => !shortOf(s, p).length).length;
      setHidden(sec.box, !open.length && !next.length && !done.length);
      sec.head.classList.toggle('ready', ready > 0 && !c);
      setText(sec.count, `· ${ready ? `${ready} ready · ` : ''}${done.length} of ${all.length} done`);
      syncList(
        sec.list,
        [...open, ...next],
        (p) => p.id,
        (p) => this.row(p),
        (el, p) => this.fill(el, p, rate),
      );
      setHidden(sec.doneBox, !done.length);
      setText(sec.doneSummary, `Done · ${done.length}`);
      syncList(
        sec.doneList,
        done,
        (p) => p.id,
        () => document.createElement('li'),
        (el, p) => setText(el, `${p.name}${p.repeats && timesDone(s, p.id) > 1 ? ` ×${timesDone(s, p.id)}` : ''}: ${p.description}`),
      );
    }
  }

  private row(p: ResearchDef): HTMLElement {
    const li = html(
      `<li><div class="row-main"><div><b></b> <span class="desc run"></span></div><div class="desc what"></div><div class="sub cost"></div></div><button type="button" class="small go">Start</button></li>`,
    );
    li.querySelector('b')!.textContent = p.name;
    li.querySelector('.run')!.textContent = p.fromRun ? `from run ${p.fromRun}` : '';
    li.querySelector('.what')!.textContent = p.description;
    li.querySelector('.go')!.addEventListener('click', () => {
      const s = this.getState();
      const before = timesDone(s, p.id);
      if (!startResearch(s, p.id)) return;
      if (timesDone(s, p.id) > before) addChronicle(s, gameNow(this.getState()), p.doneText);
      this.onChange();
    });
    return li;
  }

  private fill(li: HTMLElement, p: ResearchDef, rate: number) {
    const s = this.getState();
    const ok = available(s, p);
    li.classList.toggle('locked', !ok);
    const { points, cost } = projectCost(s, p);
    const res = (Object.entries(cost) as [ResourceId, number][])
      .map(([r, n]) => `${formatNumber(n)} ${resourceDef(r).name.toLowerCase()}`)
      .join(', ');
    const time =
      rate > 0 ? `about ${formatHours((Math.max(0, points - s.research.banked) / rate) * 3600)}` : `${formatNumber(points)} research`;
    let text: string;
    if (!ok)
      text = `Needs ${p.requires
        .filter((r) => !isDone(s, r))
        .map((r) => researchDef(r)?.name ?? r)
        .join(' and ')} first.`;
    else {
      const short = shortOf(s, p);
      text = `${time}${res ? `, and ${res} up front` : ''}.${short.length ? ` Short of ${short.map((r) => resourceDef(r).name.toLowerCase()).join(' and ')}.` : ''}`;
    }
    setText(li.querySelector('.cost')!, text);
    const go = li.querySelector('.go') as HTMLButtonElement;
    setHidden(go, !ok);
    setDisabled(go, !ok || !!s.research.current || shortOf(s, p).length > 0);
  }
}
