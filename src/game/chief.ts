// The Chief: the ambitious kobold who found the egg. Just a name and a pair
// of claws: they scavenge copper by hand, but carry no stats or quirks, so
// the run's pacing comes from the warren alone.

export interface Chief {
  name: string;
}

export const KOBOLD_NAMES = [
  'Snik', 'Grisk', 'Vesk', 'Tazz', 'Mipp', 'Krag', 'Yizz', 'Durn', 'Skrit', 'Pell', 'Rakka', 'Zib', 'Ossa', 'Fenk', 'Quill', 'Brakk',
  'Nub', 'Grizzle', 'Tik', 'Wix', 'Morra', 'Sleck', 'Bix', 'Hask', 'Jorra', 'Kipp', 'Lirk', 'Nesh', 'Prog', 'Rusk', 'Shiv', 'Tuck',
  'Varra', 'Wendle', 'Yeek', 'Zorra', 'Drib', 'Gnash', 'Ittle', 'Krik', 'Mog', 'Plink', 'Scree', 'Torg', 'Umber', 'Vix',
];

export function randomName(rand: () => number): string {
  return KOBOLD_NAMES[Math.floor(rand() * KOBOLD_NAMES.length) % KOBOLD_NAMES.length];
}
