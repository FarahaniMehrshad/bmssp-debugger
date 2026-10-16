import { describe, expect, it } from "vitest";
import { runTrace, solve } from "../algorithm/runTrace";
import { DEFAULT_GENERATION_PARAMS, generateTopology } from "../graph/generate";
import { BinaryHeap } from "../structures/BinaryHeap";
import { BlockQueue } from "../structures/BlockQueue";
import { TRACE_NOTE_GRAPH } from "../testing/fixtures";
import { lengthBound, rank, ranked } from "../testing/ranks";
import { createOpCounts, OP_KINDS, totalOps } from "./OpCounts";

describe("OpCounts", () => {
  it("starts at zero and totals every category", () => {
    const ops = createOpCounts();
    expect(totalOps(ops)).toBe(0);
    for (const kind of OP_KINDS) ops[kind] += 1;
    expect(totalOps(ops)).toBe(OP_KINDS.length);
  });
});

describe("BinaryHeap counting", () => {
  it("charges inserts, extracts, decrease-keys and comparisons", () => {
    const ops = createOpCounts();
    const heap = new BinaryHeap(ops);
    heap.insert(1, rank(5, 1));
    expect(ops.compare).toBe(0);
    heap.insert(2, rank(3, 2));
    expect(ops.compare).toBe(1);
    heap.insert(3, rank(9, 3));
    heap.decreaseKey(3, rank(1, 3));
    heap.decreaseKey(3, rank(4, 3)); // rejected: not a decrease
    heap.extractMin();
    expect(ops.insert).toBe(3);
    expect(ops.decreaseKey).toBe(1);
    expect(ops.extract).toBe(1);
    expect(ops.compare).toBeGreaterThan(3);
  });

  it("treats a re-insert of a present key as a decrease-key", () => {
    const ops = createOpCounts();
    const heap = new BinaryHeap(ops);
    heap.insert(1, rank(5, 1));
    heap.insert(1, rank(2, 1));
    expect(ops.insert).toBe(1);
    expect(ops.decreaseKey).toBe(1);
  });
});

describe("BlockQueue counting", () => {
  it("charges inserts, prepends, pulled items, comparisons and key searches", () => {
    const ops = createOpCounts();
    const queue = new BlockQueue(2, lengthBound(100), ops);
    queue.insert(1, rank(10, 1));
    queue.insert(2, rank(20, 2));
    queue.insert(3, rank(30, 3));
    queue.insert(3, rank(40, 3)); // rejected: worse value kept out
    queue.batchPrepend([
      ranked(4, 1),
      ranked(5, 2),
    ]);
    queue.insert(2, rank(5, 2)); // improves an existing key → linear search
    const pulled = queue.pull();
    expect(ops.insert).toBe(6);
    expect(ops.extract).toBe(pulled.items.length);
    expect(ops.compare).toBeGreaterThan(0);
    expect(ops.scan).toBeGreaterThan(0);
  });
});

describe("BMSSP op accounting", () => {
  it("records non-decreasing cumulative counts on every step", () => {
    const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
    for (let i = 1; i < trace.steps.length; i++) {
      const before = trace.steps[i - 1].ops;
      const after = trace.steps[i].ops;
      for (const kind of OP_KINDS) expect(after[kind]).toBeGreaterThanOrEqual(before[kind]);
    }
    expect(trace.steps.at(-1)!.ops).toEqual(trace.ops);
  });

  it("counts one improvement per performed relaxation", () => {
    const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
    const performed = trace.relaxations.reduce((a, b) => a + b, 0);
    expect(trace.ops.improve).toBe(performed);
    expect(trace.ops.relax).toBeGreaterThanOrEqual(trace.ops.improve);
  });

  it("charges the same work to traced and headless runs, deterministically", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const topology = generateTopology({ ...DEFAULT_GENERATION_PARAMS, order: 16, size: 32, seed });
      const trace = runTrace(topology, { params: { k: 3, t: 2 } });
      expect(trace.truncated).toBe(false);
      const first = createOpCounts();
      const second = createOpCounts();
      solve(topology, { params: { k: 3, t: 2 }, ops: first });
      solve(topology, { params: { k: 3, t: 2 }, ops: second });
      expect(first).toEqual(trace.ops);
      expect(second).toEqual(first);
      expect(totalOps(first)).toBeGreaterThan(0);
    }
  });
});
