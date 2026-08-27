import type { KeyedValue } from "./Snapshotable";

export interface PullResult<K> {
  /** The separator value the paper calls `x`: an upper bound on what was pulled. */
  readonly separator: number;
  readonly items: readonly KeyedValue<K>[];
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
  /** Returns false when an existing, at-least-as-good value was kept. */
  insert(key: K, value: number): boolean;
  /** Returns how many distinct keys were actually prepended. */
  batchPrepend(pairs: readonly KeyedValue<K>[]): number;
  pull(): PullResult<K>;
}

export interface BlockSnapshot {
  readonly capacity: number;
  readonly upperBound: number;
  readonly size: number;
  /** D0 — batch-prepended blocks, holding the smallest values. */
  readonly prepended: readonly (readonly KeyedValue<number>[])[];
  /** D1 — inserted blocks, each carrying its own upper bound. */
  readonly inserted: readonly BoundedBlockSnapshot[];
}

export interface BoundedBlockSnapshot {
  readonly bound: number;
  readonly items: readonly KeyedValue<number>[];
}
