import type { PathKey } from "../graph/pathKey";
import type { KeyedValue, Ranked } from "./Snapshotable";

export interface PullResult<K> {
  /**
   * The separator the paper calls `x`: strictly above every pulled rank and
   * at most every rank left behind (ranks are unique under Assumption 2.1).
   */
  readonly separator: PathKey;
  readonly items: readonly Ranked<K>[];
}

/**
 * The data structure of Lemma 3.3: a partially sorted queue supporting
 * amortised-cheap `batchPrepend` alongside `insert`, and a `pull` that hands
 * back the M smallest keys plus a separator.
 *
 * BMSSP depends on this interface, not on `BlockQueue`. That is the seam a
 * parallel implementation would replace first — a concurrent or sharded queue
 * can be dropped in without touching Algorithm 3.
 */
export interface BoundedBatchQueue<K> {
  readonly size: number;
  isEmpty(): boolean;
  /** Returns false when an existing, at-least-as-good rank was kept. */
  insert(key: K, rank: PathKey): boolean;
  /** Returns how many distinct keys were actually prepended. */
  batchPrepend(items: readonly Ranked<K>[]): number;
  pull(): PullResult<K>;
}

/** Snapshots show each item's d̂ value; bounds keep their full rank. */
export interface BlockSnapshot {
  readonly capacity: number;
  readonly upperBound: PathKey;
  readonly size: number;
  /** D0 — batch-prepended blocks, holding the smallest values. */
  readonly prepended: readonly (readonly KeyedValue<number>[])[];
  /** D1 — inserted blocks, each carrying its own upper bound. */
  readonly inserted: readonly BoundedBlockSnapshot[];
}

export interface BoundedBlockSnapshot {
  readonly bound: PathKey;
  readonly items: readonly KeyedValue<number>[];
}
