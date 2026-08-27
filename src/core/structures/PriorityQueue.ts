import type { KeyedValue } from "./Snapshotable";

/**
 * The heap contract used by BaseCase (Algorithm 2). Any implementation with
 * these semantics is substitutable — binary, pairing, radix — without the
 * algorithm changing.
 */
export interface PriorityQueue<K> {
  readonly size: number;
  has(key: K): boolean;
  insert(key: K, value: number): void;
  decreaseKey(key: K, value: number): void;
  /** Precondition: `size > 0`. */
  extractMin(): KeyedValue<K>;
}

export interface HeapEntrySnapshot {
  readonly key: number;
  readonly value: number;
}

export type HeapSnapshot = readonly HeapEntrySnapshot[];
