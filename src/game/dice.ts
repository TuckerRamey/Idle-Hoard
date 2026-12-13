// Small helpers for the game's dice (rng(state) in state.ts) and for list
// lookups that must succeed. With noUncheckedIndexedAccess on, `xs[i]` is
// `T | undefined`; these say "this is always there" and throw if it isn't,
// so a bug stops loudly where it happens instead of passing undefined along.

/** One item of a list, chosen by the dice. The list must not be empty. */
export function pick<T>(xs: readonly T[], rand: () => number): T {
  return nth(xs, Math.floor(rand() * xs.length) % xs.length);
}

/** Take one item out of a list, chosen by the dice. The list must not be empty. */
export function take<T>(xs: T[], rand: () => number): T {
  const i = Math.floor(rand() * xs.length) % xs.length;
  const x = nth(xs, i);
  xs.splice(i, 1);
  return x;
}

/** A whole number from lo to hi, both included. */
export function between(lo: number, hi: number, rand: () => number): number {
  return lo + Math.floor(rand() * (hi - lo + 1));
}

/** xs[i] for an index the caller knows is in range. */
export function nth<T>(xs: readonly T[], i: number): T {
  if (i < 0 || i >= xs.length) throw new RangeError(`Index ${i} is outside a list of ${xs.length}`);
  return xs[i] as T;
}

/** A value that must be there, like a table entry for a known id. */
export function must<T>(v: T | undefined, what: string): T {
  if (v === undefined) throw new Error(`Missing ${what}`);
  return v;
}
