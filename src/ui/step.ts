// The "Move 1 / 5 / 20 / All" switch. Every list that moves kobolds has one;
// they share the same choice.

const SIZES = [1, 5, 20, Infinity];
let size = 1;
const pickers: HTMLElement[] = [];

function show() {
  for (const el of pickers)
    for (const b of el.querySelectorAll<HTMLButtonElement>('button'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.n) === size || (b.dataset.n === 'all' && size === Infinity)));
}

export function stepPicker(el: HTMLElement) {
  for (const n of SIZES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'small';
    b.dataset.n = n === Infinity ? 'all' : String(n);
    b.textContent = n === Infinity ? 'All' : String(n);
    b.addEventListener('click', () => {
      size = n;
      show();
    });
    el.append(b);
  }
  pickers.push(el);
  show();
}

export function stepSize(): number {
  return size;
}
