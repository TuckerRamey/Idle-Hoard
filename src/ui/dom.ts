/** The page's element for `sel`. Throws if index.html lacks it, so a renamed id fails at start-up rather than on a tap. */
export function $<T extends HTMLElement = HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`The page has no ${sel}`);
  return el;
}

/** Only touch the DOM when the text actually changed. */
export function setText(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

/**
 * Fill a progress bar (the inner div of a .bar) to `fraction`. It's drawn with
 * a transform, not a width, and without a transition, so a bar that moves
 * every second costs no layout and doesn't keep the page animating between ticks.
 */
export function setBar(el: HTMLElement, fraction: number) {
  const f = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0;
  const v = `scaleX(${f.toFixed(3)})`;
  if (el.style.transform !== v) el.style.transform = v;
}

export function setDisabled(el: HTMLButtonElement, v: boolean) {
  if (el.disabled !== v) el.disabled = v;
}

/** Two-tap confirm built into the button (no confirm() dialog, which some webviews block). */
export function confirmTap(btn: HTMLButtonElement, prompt: string): boolean {
  if (btn.dataset.armed === '1') {
    delete btn.dataset.armed;
    btn.textContent = btn.dataset.label ?? btn.textContent;
    return true;
  }
  btn.dataset.label ??= btn.textContent ?? '';
  btn.dataset.armed = '1';
  btn.textContent = prompt;
  setTimeout(() => {
    if (btn.dataset.armed === '1') {
      delete btn.dataset.armed;
      btn.textContent = btn.dataset.label ?? '';
    }
  }, 4000);
  return false;
}

/**
 * Keep a list's rows in step with `items`: rows are made once per key and
 * then only updated, so a list that changes every second costs no rebuild.
 */
export function syncList<T>(
  list: HTMLElement,
  items: T[],
  key: (item: T) => string,
  make: (item: T) => HTMLElement,
  update: (el: HTMLElement, item: T) => void,
) {
  const have = new Map<string, HTMLElement>();
  for (const el of Array.from(list.children) as HTMLElement[]) if (el.dataset.key) have.set(el.dataset.key, el);
  const want: HTMLElement[] = [];
  for (const item of items) {
    const k = key(item);
    let el = have.get(k);
    if (!el) {
      el = make(item);
      el.dataset.key = k;
    }
    have.delete(k);
    update(el, item);
    want.push(el);
  }
  for (const el of have.values()) el.remove();
  // put rows in order without touching ones already in place
  want.forEach((el, i) => {
    if (list.children[i] !== el) list.insertBefore(el, list.children[i] ?? null);
  });
}

/** Make an element from a little HTML, for row templates. */
export function html<T extends HTMLElement = HTMLElement>(markup: string): T {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as T;
}

/** An event listener that runs async work, so a failure is logged instead of lost. */
export function asyncHandler(fn: () => Promise<unknown>): () => void {
  return () => {
    fn().catch((e: unknown) => console.error(e));
  };
}

/** A caught error as text for the player. */
export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function setHidden(el: HTMLElement, v: boolean) {
  if (el.hidden !== v) el.hidden = v;
}

/**
 * Keeps a box from shrinking as its lines come and go, so whatever sits below
 * it stays put under the cursor. Call hold() after each update, and reset()
 * when the player does something that should let it shrink (a resize, closing
 * a section).
 */
export class HoldHeight {
  private held = 0;
  constructor(private el: HTMLElement) {}

  hold() {
    if (!this.el) return;
    const h = Math.max(this.held, this.el.offsetHeight);
    if (h === this.held) return;
    this.held = h;
    this.el.style.minHeight = `${h}px`;
  }

  reset() {
    if (!this.el) return;
    this.held = 0;
    this.el.style.minHeight = '';
    this.hold();
  }
}

/** A choice button with a bold name and a line of description, as the perk offers use. */
export function perkButton(name: string, text: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'perk';
  const n = document.createElement('b');
  n.textContent = name;
  const d = document.createElement('span');
  d.className = 'desc';
  d.textContent = text;
  b.append(n, d);
  return b;
}

/** Set a select's options (only when they change) and its value. */
export function fillSelect(el: HTMLSelectElement, opts: [string, string][], value: string) {
  const key = opts.map((o) => o.join('=')).join('|');
  if (el.dataset.key !== key) {
    el.dataset.key = key;
    el.replaceChildren(...opts.map(([v, t]) => new Option(t, v)));
  }
  if (el.value !== value) el.value = value;
}
