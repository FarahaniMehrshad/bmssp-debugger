import type { BmsspParameters } from "../algorithm/ExecutionContext";

/**
 * The parameters the paper's O(m log^{2/3} n) bound is stated for:
 * k = ⌊log^{1/3} n⌋ and t = ⌊log^{2/3} n⌋ (log base 2), each at least 1.
 */
export function paperParameters(n: number): BmsspParameters {
  const log = Math.log2(Math.max(2, n));
  return {
    k: Math.max(1, Math.floor(Math.cbrt(log))),
    t: Math.max(1, Math.floor(Math.cbrt(log) ** 2)),
  };
}

/**
 * Sizes from `from` to `to` (inclusive, when it lands on the grid) spaced
 * evenly on a log scale with `perDoubling` points per factor of two.
 */
export function geometricSizes(from: number, to: number, perDoubling = 1): number[] {
  if (from < 2 || to < from || perDoubling < 1) return [];
  const sizes: number[] = [];
  const steps = Math.round(Math.log2(to / from) * perDoubling);
  for (let i = 0; i <= steps; i++) {
    const n = Math.round(from * 2 ** (i / perDoubling));
    if (sizes[sizes.length - 1] !== n) sizes.push(n);
  }
  return sizes;
}
