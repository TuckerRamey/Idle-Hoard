// Tiny pixel icons drawn inline, for numbers that would otherwise need a word.
// Each is built as SVG elements, so no markup is ever made from strings.

export type IconKind = 'wood' | 'stone' | 'kogoat' | 'snail';

interface PixelArt {
  rows: string[];
  colors: Record<string, string>;
  label: string;
}

const ICONS: Record<IconKind, PixelArt> = {
  /** Mushroom wood: a cut stalk with its cap. */
  wood: {
    rows: ['..rrrr..', '.rrwrrr.', 'rrrrrwrr', '..ssss..', '...ss...', '...ss...', '...ss...', '..ssss..'],
    colors: { r: '#b5562f', w: '#f0d8b0', s: '#d9b98a' },
    label: 'wood',
  },
  /** Stone: a grey lump. */
  stone: {
    rows: ['........', '...gg...', '..gllg..', '.glllgg.', '.gllgggg', 'ggggggdg', 'gdgggddg', '.dddddd.'],
    colors: { g: '#8b8496', l: '#b9b2c4', d: '#5e5868' },
    label: 'stone',
  },
  /** The Kogoat: horns, a white face and its pupils. */
  kogoat: {
    rows: ['.h....h.', '.hh..hh.', '..wwww..', '.wewwew.', '..wwww..', '..wnnw..', '...ww...', '...bb...'],
    colors: { h: '#8a6d4a', w: '#e8e2d4', e: '#3a2a1a', n: '#c99a8a', b: '#b9b0a0' },
    label: 'the Kogoat',
  },
  /** A snail: a spiral shell on a long, slow foot. */
  snail: {
    rows: ['........', '...ppp..', '..pllpp.', '..plpdp.', '..ppdpp.', 'e..ppp..', 'ffffffff', '.ffffff.'],
    colors: { p: '#9b6fb8', l: '#d8c2ea', d: '#5e3f78', f: '#a9c4a0', e: '#a9c4a0' },
    label: 'snails',
  },
};

const SVG = 'http://www.w3.org/2000/svg';

/** What an icon is read out as. */
export function iconLabel(kind: IconKind): string {
  return ICONS[kind].label;
}

/** A new 12-pixel icon element. */
export function icon(kind: IconKind): SVGSVGElement {
  const { rows, colors, label } = ICONS[kind];
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 8 8');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  svg.setAttribute('shape-rendering', 'crispEdges');
  const title = document.createElementNS(SVG, 'title');
  title.textContent = label;
  svg.append(title);
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      const fill = colors[c];
      if (!fill) return;
      const rect = document.createElementNS(SVG, 'rect');
      for (const [k, v] of [
        ['x', x],
        ['y', y],
        ['width', 1],
        ['height', 1],
        ['fill', fill],
      ] as const)
        rect.setAttribute(k, String(v));
      svg.append(rect);
    }),
  );
  return svg;
}
