import { describe, expect, it } from "vitest";
import { runDijkstraTrace, runTrace } from "../core/algorithm/runTrace";
import { totalOps } from "../core/metrics/OpCounts";
import { TRACE_NOTE_GRAPH } from "../core/testing/fixtures";
import { buildPaneStats } from "./compareView";

const dijkstra = runDijkstraTrace(TRACE_NOTE_GRAPH);
const bmssp = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
const lastOf = (steps: typeof dijkstra.steps) => steps[steps.length - 1];

describe("buildPaneStats", () => {
  it("reports progress, settled count and the op breakdown of the step", () => {
    const step = lastOf(dijkstra.steps);
    const stats = buildPaneStats(step, dijkstra.steps.length, 8, { step: null, name: "BMSSP" });
    expect(stats.progress).toBe(`step ${dijkstra.steps.length}/${dijkstra.steps.length}`);
    expect(stats.settled).toBe("settled 8/8");
    expect(stats.cells.map((c) => c.label)).toEqual(["relax", "compare", "struct", "scan"]);
    expect(stats.cells[0].value).toBe(String(step.ops.relax));
    expect(stats.cells[2].value).toBe(String(step.ops.insert + step.ops.extract + step.ops.decreaseKey));
    expect(stats.total).toBe(String(totalOps(step.ops)));
    expect(stats.delta).toBeNull();
  });

  it("marks the side with less cumulative work as ahead, and the other as behind", () => {
    const d = lastOf(dijkstra.steps);
    const b = lastOf(bmssp.steps);
    const diff = totalOps(d.ops) - totalOps(b.ops);
    expect(diff).not.toBe(0);
    const left = buildPaneStats(d, dijkstra.steps.length, 8, { step: b, name: "BMSSP" });
    const right = buildPaneStats(b, bmssp.steps.length, 8, { step: d, name: "Dijkstra" });
    expect(left.delta?.tone).toBe(diff < 0 ? "ahead" : "behind");
    expect(right.delta?.tone).toBe(diff < 0 ? "behind" : "ahead");
    expect(left.delta?.text).toContain("vs BMSSP");
    expect(right.delta?.text).toContain(Math.abs(diff).toLocaleString("en-US"));
  });

  it("calls an exact tie even", () => {
    const step = dijkstra.steps[0];
    expect(buildPaneStats(step, 1, 8, { step, name: "self" }).delta).toEqual({ text: "even with self", tone: "even" });
  });

  it("renders placeholders when a side has no step", () => {
    expect(buildPaneStats(null, 0, 8, { step: null, name: "x" })).toMatchObject({ progress: "—", cells: [], delta: null });
  });
});
