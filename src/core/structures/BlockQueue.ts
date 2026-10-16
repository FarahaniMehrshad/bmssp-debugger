import { compareKeys, keyAtMost, keyLess, type PathKey } from "../graph/pathKey";
import { createOpCounts, type OpCounts } from "../metrics/OpCounts";
import type { BlockSnapshot, BoundedBatchQueue, PullResult } from "./BoundedBatchQueue";
import type { KeyedValue, Ranked, Snapshotable } from "./Snapshotable";

interface Entry {
  key: number;
  rank: PathKey;
}

interface BoundedBlock {
  bound: PathKey;
  items: Entry[];
}

/** Ranks are unique per vertex, so this is a strict total order on entries. */
const byRank = (a: Entry, b: Entry): number => compareKeys(a.rank, b.rank) || a.key - b.key;

/**
 * Block-list realisation of Lemma 3.3.
 *
 * Two zones: `prepended` (D0) receives whole batches at the front and always
 * holds the smallest values; `inserted` (D1) is a sequence of blocks with
 * non-decreasing upper bounds that split when they exceed `capacity`.
 *
 * Rank comparisons (including those inside sorts) are charged to
 * `ops.compare`; linear key searches are charged to `ops.scan`.
 */
export class BlockQueue implements BoundedBatchQueue<number>, Snapshotable<BlockSnapshot> {
  private readonly capacity: number;
  private readonly upperBound: PathKey;
  private prepended: Entry[][] = [];
  private inserted: BoundedBlock[];
  private readonly rankOf = new Map<number, PathKey>();
  private readonly byRank: (a: Entry, b: Entry) => number;

  constructor(
    capacity: number,
    upperBound: PathKey,
    private readonly ops: OpCounts = createOpCounts(),
  ) {
    this.byRank = (a, b) => {
      ops.compare++;
      return byRank(a, b);
    };
    this.capacity = Math.max(1, capacity | 0);
    this.upperBound = upperBound;
    this.inserted = [{ bound: upperBound, items: [] }];
  }

  get size(): number {
    let total = 0;
    for (const block of this.prepended) total += block.length;
    for (const block of this.inserted) total += block.items.length;
    return total;
  }

  isEmpty(): boolean {
    return this.size === 0;
  }

  insert(key: number, rank: PathKey): boolean {
    const previous = this.rankOf.get(key);
    if (previous !== undefined) {
      this.ops.compare++;
      if (keyAtMost(previous, rank)) return false;
      this.removeKey(key);
    }
    this.rankOf.set(key, rank);
    this.ops.insert++;

    let index = this.inserted.findIndex((block) => {
      this.ops.compare++;
      return keyAtMost(rank, block.bound);
    });
    if (index < 0) index = this.inserted.length - 1;
    const block = this.inserted[index] as BoundedBlock;
    block.items.push({ key, rank });
    block.items.sort(this.byRank);
    if (block.items.length > this.capacity) this.split(index);
    return true;
  }

  batchPrepend(items: readonly Ranked<number>[]): number {
    const staged = new Map<number, PathKey>();
    for (const { key, rank } of items) {
      const current = this.rankOf.get(key);
      if (current !== undefined) this.ops.compare++;
      // An existing rank that is at least as good wins, unless this key was
      // already accepted earlier in the same batch (in which case it has
      // already left the blocks and must be re-landed).
      if (current !== undefined && keyAtMost(current, rank) && !staged.has(key)) continue;
      if (current !== undefined) this.removeKey(key);
      const best = staged.get(key);
      if (best !== undefined) this.ops.compare++;
      if (best === undefined || keyLess(rank, best)) staged.set(key, rank);
    }

    const entries: Entry[] = [...staged.entries()]
      .map(([key, rank]) => ({ key, rank }))
      .sort(this.byRank);
    if (entries.length === 0) return 0;
    this.ops.insert += entries.length;

    for (const entry of entries) this.rankOf.set(entry.key, entry.rank);

    const blocks: Entry[][] = [];
    if (entries.length <= this.capacity) {
      blocks.push(entries);
    } else {
      const chunk = Math.max(1, Math.ceil(this.capacity / 2));
      for (let i = 0; i < entries.length; i += chunk) blocks.push(entries.slice(i, i + chunk));
    }
    this.prepended = blocks.concat(this.prepended);
    return entries.length;
  }

  pull(): PullResult<number> {
    const candidates = [
      ...this.collectPrefix(this.prepended),
      ...this.collectPrefix(this.inserted.map((b) => b.items)),
    ].sort(this.byRank);

    const exhausted = this.size <= this.capacity;
    const chosen = exhausted ? candidates.slice() : candidates.slice(0, this.capacity);

    this.ops.extract += chosen.length;
    for (const entry of chosen) this.removeEntry(entry);
    const remaining = exhausted ? null : this.minRemaining();
    for (const entry of chosen) this.rankOf.delete(entry.key);
    this.compact();

    return {
      separator: remaining ?? this.upperBound,
      items: chosen.map((e) => ({ key: e.key, rank: e.rank })),
    };
  }

  snapshot(): BlockSnapshot {
    const copy = (items: readonly Entry[]): KeyedValue<number>[] =>
      items.map((e) => ({ key: e.key, value: e.rank.dist }));
    return {
      capacity: this.capacity,
      upperBound: this.upperBound,
      size: this.size,
      prepended: this.prepended.map(copy),
      inserted: this.inserted.map((block) => ({ bound: block.bound, items: copy(block.items) })),
    };
  }

  /** Walks blocks front to back until at least `capacity` items are gathered. */
  private collectPrefix(blocks: readonly (readonly Entry[])[]): Entry[] {
    const out: Entry[] = [];
    for (const block of blocks) {
      if (block.length === 0) continue;
      out.push(...block);
      if (out.length >= this.capacity) break;
    }
    return out;
  }

  private split(index: number): void {
    const block = this.inserted[index] as BoundedBlock;
    const middle = Math.ceil(block.items.length / 2);
    const low = block.items.slice(0, middle);
    const high = block.items.slice(middle);
    const lowBound = high.length > 0 ? (high[0] as Entry).rank : block.bound;
    this.inserted.splice(
      index,
      1,
      { bound: lowBound, items: low },
      { bound: block.bound, items: high },
    );
  }

  private removeKey(key: number): void {
    for (const block of this.prepended) {
      const i = block.findIndex((e) => e.key === key);
      this.ops.scan += i >= 0 ? i + 1 : block.length;
      if (i >= 0) {
        block.splice(i, 1);
        return;
      }
    }
    for (const block of this.inserted) {
      const i = block.items.findIndex((e) => e.key === key);
      this.ops.scan += i >= 0 ? i + 1 : block.items.length;
      if (i >= 0) {
        block.items.splice(i, 1);
        return;
      }
    }
  }

  private removeEntry(entry: Entry): void {
    this.removeKey(entry.key);
  }

  private minRemaining(): PathKey | null {
    let min: PathKey | null = null;
    const visit = (e: Entry): void => {
      if (min !== null) this.ops.compare++;
      if (min === null || keyLess(e.rank, min)) min = e.rank;
    };
    for (const block of this.prepended) block.forEach(visit);
    for (const block of this.inserted) block.items.forEach(visit);
    return min;
  }

  private compact(): void {
    this.prepended = this.prepended.filter((block) => block.length > 0);
    const kept = this.inserted.filter((block) => block.items.length > 0);
    this.inserted = kept.length > 0 ? kept : [{ bound: this.upperBound, items: [] }];
  }
}
