import { compareKeys, type PathKey } from "../graph/pathKey";
import { createOpCounts, type OpCounts } from "../metrics/OpCounts";
import type { HeapSnapshot, PriorityQueue } from "./PriorityQueue";
import type { Ranked, Snapshotable } from "./Snapshotable";

interface Entry {
  key: number;
  rank: PathKey;
}

/**
 * Array-backed binary min-heap with a key -> index map for decrease-key,
 * ordered by full `PathKey` so equal lengths still extract deterministically.
 * Every rank comparison is charged to `ops.compare`.
 */
export class BinaryHeap implements PriorityQueue<number>, Snapshotable<HeapSnapshot> {
  private readonly entries: Entry[] = [];
  private readonly indexOf = new Map<number, number>();

  constructor(private readonly ops: OpCounts = createOpCounts()) {}

  get size(): number {
    return this.entries.length;
  }

  has(key: number): boolean {
    return this.indexOf.has(key);
  }

  insert(key: number, rank: PathKey): void {
    if (this.indexOf.has(key)) {
      this.decreaseKey(key, rank);
      return;
    }
    this.ops.insert++;
    this.entries.push({ key, rank });
    this.indexOf.set(key, this.entries.length - 1);
    this.siftUp(this.entries.length - 1);
  }

  decreaseKey(key: number, rank: PathKey): void {
    const i = this.indexOf.get(key);
    if (i === undefined) return;
    const entry = this.entries[i];
    this.ops.compare++;
    if (!entry || compareKeys(rank, entry.rank) > 0) return;
    this.ops.decreaseKey++;
    entry.rank = rank;
    this.siftUp(i);
  }

  extractMin(): Ranked<number> {
    const top = this.entries[0];
    if (!top) throw new RangeError("extractMin on an empty heap");
    this.ops.extract++;
    const last = this.entries.pop() as Entry;
    this.indexOf.delete(top.key);
    if (this.entries.length > 0) {
      this.entries[0] = last;
      this.indexOf.set(last.key, 0);
      this.siftDown(0);
    }
    return { key: top.key, rank: top.rank };
  }

  snapshot(): HeapSnapshot {
    return this.entries.map((e) => ({ key: e.key, value: e.rank.dist }));
  }

  private less(i: number, j: number): boolean {
    this.ops.compare++;
    return compareKeys((this.entries[i] as Entry).rank, (this.entries[j] as Entry).rank) < 0;
  }

  private swap(i: number, j: number): void {
    const a = this.entries[i] as Entry;
    const b = this.entries[j] as Entry;
    this.entries[i] = b;
    this.entries[j] = a;
    this.indexOf.set(b.key, i);
    this.indexOf.set(a.key, j);
  }

  private siftUp(start: number): void {
    let i = start;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(i, parent)) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  private siftDown(start: number): void {
    let i = start;
    for (;;) {
      const left = 2 * i + 1;
      const right = left + 1;
      let smallest = i;
      if (left < this.entries.length && this.less(left, smallest)) smallest = left;
      if (right < this.entries.length && this.less(right, smallest)) smallest = right;
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }
}
