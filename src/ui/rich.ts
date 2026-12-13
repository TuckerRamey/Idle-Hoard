// A line of text with numbers and icons in it, described as data and built as
// elements: the testable way to show what used to be an HTML string.

import { icon, iconLabel, type IconKind } from './icons';

/** Plain text, a number (kept on one line, with an optional icon after it), or an icon on its own. */
export type Part = string | { num: string; icon?: IconKind } | { icon: IconKind };

/** The line as plain words, as a screen reader would read it. */
export function partsText(parts: readonly Part[]): string {
  return parts
    .map((p) => (typeof p === 'string' ? p : 'num' in p ? `${p.num}${p.icon ? ` ${iconLabel(p.icon)}` : ''}` : iconLabel(p.icon)))
    .join('');
}

/** Show `parts` in `el`, rebuilding only when they changed. */
export function setParts(el: HTMLElement, parts: readonly Part[]) {
  const key = JSON.stringify(parts);
  if (el.dataset.parts === key) return;
  el.dataset.parts = key;
  el.replaceChildren(
    ...parts.map((p) => {
      if (typeof p === 'string') return p;
      if (!('num' in p)) return icon(p.icon);
      const span = document.createElement('span');
      span.className = 'num';
      span.append(p.num);
      if (p.icon) span.append(icon(p.icon));
      return span;
    }),
  );
}
