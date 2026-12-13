// The chronicle: a story log of what happened, newest first, in a fixed-height
// box that scrolls, so new lines don't push the rest of the page around.

import { CHRONICLE_MAX, type GameState } from '../game/state';
import { $, setText, syncList } from './dom';

const SHOWN = CHRONICLE_MAX;

export function timeAgo(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export class ChronicleView {
  private list = $('#chronicle');
  private key = '';

  constructor(private getState: () => GameState) {}

  update(now: number) {
    const entries = this.getState().chronicle.slice(-SHOWN).reverse();
    // re-render when entries change, or once a minute so the "ago" labels stay right
    const key = `${entries.length}|${entries[0]?.t}|${entries[0]?.text}|${Math.floor(now / 60000)}`;
    if (key === this.key) return;
    this.key = key;
    // lines stay put and only their "ago" labels change, so a text selection survives
    const rows = keyed(entries);
    syncList(
      this.list,
      rows,
      (r) => r.key,
      (r) => {
        const li = document.createElement('li');
        const when = document.createElement('span');
        when.className = 'when';
        li.append(r.e.text, ' ', when);
        return li;
      },
      (li, r) => {
        li.classList.toggle('latest', r === rows[0]);
        setText(li.querySelector('.when')!, timeAgo(now - r.e.t));
      },
    );
  }
}

type Entry = GameState['chronicle'][number];

/** A stable key for each line: its time and text, counted when the same line comes twice. */
export function keyed(entries: readonly Entry[]): { e: Entry; key: string }[] {
  const seen = new Map<string, number>();
  return entries.map((e) => {
    const base = `${e.t}|${e.text}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return { e, key: `${base}|${n}` };
  });
}
