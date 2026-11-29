// The Research tab: what's being worked on, what can be picked now, the next
// locked projects and what they need, and what's done.

import { gameNow } from '../game/clock';
import { resourceDef, type ResourceId } from '../game/data';
import { researchPacesLeft } from '../game/dragon';
import { food, roomOutput } from '../game/economy';
import { formatHours } from '../game/format-time';
import { available, BRANCHES, cancelResearch, inTree, isDone, timesDone, projectCost, RESEARCH, researchDef, researchOpen, shortOf, startResearch, type ResearchDef } from '../game/research';
import { addChronicle, type GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { $, html, setBar, setDisabled, setHidden, setText, syncList } from './dom';
import { formatNumber } from './format';

const branchName = (b: string) => BRANCHES.find((x) => x.id === b)?.name ?? '';

export class ResearchView {
  private line = $('#research-line');
  private cur = $('#research-current');
  private curName = $('#research-name');
  private curEta = $('#research-eta');
  private curBar = $('#research-current .bar > div');
  private list = $('#research');
  private doneBox = $('#research-done-box');
  private doneSummary = $('#research-done-summary');
  private doneList = $('#research-done');

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {
    $('#research-cancel').addEventListener('click', () => {
      if (cancelResearch(this.getState())) this.onChange();
    });
  }

  update(_now: number) {
    const s = this.getState();
    const rate = roomOutput(s, 'lab') * food(s).factor;
    if (!researchOpen(s)) {
      const r = researchPacesLeft(s);
      setText(this.line, r === null ? 'Once the egg hatches and grows a little, the dragon will teach the kobolds how to find things out.' : `When the dragon reaches ${TUNING.researchSize} paces (${formatNumber(s.dragon.size)} now) it will teach the kobolds the scientific method.`);
    } else
      setText(
        this.line,
        `The lab makes ${formatNumber(rate)} research an hour.${s.research.banked >= 0.1 ? ` ${formatNumber(s.research.banked)} saved up for the next project.` : ''} Every project done makes the rest take longer.`,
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
    const open = researchOpen(s) ? RESEARCH.filter((p) => available(s, p) && p.id !== c?.id) : [];
    // the next locked projects: anything with at least one of its needs done
    const next = researchOpen(s) ? RESEARCH.filter((p) => inTree(s, p) && !isDone(s, p.id) && !available(s, p) && p.requires.some((r) => isDone(s, r))) : [];
    syncList(this.list, [...open, ...next], (p) => p.id, (p) => this.row(p), (el, p) => this.fill(el, p, rate));
    const done = RESEARCH.filter((p) => isDone(s, p.id) && p.id !== 'scientific-method');
    setHidden(this.doneBox, !done.length);
    setText(this.doneSummary, `Done · ${done.length} of ${RESEARCH.filter((p) => inTree(s, p)).length - 1}`);
    syncList(this.doneList, done, (p) => p.id, () => document.createElement('li'), (el, p) => setText(el, `${p.name}${p.repeats && timesDone(s, p.id) > 1 ? ` ×${timesDone(s, p.id)}` : ''}: ${p.description}`));
  }

  private row(p: ResearchDef): HTMLElement {
    const li = html(`<li><div class="row-main"><div><b></b> <span class="desc branch"></span></div><div class="desc what"></div><div class="sub cost"></div></div><button type="button" class="small go">Start</button></li>`);
    li.querySelector('b')!.textContent = p.name;
    li.querySelector('.branch')!.textContent = branchName(p.branch);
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
    const res = (Object.entries(cost) as [ResourceId, number][]).map(([r, n]) => `${formatNumber(n)} ${resourceDef(r).name.toLowerCase()}`).join(', ');
    const time = rate > 0 ? `about ${formatHours((Math.max(0, points - s.research.banked) / rate) * 3600)}` : `${formatNumber(points)} research`;
    let text: string;
    if (!ok) text = `Needs ${p.requires.filter((r) => !isDone(s, r)).map((r) => researchDef(r)?.name ?? r).join(' and ')} first.`;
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
