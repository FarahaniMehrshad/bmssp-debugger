import { compareKeys, keyAtMost, keyLess, type PathKey } from "../graph/pathKey";
import { createOpCounts, type OpCounts } from "../metrics/OpCounts";
import type { BlockSnapshot, BoundedBatchQueue, PullResult } from "./BoundedBatchQueue";
import { selectKth } from "./select";
import type { KeyedValue, Ranked, Snapshotable } from "./Snapshotable";

interface Block {
  /** 0: batch-prepended (D0), 1: inserted (D1). */
  readonly zone: 0 | 1;
  /** D1 only: every item ranks at most this, and above the previous block's bound. */
  bound: PathKey;
  /** Unsorted — Lemma 3.3 never needs order inside a block. */
  items: Entry[];
}

interface Entry {
  readonly key: number;
  readonly rank: PathKey;
  block: Block;
  /** Index in `block.items`, kept current so removal is a swap-and-pop. */
  slot: number;
}

/**
 * The block-list structure of Lemma 3.3 (Duan et al.), with its stated costs:
 *
 * - `insert` — binary search over D1's block bounds, append to that block, and
 *   split around the median (linear selection) once it exceeds M. Splits are
 *   paid for by the M/2 inserts between them: O(log(N/M)) amortised.
 * - delete (when a key improves) — a key → (block, slot) index makes it O(1).
 * - `batchPrepend` of L items — one block if L ≤ M, else recursive median
 *   splits into blocks of ≤ ⌈M/2⌉: O(L·log(L/M)).
 * - `pull` — gathers block prefixes of D0 and D1 holding ≥ M items each and
 *   selects the M smallest in linear time; the separator comes from the
 *   unchosen candidates and the first untouched block of each zone, since
 *   blocks are ordered. O(M) amortised. Items come back unordered.
 *
 * D0 is a stack whose top (array end) is the front of the queue. D1 is an
 * array ordered by strictly increasing bound; its last block keeps the
 * structure's upper bound B and is never dropped, so every rank has a home.
 * Splicing a block in or out of D1 shifts O(N/M) references, once per split or
 * emptied block — amortised over the ≥ M/2 operations that cause it.
 *
 * Every rank comparison is charged to `ops.compare`; items walked while
 * gathering candidates or re-homing entries, and blocks shifted or skipped,
 * are charged to `ops.scan`.
 */
export class BlockQueue implements BoundedBatchQueue<number>, Snapshotable<BlockSnapshot> {
  private readonly capacity: number;
  private readonly upperBound: PathKey;
  private readonly d0: Block[] = [];
  private readonly d1: Block[];
  private readonly entryOf = new Map<number, Entry>();
  private count = 0;
  private readonly compareRanks: (a: PathKey, b: PathKey) => number;
  private readonly compareEntries: (a: Entry, b: Entry) => number;

  constructor(
    capacity: number,
    upperBound: PathKey,
    private readonly ops: OpCounts = createOpCounts(),
  ) {
    this.capacity = Math.max(1, capacity | 0);
    this.upperBound = upperBound;
    this.d1 = [{ zone: 1, bound: upperBound, items: [] }];
    this.compareRanks = (a, b) => {
      ops.compare++;
      return compareKeys(a, b);
    };
    this.compareEntries = (a, b) => this.compareRanks(a.rank, b.rank);
  }

  get size(): number {
    return this.count;
  }

  isEmpty(): boolean {
    return this.count === 0;
  }

  insert(key: number, rank: PathKey): boolean {
    const previous = this.entryOf.get(key);
    if (previous !== undefined) {
      this.ops.compare++;
      if (keyAtMost(previous.rank, rank)) return false;
      this.remove(previous);
    }
    this.ops.insert++;
    const index = this.blockFor(rank);
    const block = this.d1[index];
    this.place(block, key, rank);
    if (block.items.length > this.capacity) this.split(index);
    return true;
  }

  batchPrepend(items: readonly Ranked<number>[]): number {
    const staged = new Map<number, PathKey>();
    for (const { key, rank } of items) {
      const current = this.entryOf.get(key);
      if (current !== undefined) {
        // An existing rank that is at least as good wins.
        this.ops.compare++;
        if (keyAtMost(current.rank, rank)) continue;
        this.remove(current);
      }
      const best = staged.get(key);
      if (best !== undefined) this.ops.compare++;
      if (best === undefined || keyLess(rank, best)) staged.set(key, rank);
    }
    if (staged.size === 0) return 0;

    const batch = [...staged].map(([key, rank]) => ({ key, rank }));
    const chunks = batch.length <= this.capacity ? [batch] : this.chunk(batch);
    // Push the largest chunk first so the smallest ends on top of the stack.
    for (let c = chunks.length - 1; c >= 0; c--) {
      const block: Block = { zone: 0, bound: this.upperBound, items: [] };
      for (const { key, rank } of chunks[c]) this.place(block, key, rank);
      this.d0.push(block);
    }
    this.ops.insert += batch.length;
    return batch.length;
  }

