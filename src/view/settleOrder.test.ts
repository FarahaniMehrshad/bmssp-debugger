import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runDijkstraTrace, runTrace } from "../core/algorithm/runTrace";
import { DEFAULT_GENERATION_PARAMS, generateTopology } from "../core/graph/generate";
import { parseGraphJson } from "../core/graph/io";
import { vertexLabel } from "../core/graph/labels";
import { buildSettleOrder, describeOutOfOrder, settleTrackMarks } from "./settleOrder";

const frontier = parseGraphJson(readFileSync("graphs/large-frontier.json", "utf8")).document.topology;
const id = (label: string) => Array.from({ length: frontier.order }, (_, v) => v).find((v) => vertexLabel(v) === label)!;

describe("buildSettleOrder", () => {
  it("finds where BMSSP leaves Dijkstra's order on the large-frontier graph", () => {
    const order = buildSettleOrder(runTrace(frontier, { params: { k: 2, t: 3 } }));
    // The level-1 call pulls one vertex at a time (M = 1): Dijkstra's order for 16 vertices.
    expect(order.matchingPrefix).toBe(16);
    // The pivot E:24 recurses and settles before the batch's witnesses, V:20 among them.
    const e = order.byVertex[id("E")]!;
    const v = order.byVertex[id("V")]!;
    expect(e.aheadOf).toContain(id("V"));
    expect(v.behind).toContain(id("E"));
    expect(e.step).toBeLessThan(v.step);
    // Pairs settled at the same step (one line-22 batch) are simultaneous, not inverted.
    expect(order.inversions).toBe(35);
    expect(describeOutOfOrder(order, [id("E")])[0]).toMatch(/^▲ E:24 settled ahead of /);
  });

  it("marks each settle step, flagging the ones that break the order", () => {
    const order = buildSettleOrder(runTrace(frontier, { params: { k: 2, t: 3 } }));
    const marks = settleTrackMarks(order);
    expect(marks).toHaveLength(order.events.length);
    expect(marks.slice(0, 5).every((m) => m.kind === "plain")).toBe(true);
    // Line 22 of a recursive call declares a batch of witnesses complete, late.
    const harvest = marks.find((m) => m.kind === "down" && m.title.includes("V:20"));
    expect(harvest?.title).toMatch(/▼ V:20 settled after E:24/);
  });

  it("finds nothing out of order in Dijkstra itself", () => {
    const order = buildSettleOrder(runDijkstraTrace(frontier));
    expect(order.outOfOrder).toBe(0);
    expect(order.inversions).toBe(0);
    expect(order.matchingPrefix).toBe(frontier.order);
  });

  it("counts exactly the pairs settled farther-first, on generated graphs", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const trace = runTrace(generateTopology({ ...DEFAULT_GENERATION_PARAMS, seed }), { params: { k: 2, t: 1 } });
      const order = buildSettleOrder(trace);
      const settled = order.byVertex.flatMap((s) => (s ? [s] : []));
      let pairs = 0;
      for (const a of settled) for (const b of settled) if (a.distance > b.distance && a.step < b.step) pairs++;
      expect(order.inversions).toBe(pairs);
      expect(order.events.flatMap((e) => e.vertices)).toHaveLength(settled.length);
    }
  });
});
