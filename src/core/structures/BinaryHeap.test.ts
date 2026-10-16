import { describe, expect, it } from "vitest";
import { mulberry32 } from "../util/random";
import { rank, ranked } from "../testing/ranks";
import { BinaryHeap } from "./BinaryHeap";

describe("BinaryHeap", () => {
  it("extracts in non-decreasing value order", () => {
    const heap = new BinaryHeap();
    const values = [9, 4, 7, 1, 8, 2, 6];
    values.forEach((value, key) => heap.insert(key, rank(value, key)));
    const drained: number[] = [];
    while (heap.size > 0) drained.push(heap.extractMin().rank.dist);
    expect(drained).toEqual([...values].sort((a, b) => a - b));
  });

  it("tracks membership", () => {
    const heap = new BinaryHeap();
    heap.insert(3, rank(10, 3));
    expect(heap.has(3)).toBe(true);
    expect(heap.has(4)).toBe(false);
    heap.extractMin();
    expect(heap.has(3)).toBe(false);
  });

  it("re-heapifies on decreaseKey", () => {
    const heap = new BinaryHeap();
    heap.insert(1, rank(100, 1));
    heap.insert(2, rank(50, 2));
    heap.insert(3, rank(75, 3));
    heap.decreaseKey(1, rank(5, 1));
    expect(heap.extractMin()).toEqual(ranked(1, 5));
  });

  it("ignores decreaseKey for unknown or worse values", () => {
    const heap = new BinaryHeap();
    heap.insert(1, rank(10, 1));
    heap.decreaseKey(2, rank(1, 2));
    heap.decreaseKey(1, rank(99, 1));
    expect(heap.size).toBe(1);
    expect(heap.extractMin()).toEqual(ranked(1, 10));
  });

  it("throws rather than returning undefined when empty", () => {
    expect(() => new BinaryHeap().extractMin()).toThrow(RangeError);
  });

  it("behaves like a sorted array under random operations", () => {
    const rng = mulberry32(99);
    for (let round = 0; round < 50; round++) {
      const heap = new BinaryHeap();
      const model = new Map<number, number>();
      for (let i = 0; i < 60; i++) {
        const key = Math.floor(rng() * 20);
        const value = Math.floor(rng() * 1000);
        if (!heap.has(key)) {
          heap.insert(key, rank(value, key));
          model.set(key, value);
        } else {
          const current = model.get(key) as number;
          if (value <= current) {
            heap.decreaseKey(key, rank(value, key));
            model.set(key, value);
          }
        }
      }
      const drained: number[] = [];
      while (heap.size > 0) drained.push(heap.extractMin().rank.dist);
      expect(drained).toEqual([...model.values()].sort((a, b) => a - b));
    }
  });

  it("snapshots array order without disturbing the heap", () => {
    const heap = new BinaryHeap();
    [5, 3, 8].forEach((v, k) => heap.insert(k, rank(v, k)));
    const before = heap.snapshot();
    expect(before[0]?.value).toBe(3);
    expect(heap.size).toBe(3);
  });
});