  pull(): PullResult<number> {
    this.dropEmptyFront();
    const fromD0 = this.gather(this.d0, this.d0.length - 1, -1);
    const fromD1 = this.gather(this.d1, 0, 1);
    const candidates = fromD0.items.concat(fromD1.items);

    let chosen: Entry[];
    let separator: PathKey;
    if (this.count <= this.capacity) {
      chosen = candidates;
      separator = this.upperBound;
    } else {
      // Ranks are unique, so exactly M candidates rank at or below the M-th.
      const threshold = selectKth(candidates, this.capacity - 1, this.compareEntries).rank;
      chosen = [];
      let nextBest: PathKey | null = null;
      for (const entry of candidates) {
        if (this.compareRanks(entry.rank, threshold) <= 0) chosen.push(entry);
        else if (nextBest === null || this.compareRanks(entry.rank, nextBest) < 0) nextBest = entry.rank;
      }
      for (const rest of [this.blockMin(this.d0, fromD0.next, -1), this.blockMin(this.d1, fromD1.next, 1)]) {
        if (rest !== null && (nextBest === null || this.compareRanks(rest, nextBest) < 0)) nextBest = rest;
      }
      separator = nextBest ?? this.upperBound;
    }

    this.ops.extract += chosen.length;
    for (const entry of chosen) this.remove(entry);
    this.dropEmptyFront();
    return { separator, items: chosen.map((e) => ({ key: e.key, rank: e.rank })) };
  }

  snapshot(): BlockSnapshot {
    // Sorted copies for the inspector only; never charged, never on the hot path.
    const copy = (items: readonly Entry[]): KeyedValue<number>[] =>
      [...items].sort((a, b) => compareKeys(a.rank, b.rank)).map((e) => ({ key: e.key, value: e.rank.dist }));
    const inserted = this.d1.filter((b) => b.items.length > 0);
    return {
      capacity: this.capacity,
      upperBound: this.upperBound,
      size: this.count,
      prepended: [...this.d0].reverse().filter((b) => b.items.length > 0).map((b) => copy(b.items)),
      inserted: (inserted.length > 0 ? inserted : this.d1.slice(-1)).map((b) => ({
        bound: b.bound,
        items: copy(b.items),
      })),
    };
  }

  /** Index of the first D1 block whose bound is ≥ rank (the last block if none is). */
  private blockFor(rank: PathKey): number {
    let lo = 0;
    let hi = this.d1.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.compareRanks(rank, this.d1[mid].bound) <= 0) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  private place(block: Block, key: number, rank: PathKey): void {
    const entry: Entry = { key, rank, block, slot: block.items.length };
    block.items.push(entry);
    this.entryOf.set(key, entry);
    this.count++;
  }

  private remove(entry: Entry): void {
    const { items } = entry.block;
    const last = items.pop() as Entry;
    if (last !== entry) {
      items[entry.slot] = last;
      last.slot = entry.slot;
    }
    this.entryOf.delete(entry.key);
    this.count--;
    if (items.length === 0 && entry.block.zone === 1) this.dropD1Block(entry.block);
  }

  /** Removes an emptied D1 block, except the last one, which holds bound B. */
  private dropD1Block(block: Block): void {
    const index = this.blockFor(block.bound);
    if (this.d1[index] !== block || index === this.d1.length - 1) return;
    this.d1.splice(index, 1);
    this.ops.scan += this.d1.length - index;
  }

  /** Pops emptied D0 blocks off the top of the stack. */
  private dropEmptyFront(): void {
    while (this.d0.length > 0 && this.d0[this.d0.length - 1].items.length === 0) {
      this.d0.pop();
      this.ops.scan++;
    }
  }

  /** Splits an over-full D1 block around its median rank. */
  private split(index: number): void {
    const block = this.d1[index];
    const middle = Math.ceil(block.items.length / 2);
    const threshold = selectKth(block.items, middle - 1, this.compareEntries).rank;
    const low: Block = { zone: 1, bound: threshold, items: [] };
    const high: Block = { zone: 1, bound: block.bound, items: [] };
    for (const entry of block.items) {
      const target = this.compareRanks(entry.rank, threshold) <= 0 ? low : high;
      entry.block = target;
      entry.slot = target.items.length;
      target.items.push(entry);
    }
    this.ops.scan += block.items.length;
    this.d1.splice(index, 1, low, high);
    this.ops.scan += this.d1.length - index;
  }

  /** Recursive median split of a large batch into ordered chunks of ≤ ⌈M/2⌉. */
  private chunk(batch: Ranked<number>[]): Ranked<number>[][] {
    const half = Math.max(1, Math.ceil(this.capacity / 2));
    if (batch.length <= half) return [batch];
    const middle = Math.ceil(batch.length / 2);
    const byRank = (a: Ranked<number>, b: Ranked<number>) => this.compareRanks(a.rank, b.rank);
    const threshold = selectKth(batch, middle - 1, byRank).rank;
    const low: Ranked<number>[] = [];
    const high: Ranked<number>[] = [];
    for (const item of batch) (this.compareRanks(item.rank, threshold) <= 0 ? low : high).push(item);
    return this.chunk(low).concat(this.chunk(high));
  }

  /**
   * Walks blocks from `start` in `step` direction until at least M items are
   * gathered. Returns them and the index of the first block not walked.
   */
  private gather(blocks: readonly Block[], start: number, step: 1 | -1): { items: Entry[]; next: number } {
    const items: Entry[] = [];
    let i = start;
    for (; i >= 0 && i < blocks.length; i += step) {
      const block = blocks[i];
      this.ops.scan += Math.max(1, block.items.length);
      for (const entry of block.items) items.push(entry);
      if (items.length >= this.capacity) {
        i += step;
        break;
      }
    }
    return { items, next: i };
  }

  /** Smallest rank in the first non-empty block from `start` onward, if any. */
  private blockMin(blocks: readonly Block[], start: number, step: 1 | -1): PathKey | null {
    for (let i = start; i >= 0 && i < blocks.length; i += step) {
      const { items } = blocks[i];
      if (items.length === 0) {
        this.ops.scan++;
        continue;
      }
      let min = items[0].rank;
      for (let j = 1; j < items.length; j++) if (this.compareRanks(items[j].rank, min) < 0) min = items[j].rank;
      return min;
    }
    return null;
  }
}
