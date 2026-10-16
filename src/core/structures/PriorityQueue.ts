import type { PathKey } from "../graph/pathKey";
import type { Ranked } from "./Snapshotable";

/**
 * The heap contract used by BaseCase (Algorithm 2). Any implementation with
 * these semantics is substitutable — binary, pairing, radix — without the
 * algorithm changing.
 */
export interface PriorityQueue<K> {
  readonly size: number;
  has(key: K): boolean;
  insert(key: K, rank: PathKey): void;
  decreaseKey(key: K, rank: PathKey): void;
  /** Precondition: `size > 0`. */
  extractMin(): Ranked<K>;
}

/** Heap entries as the inspector shows them: the d̂ part of each rank. */
export interface HeapEntrySnapshot {
  readonly key: number;
  readonly value: number;
}

export type HeapSnapshot = readonly HeapEntrySnapshot[];
