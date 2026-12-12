// Long work done a slice at a time, so the page can draw and take taps in
// between (catching up on a day away can take a phone several seconds).

/**
 * Call `step` until it returns true, giving the page back every `budgetMs`.
 * Each slice always runs at least one step, so the work always moves on.
 * Resolves once a step returns true; rejects if a step throws.
 */
export function runInSlices(
  step: () => boolean,
  budgetMs: number,
  clock: () => number = () => performance.now(),
  defer: (next: () => void) => void = (next) => setTimeout(next, 0),
): Promise<void> {
  return new Promise((resolve, reject) => {
    const slice = () => {
      try {
        const until = clock() + budgetMs;
        do {
          if (step()) return resolve();
        } while (clock() < until);
        defer(slice);
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    };
    slice();
  });
}
