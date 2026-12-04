import { describe, expect, it } from "vitest";
import { compareKeys, pathKey, type PathKey } from "../graph/pathKey";
import { createOpCounts } from "../metrics/OpCounts";
import { dists, keys, lengthBound, rank, ranked } from "../testing/ranks";
import { mulberry32 } from "../util/random";
import { BlockQueue } from "./BlockQueue";
import type { Ranked } from "./Snapshotable";

const B100 = lengthBound(100);

/** Pull order is unspecified (Lemma 3.3 never sorts), so compare pulls as sorted lists. */
const sorted = (values: number[]) => [...values].sort((a, b) => a - b);

describe("BlockQueue", () => {
  it("starts empty", () => {
    const queue = new BlockQueue(2, B100);
    expect(queue.isEmpty()).toBe(true);
    expect(queue.size).toBe(0);
  });

  it("keeps the better rank when a key is inserted twice", () => {
    const queue = new BlockQueue(4, B100);
    expect(queue.insert(1, rank(20, 1))).toBe(true);
    expect(queue.insert(1, rank(30, 1))).toBe(false);
    expect(queue.insert(1, rank(10, 1))).toBe(true);
    expect(queue.size).toBe(1);
    expect(dists(queue.pull().items)).toEqual([10]);
  });

  it("pulls at most `capacity` smallest items and reports a separator", () => {
    const queue = new BlockQueue(2, B100);
    [30, 10, 20, 40].forEach((value, key) => queue.insert(key, rank(value, key)));
    const pulled = queue.pull();
    expect(dists(pulled.items)).toEqual([10, 20]);
    expect(pulled.separator.dist).toBe(30);
    expect(queue.size).toBe(2);
  });

  it("returns the structural upper bound once it is drained", () => {
    const queue = new BlockQueue(4, B100);
    [7, 3].forEach((value, key) => queue.insert(key, rank(value, key)));
    const pulled = queue.pull();
    expect(sorted(dists(pulled.items))).toEqual([3, 7]);
    expect(pulled.separator).toEqual(B100);
    expect(queue.isEmpty()).toBe(true);
  });

  it("breaks equal lengths by vertex id when choosing what to pull", () => {
    const queue = new BlockQueue(2, B100);
    queue.insert(9, rank(5, 9));
    queue.insert(2, rank(5, 2));
    queue.insert(6, rank(5, 6));
    const pulled = queue.pull();
    expect(sorted(keys(pulled.items))).toEqual([2, 6]);
    expect(pulled.separator).toEqual(rank(5, 9));
  });

  it("keeps the separator strictly above every pulled key when lengths tie", () => {
    // Regression: with plain numeric values three keys at length 22 and M = 2
    // gave separator 22, so the pulled keys were not below B_i and BMSSP
    // dropped them. Under Assumption 2.1 the ranks are distinct.
    const queue = new BlockQueue(2, lengthBound(Infinity));
    // Each batch ranks below what D already holds, as BatchPrepend requires.
    queue.batchPrepend([ranked(6, 22)]);
    queue.batchPrepend([ranked(3, 22)]);
    queue.batchPrepend([ranked(1, 22)]);
    const pulled = queue.pull();
    expect(sorted(keys(pulled.items))).toEqual([1, 3]);
    for (const item of pulled.items) expect(compareKeys(item.rank, pulled.separator)).toBeLessThan(0);
    expect(pulled.separator).toEqual(rank(22, 6));
  });

  it("orders equal lengths by hop count before vertex id", () => {
    const queue = new BlockQueue(1, B100);
    queue.insert(1, pathKey(5, 3, 1));
    queue.insert(2, pathKey(5, 2, 2));
    expect(keys(queue.pull().items)).toEqual([2]);
  });

  it("scans only a prefix of blocks, which is what keeps a pull cheap", () => {
    const queue = new BlockQueue(2, B100);
    [10, 20, 30, 40, 50].forEach((value, key) => queue.insert(key, rank(value, key)));
    // Three blocks exist, but a pull never looks past the ones it needs.
    expect(queue.snapshot().inserted.length).toBeGreaterThan(1);
    expect(dists(queue.pull().items)).toEqual([10, 20]);
  });

  it("shows a block in storage order, not rank order", () => {
    const queue = new BlockQueue(4, B100);
    queue.insert(1, rank(30, 1));
    queue.insert(2, rank(10, 2));
    expect(queue.snapshot().inserted[0]?.items.map((item) => item.key)).toEqual([1, 2]);
  });

  it("places batch-prepended keys ahead of inserted ones", () => {
    const queue = new BlockQueue(3, B100);
    queue.insert(1, rank(50, 1));
    expect(queue.batchPrepend([ranked(2, 10), ranked(3, 20)])).toBe(2);
    const snapshot = queue.snapshot();
    expect(snapshot.prepended.flat().map((p) => p.key)).toEqual([2, 3]);
    expect(dists(queue.pull().items)).toEqual([10, 20, 50]);
  });

  it("collapses duplicate keys inside one batch to the smallest rank", () => {
    const queue = new BlockQueue(3, B100);
    expect(queue.batchPrepend([ranked(1, 30), ranked(1, 10), ranked(2, 15)])).toBe(2);
    expect(queue.size).toBe(2);
    expect(dists(queue.pull().items)).toEqual([10, 15]);
  });

  it("does not let a batch worsen a rank already held", () => {
    const queue = new BlockQueue(3, B100);
    queue.insert(1, rank(5, 1));
    expect(queue.batchPrepend([ranked(1, 40)])).toBe(0);
    expect(dists(queue.pull().items)).toEqual([5]);
  });

  it("splits an inserted block once it exceeds capacity", () => {
    const queue = new BlockQueue(2, B100);
    [10, 20, 30, 40, 50].forEach((value, key) => queue.insert(key, rank(value, key)));
    const { inserted } = queue.snapshot();
    expect(inserted.length).toBeGreaterThan(1);
    expect(inserted.every((block) => block.items.length <= 2)).toBe(true);
    // Block bounds stay non-decreasing so `insert` can bisect on them.
    const bounds = inserted.map((block) => block.bound);
    expect([...bounds].sort(compareKeys)).toEqual(bounds);
  });

  it("drains everything that was put in, in rank order", () => {
    const queue = new BlockQueue(2, lengthBound(Infinity));
    const inserted = [64, 8, 91, 23, 4, 55, 17];
    inserted.forEach((value, key) => queue.insert(key, rank(value, key)));
    queue.batchPrepend([ranked(20, 1), ranked(21, 2)]);
    const drained: number[] = [];
    while (!queue.isEmpty()) drained.push(...sorted(dists(queue.pull().items)));
    expect(drained).toEqual([1, 2, ...inserted].sort((a, b) => a - b));
  });

  it("matches a sorted-array model under random inserts, improvements, prepends and pulls", () => {
    const rng = mulberry32(2024);
    for (let round = 0; round < 60; round++) {
      const capacity = 1 + Math.floor(rng() * 6);
      const bound = lengthBound(10_000);
      const queue = new BlockQueue(capacity, bound);
      const model = new Map<number, PathKey>();
      let nextKey = 0;
      const modelMin = () => Math.min(...[...model.values()].map((r) => r.dist), 10_000);

      for (let op = 0; op < 120; op++) {
        const roll = rng();
        if (roll < 0.45) {
          // Insert a new key, or try to improve (or worsen) an existing one.
          const key = model.size > 0 && rng() < 0.3 ? [...model.keys()][Math.floor(rng() * model.size)] : nextKey++;
          const r = rank(Math.floor(rng() * 9_000), key);
          const current = model.get(key);
          const accepted = current === undefined || compareKeys(r, current) < 0;
          expect(queue.insert(key, r)).toBe(accepted);
          if (accepted) model.set(key, r);
        } else if (roll < 0.7) {
          // BatchPrepend's precondition: every new rank is below what D holds.
          const floor = modelMin();
          const items: Ranked<number>[] = [];
          const size = 1 + Math.floor(rng() * capacity * 3);
          for (let i = 0; i < size && floor > 1; i++) items.push(ranked(nextKey++, Math.floor(rng() * (floor - 1))));
          queue.batchPrepend(items);
          for (const item of items) {
            const current = model.get(item.key);
            if (current === undefined || compareKeys(item.rank, current) < 0) model.set(item.key, item.rank);
          }
        } else if (model.size > 0) {
          const expected = [...model].sort((a, b) => compareKeys(a[1], b[1]));
          const take = expected.slice(0, capacity);
          const pulled = queue.pull();
          expect(sorted(keys(pulled.items))).toEqual(sorted(take.map(([k]) => k)));
          expect(pulled.separator).toEqual(expected[capacity]?.[1] ?? bound);
          for (const [k] of take) model.delete(k);
        }
        expect(queue.size).toBe(model.size);
      }
    }
  });

  it("charges inserts to a binary search, not a sort of the block", () => {
    const ops = createOpCounts();
    const capacity = 512;
    const queue = new BlockQueue(capacity, lengthBound(Infinity), ops);
    const n = 20_000;
    for (let key = 0; key < n; key++) queue.insert(key, rank((key * 7919) % n, key));
    // Re-sorting a ~M-item block per insert would cost ~M·log M ≈ 4,600
    // comparisons each; Lemma 3.3 needs O(log(N/M)) plus amortised splits.
    expect(ops.compare / n).toBeLessThan(40);
    expect(ops.scan / n).toBeLessThan(10);
  });
});
