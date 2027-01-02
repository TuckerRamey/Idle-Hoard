// The Age of Dragons, on the Dragon tab: the season's four rivals, how the
// warren measures up, calling a moot, and who's entered in the pageant.

import { seasonPoints, wonIn } from '../game/ages';
import { gameNow } from '../game/clock';
import { formatHours } from '../game/format-time';
import { craftRate, sewingNow } from '../game/craft';
import { ahead, callMoot, chalicesWanted, feastMeat, mootBlocked, ourScore } from '../game/moots';
import { fullName } from '../game/named';
import { bedazzling, dazzle, enter, entrant, layerHours } from '../game/pageant';
import { type Contest, CONTEST_NAMES, CONTESTS, rivalIn, rivalScore, rivalSort } from '../game/rivals';
import { addChronicle, type GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { $, fillSelect, html, setBar, setDisabled, setHidden, setText, syncList } from './dom';
import { formatNumber } from './format';

const D = TUNING.dragons;

const UNIT: Record<Contest, string> = { hoard: 'worth, shine and all', wingspan: 'paces', warren: 'points', pageant: 'dazzle' };

const HOW: Record<Contest, string> = {
  hoard: '',
  wingspan: '',
  warren: ` A kobold is a point, and so is every ${D.pacesPerPoint} paces dug outside the lair.`,
  pageant: '',
};

export class RivalsView {
  private box = $('#rivals-box');
  private title = $('#rivals-title');
  private line = $('#rivals-line');
  private feast = $('#moot-now');
  private list = $('#rivals');
  private pick = $<HTMLSelectElement>('#entrant');
  private outfit = $('#entrant-line');

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
    onHome: () => void,
  ) {
    $('#age-home').addEventListener('click', onHome);
    this.pick.addEventListener('change', () => {
      enter(this.getState(), this.pick.value ? Number(this.pick.value) : null);
      this.onChange();
    });
  }

  update(now: number) {
    const s = this.getState();
    const open = s.legacy.age === 'dragons';
    setHidden(this.box, !open);
    if (!open) return;
    const { season } = s.legacy;
    const won = wonIn(s, season);
    setText(this.title, `The Age of Dragons, season ${season}`);
    const cups = chalicesWanted(season);
    setText(
      this.line,
      won === CONTESTS.length
        ? `The season is won. The next warren in this age starts season ${season + 1}, against bigger dragons. This run's cesrium counts ×${seasonPoints(s)}.`
        : `Four dragons are the best at something, and yours means to be better. Pride: ${formatNumber(s.moot.pride)}. It comes from beating places on raids, and most of all rivals' lairs. Calling a moot uses ${D.mootPride} pride, and the guests eat ${formatNumber(feastMeat(season))} meat (${formatNumber(Math.floor(s.res.meat))} in store)${cups ? ` off ${cups} iron chalices` : ''}. Contests won stay won in every later run. This run's cesrium counts ×${seasonPoints(s)}.`,
    );
    const f = s.moot.feast;
    setHidden(this.feast, !f);
    if (f)
      setText(
        this.feast,
        `A moot is under way, and the dragon is staying home for it. ${rivalIn(season, f.contest).name} concedes in ${formatHours((f.until - now) / 1000)}.`,
      );
    syncList(
      this.list,
      [...CONTESTS],
      (c) => c,
      (c) => this.row(c),
      (el, c) => this.fill(el, s, c),
    );
    this.pageant(s);
  }

  private row(c: Contest): HTMLElement {
    const li = html(
      '<li><div class="row-main"><div><b></b></div><div class="desc"></div><div class="bar"><div></div></div><div class="sub"></div></div><button type="button" class="small go">Call a moot</button></li>',
    );
    li.querySelector('.go')!.addEventListener('click', () => {
      const s = this.getState();
      const lines = callMoot(s, c, gameNow(s));
      if (!lines) return;
      for (const l of lines) addChronicle(s, gameNow(s), l);
      this.onChange();
    });
    return li;
  }

  private fill(li: HTMLElement, s: GameState, c: Contest) {
    const { season } = s.legacy;
    const rival = rivalIn(season, c);
    const theirs = rivalScore(season, c);
    const ours = ourScore(s, c);
    const blocked = mootBlocked(s, c);
    const won = blocked === 'Won.';
    setText(li.querySelector('b')!, `${CONTEST_NAMES[c]}${won ? ' · won' : ''}`);
    setText(
      li.querySelector('.desc')!,
      won
        ? `${rival.name}, ${rivalSort(rival)}, was beaten.`
        : `${rival.name}, ${rivalSort(rival)}: ${formatNumber(theirs)} ${UNIT[c]}. Yours: ${formatNumber(Math.floor(ours))}.${HOW[c]}`,
    );
    setHidden(li.querySelector('.bar')!, won);
    setBar(li.querySelector('.bar > div')!, ours / theirs);
    const sub = li.querySelector<HTMLElement>('.sub')!;
    setHidden(sub, won);
    setText(sub, ahead(s, c) ? (blocked ?? 'You would win.') : (blocked ?? ''));
    const go = li.querySelector<HTMLButtonElement>('.go')!;
    setHidden(go, won);
    setDisabled(go, !!blocked);
  }

  /** Who's entered, and where their dazzle comes from. */
  private pageant(s: GameState) {
    const k = entrant(s);
    const opts: [string, string][] = [['', s.named.length ? 'Nobody' : 'Nobody has a name yet']];
    for (const x of s.named) opts.push([String(x.id), fullName(x)]);
    fillSelect(this.pick, opts, k ? String(k.id) : '');
    if (!k) {
      setText(
        this.outfit,
        'Enter a kobold with a name. They keep their job. The makers sew sparkle onto them, they borrow finery off the hoard, and weird things start happening to them.',
      );
      return;
    }
    const d = dazzle(s);
    const P = D.pageant;
    const sewing = !bedazzling(s)
      ? ''
      : sewingNow(s) && craftRate(s) > 0
        ? ` The makers are sewing the next layer: ${formatHours((Math.max(0, layerHours(s) - s.moot.sewing) / craftRate(s)) * 3600)} to go.`
        : ` Makers with no kits or gear to make sew the next layer (${formatNumber(Math.ceil(layerHours(s)))} maker-hours, ${P.layerCost.iron} iron and ${P.layerCost.wood} mushroom wood).`;
    setText(
      this.outfit,
      `${formatNumber(d.total)} dazzle: ${d.layers} from ${s.moot.layers} layer${s.moot.layers === 1 ? '' : 's'} of sparkle, ${d.finery} from borrowed finery (${P.finery} for each kind of hoard piece there is), ${d.weird} from weird things happening to them.${sewing} Someone else can take over the outfit, but not the weird things.`,
    );
  }
}
