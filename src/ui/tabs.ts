// Five tabs under the pinned top: Rooms, Expeditions, Dragon, Research and
// Kobolds. A tab only shows once there's something in it, a dot marks news,
// and the chosen tab is remembered. Settings opens from the gear.

import type { GameState } from '../game/state';
import { researchOpen } from '../game/research';
import { raidsOpen } from '../game/raids';
import { newRunsOpen } from '../game/legacy';
import { $ } from './dom';

export type TabId = 'rooms' | 'expeditions' | 'dragon' | 'research' | 'kobolds' | 'lineage' | 'settings';

const TABS: { id: TabId; name: string; shown: (s: GameState) => boolean }[] = [
  { id: 'rooms', name: 'Rooms', shown: () => true },
  { id: 'expeditions', name: 'Expeditions', shown: () => true },
  { id: 'dragon', name: 'Dragon', shown: (s) => s.dragon.hatched },
  { id: 'research', name: 'Research', shown: (s) => s.dragon.hatched },
  { id: 'kobolds', name: 'Kobolds', shown: () => true },
  { id: 'lineage', name: 'Lineage', shown: (s) => newRunsOpen(s) || s.legacy.run > 1 || s.legacy.milestones.length > 0 },
  { id: 'settings', name: 'Settings', shown: () => false },
];

const STORE_KEY = 'idle-hoard-tab';

function newsKey(s: GameState, tab: TabId): string {
  switch (tab) {
    case 'research':
      return `${researchOpen(s)}|${s.research.done.length}|${s.research.current ? '' : 'idle'}`;
    case 'expeditions':
      return `${s.discoveries.map((d) => d.id).join()}|${s.colonies.sites.length}|${s.explore.guarded.length}|${s.explore.raid ? 'away' : 'home'}`;
    case 'dragon':
      return `${raidsOpen(s)}|${s.dragon.raid ? 'away' : 'home'}`;
    case 'kobolds':
      return `${s.named.length}|${s.named.filter((k) => k.elderSince !== null).length}|${Object.keys(s.fears).length}|${Object.keys(s.oddities).length}|${Object.keys(s.legacy.lore).length}|${s.named.filter((k) => k.offer.length).length}|${Object.values(s.candidates).flat().length}|${s.chief?.offer?.length ?? 0}`;
    case 'lineage':
      return `${s.legacy.milestones.length}`;
    default:
      return '';
  }
}

export class TabsView {
  private nav = $('#tabs');
  private buttons = new Map<TabId, HTMLButtonElement>();
  private panels = new Map<TabId, HTMLElement>();
  private seen = new Map<TabId, string>();
  private news = new Set<TabId>();
  private active: TabId;
  private before: TabId = 'rooms';
  /** Called when the player opens a tab, so the page can fill it in at once. */
  onOpen: (id: TabId) => void = () => {};

  constructor(private getState: () => GameState) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORE_KEY);
    } catch {
      /* no storage */
    }
    this.active = saved !== 'settings' && TABS.some((t) => t.id === saved) ? (saved as TabId) : 'rooms';
    const row = this.nav.querySelector('.tabs')!;
    for (const t of TABS) {
      const panel = document.querySelector<HTMLElement>(`.tab-panel[data-tab="${t.id}"]`)!;
      panel.id = `tab-${t.id}`;
      panel.setAttribute('role', 'tabpanel');
      this.panels.set(t.id, panel);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tab';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', panel.id);
      const name = document.createElement('span');
      name.className = 'tab-name';
      name.textContent = t.name;
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.setAttribute('aria-hidden', 'true');
      b.append(name, dot);
      b.addEventListener('click', () => this.choose(t.id));
      this.buttons.set(t.id, b);
      if (t.id !== 'settings') row.append(b);
    }
  }

  /** The tab on show: the chosen one, or Rooms while the chosen one isn't open yet. */
  get open(): TabId {
    const s = this.getState();
    const t = TABS.find((x) => x.id === this.active);
    return this.active === 'settings' || t?.shown(s) ? this.active : 'rooms';
  }

  toggleSettings() {
    this.choose(this.active === 'settings' ? this.before : 'settings');
  }

  choose(id: TabId) {
    if (id === 'settings' && this.active !== 'settings') this.before = this.active;
    this.active = id;
    this.news.delete(id);
    try {
      localStorage.setItem(STORE_KEY, id);
    } catch {
      /* fine */
    }
    this.update();
    this.onOpen(this.open);
  }

  update() {
    const s = this.getState();
    this.nav.hidden = !s.chief;
    const shown = TABS.filter((t) => t.shown(s)).map((t) => t.id);
    const active = this.open;
    for (const t of TABS) {
      const key = newsKey(s, t.id);
      const before = this.seen.get(t.id);
      if (before !== undefined && before !== key && t.id !== active) this.news.add(t.id);
      this.seen.set(t.id, key);
      const b = this.buttons.get(t.id)!;
      const on = t.id === active;
      if (b.hidden !== !shown.includes(t.id)) b.hidden = !shown.includes(t.id);
      b.setAttribute('aria-selected', String(on));
      b.classList.toggle('on', on);
      b.classList.toggle('news', this.news.has(t.id));
      const panel = this.panels.get(t.id)!;
      const hide = !s.chief || !on;
      if (panel.classList.contains('off') !== hide) panel.classList.toggle('off', hide);
    }
    document.querySelector('#settings-open')?.setAttribute('aria-pressed', String(active === 'settings'));
  }
}
