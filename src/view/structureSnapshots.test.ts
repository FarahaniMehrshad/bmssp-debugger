import { describe, expect, it } from "vitest";
import { runDijkstraTrace, runTrace } from "../core/algorithm/runTrace";
import { TRACE_NOTE_GRAPH } from "../core/testing/fixtures";
import { buildCallTimeline } from "./callTraceView";
import { buildDijkstraTimeline } from "./dijkstraTimelineView";
import { structureEntries, structurePairs } from "./structureSnapshots";

const bmssp = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
const timeline = buildCallTimeline(bmssp);
const frameBar = (algorithm: string, nested: boolean) =>
  timeline.calls.find(
    (c) => c.kind === "frame" && bmssp.frames[c.frameId]?.algorithm === algorithm && (bmssp.frames[c.frameId]?.parent !== null) === nested,
  );

describe("structurePairs (BMSSP)", () => {
  it("shows a nested BMSSP call its caller's D, then the D it creates from creation to return", () => {
    const call = frameBar("BMSSP", true)!;
    const frame = bmssp.frames[call.frameId];
    const pairs = structurePairs(bmssp, call).filter((p) => p.kind === "D");
    expect(pairs[0]?.owner).toBe(frame.parent);
    expect(pairs[0]?.title).toMatch(/· enclosing$/);
    expect(pairs[0]?.before.index).toBe(call.beforeStep);
    expect(pairs[0]?.after.index).toBe(call.afterStep);
    if (frame.args.level !== 0) {
      const own = pairs.find((p) => p.owner === call.frameId)!;
      expect(own.title).toMatch(/this call's own$/);
      expect(own.before.line).toBe(5); // D.Initialize
      expect(own.after.index).toBeLessThanOrEqual(frame.end);
    }
  });

  it("shows a BaseCase the heap it builds, from x alone to what is left at return", () => {
    const call = frameBar("BaseCase", true)!;
    const heap = structurePairs(bmssp, call).find((p) => p.kind === "H" && p.owner === call.frameId)!;
    expect(heap.before.heap).toHaveLength(1);
    expect(heap.before.heap?.[0]?.key).toBe(bmssp.frames[call.frameId].args.sources[0]);
    expect(heap.changes.removed.has(heap.before.heap![0].key)).toBe(true);
  });

  it("marks what a Pull takes out of D", () => {
    const pull = timeline.calls.find((c) => c.kind === "own" && c.callLabel.includes("D.Pull()"))!;
    const d = structurePairs(bmssp, pull).find((p) => p.kind === "D" && p.owner === pull.frameId)!;
    expect(d.changes.removed.size).toBeGreaterThan(0);
    for (const v of d.changes.removed) expect(structureEntries(d.after, "D").has(v)).toBe(false);
  });

  it("is empty with no bar", () => {
    expect(structurePairs(bmssp, null)).toEqual([]);
  });
});

describe("structurePairs (Dijkstra)", () => {
  const dijkstra = runDijkstraTrace(TRACE_NOTE_GRAPH);
  const bars = buildDijkstraTimeline(dijkstra).calls;

  it("shows the heap around one ExtractMin iteration: the minimum leaves, its neighbours arrive or drop", () => {
    const iteration = bars.find((c) => c.kind === "phase" && c.callLabel.includes("ExtractMin") && c.callLabel.includes("⟨A,"))!;
    const pairs = structurePairs(dijkstra, iteration);
    expect(pairs.map((p) => p.title)).toEqual(["H · Dijkstra's heap"]);
    const { changes } = pairs[0];
    expect(changes.removed.has(0)).toBe(true);
    expect(changes.added.size + changes.lowered.size).toBeGreaterThan(0);
  });
});
