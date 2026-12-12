// Tiny pixel icons drawn inline, for numbers that would otherwise need a word.

const px = (rows: string[], colors: Record<string, string>, label: string) => {
  const rects: string[] = [];
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => colors[c] && rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${colors[c]}"/>`)),
  );
  return `<svg class="icon" viewBox="0 0 8 8" width="12" height="12" role="img" aria-label="${label}" shape-rendering="crispEdges"><title>${label}</title>${rects.join('')}</svg>`;
};

/** Mushroom wood: a cut stalk with its cap. */
export const WOOD_ICON = px(
  ['..rrrr..', '.rrwrrr.', 'rrrrrwrr', '..ssss..', '...ss...', '...ss...', '...ss...', '..ssss..'],
  { r: '#b5562f', w: '#f0d8b0', s: '#d9b98a' },
  'wood',
);

/** Stone: a grey lump. */
export const STONE_ICON = px(
  ['........', '...gg...', '..gllg..', '.glllgg.', '.gllgggg', 'ggggggdg', 'gdgggddg', '.dddddd.'],
  { g: '#8b8496', l: '#b9b2c4', d: '#5e5868' },
  'stone',
);

/** The Kogoat: horns, a white face and its pupils. */
export const KOGOAT_ICON = px(
  ['.h....h.', '.hh..hh.', '..wwww..', '.wewwew.', '..wwww..', '..wnnw..', '...ww...', '...bb...'],
  { h: '#8a6d4a', w: '#e8e2d4', e: '#3a2a1a', n: '#c99a8a', b: '#b9b0a0' },
  'the Kogoat',
);

/** A snail: a spiral shell on a long, slow foot. */
export const SNAIL_ICON = px(
  ['........', '...ppp..', '..pllpp.', '..plpdp.', '..ppdpp.', 'e..ppp..', 'ffffffff', '.ffffff.'],
  { p: '#9b6fb8', l: '#d8c2ea', d: '#5e3f78', f: '#a9c4a0', e: '#a9c4a0' },
  'snails',
);
