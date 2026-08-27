/**
 * Deterministic pseudo-random source.
 *
 * The algorithm layer never reaches for `Math.random`; anything stochastic
 * (graph generation, layout jitter) takes an `Rng` so every run is
 * reproducible from a seed.
 */
export type Rng = () => number;

/** mulberry32 — small, fast, good enough for fixtures and layout. */
export function mulberry32(seed: number): Rng {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [lo, hi] inclusive. */
export function randomInt(rng: Rng, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

/** Fisher-Yates, in place. */
export function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = items[i];
    const b = items[j];
    items[i] = b;
    items[j] = a;
  }
  return items;
}
