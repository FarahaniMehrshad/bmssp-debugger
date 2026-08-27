import type { BlockSnapshot, BoundedBatchQueue, PullResult } from "./BoundedBatchQueue";
import type { KeyedValue, Snapshotable } from "./Snapshotable";

interface Entry {
  key: number;
  value: number;
}

interface BoundedBlock {
  bound: number;
  items: Entry[];
}

/** Block ordering: by value, ties left in arrival order (Array#sort is stable). */
const byValue = (a: Entry, b: Entry): number => a.value - b.value;

/** Pull ordering: ties broken by vertex id so a pull is fully deterministic. */
const byValueThenKey = (a: Entry, b: Entry): number => a.value - b.value || a.key - b.key;

/**
 * Block-list realisation of Lemma 3.3.
 *
 * Two zones: `prepended` (D0) receives whole batches at the front and always
 * holds the smallest values; `inserted` (D1) is a sequence of blocks with
 * non-decreasing upper bounds that split when they exceed `capacity`.
 */
export class BlockQueue implements BoundedBatchQueue<number>, Snapshotable<BlockSnapshot> {
  private readonly capacity: number;
  private readonly upperBound: number;
  private prepended: Entry[][] = [];
  private inserted: BoundedBlock[];
  private readonly valueOf = new Map<number, number>();

  constructor(capacity: number, upperBound: number) {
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

  insert(key: number, value: number): boolean {
    const previous = this.valueOf.get(key);
    if (previous !== undefined) {
      if (previous <= value) return false;
      this.removeKey(key);
    }
    this.valueOf.set(key, value);

    let index = this.inserted.findIndex((block) => value <= block.bound);
    if (index < 0) index = this.inserted.length - 1;
    const block = this.inserted[index] as BoundedBlock;
    block.items.push({ key, value });
    block.items.sort(byValue);
    if (block.items.length > this.capacity) this.split(index);
    return true;
  }

  batchPrepend(pairs: readonly KeyedValue<number>[]): number {
    const staged = new Map<number, number>();
    for (const { key, value } of pairs) {
      const current = this.valueOf.get(key);
      // An existing value that is at least as good wins, unless this key was
      // already accepted earlier in the same batch (in which case it has
      // already left the blocks and must be re-landed).
      if (current !== undefined && current <= value && !staged.has(key)) continue;
      if (current !== undefined) this.removeKey(key);
      const best = staged.get(key);
      if (best === undefined || best > value) staged.set(key, value);
    }

    const entries: Entry[] = [...staged.entries()]
      .map(([key, value]) => ({ key, value }))
      .sort(byValue);
    if (entries.length === 0) return 0;

    for (const entry of entries) this.valueOf.set(entry.key, entry.value);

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
    ].sort(byValueThenKey);

    const exhausted = this.size <= this.capacity;
    const chosen = exhausted ? candidates.slice() : candidates.slice(0, this.capacity);

    for (const entry of chosen) this.removeEntry(entry);
    const remaining = exhausted ? null : this.minRemaining();
    for (const entry of chosen) this.valueOf.delete(entry.key);
    this.compact();

    return {
      separator: remaining ?? this.upperBound,
      items: chosen.map((e) => ({ key: e.key, value: e.value })),
    };
  }

  snapshot(): BlockSnapshot {
    const copy = (items: readonly Entry[]): KeyedValue<number>[] =>
      items.map((e) => ({ key: e.key, value: e.value }));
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
    const lowBound = high.length > 0 ? (high[0] as Entry).value : block.bound;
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
      if (i >= 0) {
        block.splice(i, 1);
        return;
      }
    }
    for (const block of this.inserted) {
      const i = block.items.findIndex((e) => e.key === key);
      if (i >= 0) {
        block.items.splice(i, 1);
        return;
      }
    }
  }

  private removeEntry(entry: Entry): void {
    this.removeKey(entry.key);
  }

  private minRemaining(): number | null {
    let min: number | null = null;
    for (const block of this.prepended) {
      for (const e of block) if (min === null || e.value < min) min = e.value;
    }
    for (const block of this.inserted) {
      for (const e of block.items) if (min === null || e.value < min) min = e.value;
    }
    return min;
  }

  private compact(): void {
    this.prepended = this.prepended.filter((block) => block.length > 0);
    const kept = this.inserted.filter((block) => block.items.length > 0);
    this.inserted = kept.length > 0 ? kept : [{ bound: this.upperBound, items: [] }];
  }
}
