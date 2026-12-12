// Small helpers for writing game text with the right little words.

/** "a copper seam", "an iron seam". */
export function aOrAn(s: string): string {
  return `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;
}

/**
 * A room's name lower-cased, with the article it takes: "an archive",
 * "a kitchen", "ash pits" (every room name ending in s is a plural),
 * "the watch".
 */
export function aRoom(name: string): string {
  const n = name.toLowerCase();
  if (n.startsWith('the ')) return n;
  if (n.endsWith('s')) return n;
  return aOrAn(n);
}

/** 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th ... 21st, 22nd, 23rd. */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

/** A room's name lower-cased for after "the": "archive", "ash pits", "watch" (not "the the watch"). */
export function bareRoom(name: string): string {
  return name.toLowerCase().replace(/^the /, '');
}
