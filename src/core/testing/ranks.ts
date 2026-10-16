import { pathKey, type PathKey } from "../graph/pathKey";
import type { Ranked } from "../structures/Snapshotable";

/** A vertex rank for structure tests: length `dist`, tie-broken by `key`. */
export const rank = (dist: number, key: number): PathKey => pathKey(dist, 0, key);

/** A length-only bound, above every vertex at that length. */
export const lengthBound = (dist: number): PathKey => ({ dist, hops: Infinity, vertex: Infinity });

export const ranked = (key: number, dist: number): Ranked<number> => ({ key, rank: rank(dist, key) });

export const dists = (items: readonly Ranked<number>[]): number[] => items.map((i) => i.rank.dist);

export const keys = (items: readonly Ranked<number>[]): number[] => items.map((i) => i.key);
