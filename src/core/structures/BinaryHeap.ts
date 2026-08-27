import type { HeapSnapshot, PriorityQueue } from "./PriorityQueue";
import type { KeyedValue, Snapshotable } from "./Snapshotable";

interface Entry {
  key: number;
  value: number;
}

/** Array-backed binary min-heap with a key -> index map for decrease-key. */
export class BinaryHeap implements PriorityQueue<number>, Snapshotable<HeapSnapshot> {
  private readonly entries: Entry[] = [];
  private readonly indexOf = new Map<number, number>();

  get size(): number {
    return this.entries.length;
  }

  has(key: number): boolean {
    return this.indexOf.has(key);
  }

  insert(key: number, value: number): void {
    if (this.indexOf.has(key)) {
      this.decreaseKey(key, value);
      return;
    }
    this.entries.push({ key, value });
    this.indexOf.set(key, this.entries.length - 1);
    this.siftUp(this.entries.length - 1);
  }

  decreaseKey(key: number, value: number): void {
    const i = this.indexOf.get(key);
    if (i === undefined) return;
    const entry = this.entries[i];
    if (!entry || value > entry.value) return;
    entry.value = value;
    this.siftUp(i);
  }

  extractMin(): KeyedValue<number> {
    const top = this.entries[0];
    if (!top) throw new RangeError("extractMin on an empty heap");
    const last = this.entries.pop() as Entry;
    this.indexOf.delete(top.key);
    if (this.entries.length > 0) {
      this.entries[0] = last;
      this.indexOf.set(last.key, 0);
      this.siftDown(0);
    }
    return { key: top.key, value: top.value };
  }

  snapshot(): HeapSnapshot {
    return this.entries.map((e) => ({ key: e.key, value: e.value }));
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
      if ((this.entries[parent] as Entry).value <= (this.entries[i] as Entry).value) break;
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
      if (left < this.entries.length && (this.entries[left] as Entry).value < (this.entries[smallest] as Entry).value) {
        smallest = left;
      }
      if (right < this.entries.length && (this.entries[right] as Entry).value < (this.entries[smallest] as Entry).value) {
        smallest = right;
      }
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }
}
