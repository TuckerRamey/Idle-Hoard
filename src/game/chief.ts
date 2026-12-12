// The Chief: the ambitious kobold who found the egg. They scavenge copper by
// hand, and like an elder they pick up a habit on taking charge and another
// every few days (perks.ts). The Chief's habits are small and warren-wide.

export interface Chief {
  name: string;
  /** Epoch ms they took charge: their perk clock runs from here. */
  since?: number;
  /** Chief's perks taken (ids). */
  perks?: string[];
  /** Chief's perks on offer right now, waiting for the player to pick one. */
  offer?: string[];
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
  return KOBOLD_NAMES[Math.floor(rand() * KOBOLD_NAMES.length) % KOBOLD_NAMES.length];
}
