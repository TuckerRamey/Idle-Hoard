// The Chief: the ambitious kobold who found the egg, and leads every warren.
// They scavenge copper by hand.

import { pick } from './dice';

export interface Chief {
  name: string;
}

export const KOBOLD_NAMES = [
  'Snik',
  'Grisk',
  'Vesk',
  'Tazz',
  'Mipp',
  'Krag',
  'Yizz',
  'Durn',
  'Skrit',
  'Pell',
  'Rakka',
  'Zib',
  'Ossa',
  'Fenk',
  'Quill',
  'Brakk',
  'Nub',
  'Grizzle',
  'Tik',
  'Wix',
  'Morra',
  'Sleck',
  'Bix',
  'Hask',
  'Jorra',
  'Kipp',
  'Lirk',
  'Nesh',
  'Prog',
  'Rusk',
  'Shiv',
  'Tuck',
  'Varra',
  'Wendle',
  'Yeek',
  'Zorra',
  'Drib',
  'Gnash',
  'Ittle',
  'Krik',
  'Mog',
  'Plink',
  'Scree',
  'Torg',
  'Umber',
  'Vix',
];

export function randomName(rand: () => number): string {
  return pick(KOBOLD_NAMES, rand);
}
