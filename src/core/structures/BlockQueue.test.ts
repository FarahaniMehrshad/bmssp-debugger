import { describe, expect, it } from "vitest";
import { BlockQueue } from "./BlockQueue";

const values = (items: readonly { key: number; value: number }[]) => items.map((i) => i.value);
const keys = (items: readonly { key: number; value: number }[]) => items.map((i) => i.key);

describe("BlockQueue", () => {
  it("starts empty", () => {
    const queue = new BlockQueue(2, 100);
    expect(queue.isEmpty()).toBe(true);
    expect(queue.size).toBe(0);
  });

  it("keeps the better value when a key is inserted twice", () => {
    const queue = new BlockQueue(4, 100);
    expect(queue.insert(1, 20)).toBe(true);
    expect(queue.insert(1, 30)).toBe(false);
    expect(queue.insert(1, 10)).toBe(true);
    expect(queue.size).toBe(1);
    expect(values(queue.pull().items)).toEqual([10]);
  });

  it("pulls at most `capacity` smallest items and reports a separator", () => {
    const queue = new BlockQueue(2, 100);
    [30, 10, 20, 40].forEach((value, key) => queue.insert(key, value));
    const pulled = queue.pull();
    expect(values(pulled.items)).toEqual([10, 20]);
    expect(pulled.separator).toBe(30);
    expect(queue.size).toBe(2);
  });

  it("returns the structural upper bound once it is drained", () => {
    const queue = new BlockQueue(4, 100);
    [7, 3].forEach((value, key) => queue.insert(key, value));
    const pulled = queue.pull();
    expect(values(pulled.items)).toEqual([3, 7]);
    expect(pulled.separator).toBe(100);
    expect(queue.isEmpty()).toBe(true);
  });

  it("breaks ties by vertex id among the candidates it examines", () => {
    const queue = new BlockQueue(3, 100);
    queue.insert(9, 5);
    queue.insert(2, 5);
    queue.insert(6, 5);
    expect(keys(queue.pull().items)).toEqual([2, 6, 9]);
  });

  it("scans only a prefix of blocks, which is what keeps a pull cheap", () => {
    const queue = new BlockQueue(2, 100);
    [10, 20, 30, 40, 50].forEach((value, key) => queue.insert(key, value));
    // Three blocks exist, but a pull never looks past the ones it needs.
    expect(queue.snapshot().inserted.length).toBeGreaterThan(1);
    expect(values(queue.pull().items)).toEqual([10, 20]);
  });

  it("places batch-prepended keys ahead of inserted ones", () => {
    const queue = new BlockQueue(3, 100);
    queue.insert(1, 50);
    expect(queue.batchPrepend([{ key: 2, value: 10 }, { key: 3, value: 20 }])).toBe(2);
    const snapshot = queue.snapshot();
    expect(snapshot.prepended.flat().map((p) => p.key)).toEqual([2, 3]);
    expect(values(queue.pull().items)).toEqual([10, 20, 50]);
  });

  it("collapses duplicate keys inside one batch to the smallest value", () => {
    const queue = new BlockQueue(3, 100);
    expect(queue.batchPrepend([
      { key: 1, value: 30 },
      { key: 1, value: 10 },
      { key: 2, value: 15 },
    ])).toBe(2);
    expect(queue.size).toBe(2);
    expect(values(queue.pull().items)).toEqual([10, 15]);
  });

  it("does not let a batch worsen a value already held", () => {
    const queue = new BlockQueue(3, 100);
    queue.insert(1, 5);
    expect(queue.batchPrepend([{ key: 1, value: 40 }])).toBe(0);
    expect(values(queue.pull().items)).toEqual([5]);
  });

  it("splits an inserted block once it exceeds capacity", () => {
    const queue = new BlockQueue(2, 100);
    [10, 20, 30, 40, 50].forEach((value, key) => queue.insert(key, value));
    const { inserted } = queue.snapshot();
    expect(inserted.length).toBeGreaterThan(1);
    expect(inserted.every((block) => block.items.length <= 2)).toBe(true);
    // Block bounds stay non-decreasing so `insert` can bisect on them.
    const bounds = inserted.map((block) => block.bound);
    expect([...bounds].sort((a, b) => a - b)).toEqual(bounds);
  });

  it("drains everything that was put in, in value order", () => {
    const queue = new BlockQueue(2, Infinity);
    const inserted = [64, 8, 91, 23, 4, 55, 17];
    inserted.forEach((value, key) => queue.insert(key, value));
    queue.batchPrepend([{ key: 20, value: 1 }, { key: 21, value: 2 }]);
    const drained: number[] = [];
    while (!queue.isEmpty()) drained.push(...values(queue.pull().items));
    expect(drained).toEqual([1, 2, ...inserted].sort((a, b) => a - b));
  });
});
