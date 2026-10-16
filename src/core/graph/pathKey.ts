import { formatNumber } from "../util/format";
import { vertexLabel } from "./labels";
import type { VertexId } from "./types";

/**
 * Assumption 2.1 of the paper, made concrete: a path is ranked by the tuple
 * ⟨length, hop count, last vertex⟩, compared lexicographically. Two distinct
 * vertices therefore never tie, so every bound, separator and pull is strict —
 * which Lemma 3.3 and the correctness argument rely on. Ranking by hops before
 * vertex id keeps the order consistent with path structure even across
 * zero-weight edges, where length alone cannot tell a vertex from its parent.
 */
export interface PathKey {
  readonly dist: number;
  readonly hops: number;
  readonly vertex: number;
}

/** Above every vertex: the top-level bound B = ∞. */
export const INFINITE_KEY: PathKey = { dist: Infinity, hops: Infinity, vertex: Infinity };

export function pathKey(dist: number, hops: number, vertex: VertexId): PathKey {
  return { dist, hops, vertex };
}

/** Negative, zero or positive, like a sort comparator. Safe with infinities. */
export function compareKeys(a: PathKey, b: PathKey): number {
  if (a.dist !== b.dist) return a.dist < b.dist ? -1 : 1;
  if (a.hops !== b.hops) return a.hops < b.hops ? -1 : 1;
  if (a.vertex !== b.vertex) return a.vertex < b.vertex ? -1 : 1;
  return 0;
}

export const keyLess = (a: PathKey, b: PathKey): boolean => compareKeys(a, b) < 0;

export const keyAtMost = (a: PathKey, b: PathKey): boolean => compareKeys(a, b) <= 0;

/** `lo ≤ x < hi` — the half-open intervals of Algorithm 3. */
export const keyInRange = (x: PathKey, lo: PathKey, hi: PathKey): boolean =>
  keyAtMost(lo, x) && keyLess(x, hi);

export const minKey = (a: PathKey, b: PathKey): PathKey => (keyLess(b, a) ? b : a);

export const maxKey = (a: PathKey, b: PathKey): PathKey => (keyLess(a, b) ? b : a);

/** Appended to a relaxation note when lengths tie and Assumption 2.1 decides. */
export const TIE_NOTE = " · equal length, decided by ⟨hops, pred⟩";

/** Full form: `∞`, a bare length for a length-only bound, or `⟨len, hops, v⟩`. */
export function formatKey(key: PathKey): string {
  if (key.dist === Infinity) return "∞";
  if (!Number.isFinite(key.vertex)) return formatNumber(key.dist);
  return `⟨${formatNumber(key.dist)}, ${key.hops}, ${vertexLabel(key.vertex)}⟩`;
}

/**
 * Formats keys that are being compared with each other: bare lengths, except
 * that keys sharing a length are shown in full, since only there does the
 * tie-break decide anything.
 */
export function formatKeys(...keys: readonly PathKey[]): string[] {
  return keys.map((key) =>
    keys.some((other) => other !== key && other.dist === key.dist && key.dist !== Infinity)
      ? formatKey(key)
      : formatNumber(key.dist),
  );
}
