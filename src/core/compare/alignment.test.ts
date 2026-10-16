import { describe, expect, it } from "vitest";
import { runDijkstraTrace, runTrace } from "../algorithm/runTrace";
import { DEFAULT_GENERATION_PARAMS, generateTopology } from "../graph/generate";
import { TRACE_NOTE_GRAPH } from "../testing/fixtures";
import type { TraceStep } from "../trace/types";
import { alignTraces, settledCount, SYNC_MODES, type Alignment, type Side } from "./alignment";

const pairs = (() => {
  const generated = generateTopology({ ...DEFAULT_GENERATION_PARAMS, order: 20, size: 36, seed: 5 });
  return [
    { name: "trace-note graph", dijkstra: runDijkstraTrace(TRACE_NOTE_GRAPH).steps, bmssp: runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } }).steps },
    { name: "generated graph", dijkstra: runDijkstraTrace(generated).steps, bmssp: runTrace(generated).steps },
  ];
})();

const positions = (alignment: Alignment) =>
  Array.from({ length: alignment.length }, (_, p) => alignment.at(p));

describe.each(pairs)("alignment on the $name", ({ dijkstra, bmssp }) => {
  it.each(SYNC_MODES)("%s starts at the first steps, ends at the last, and never steps back", (mode) => {
    const alignment = alignTraces(dijkstra, bmssp, mode);
    const all = positions(alignment);
    expect(all[0]).toEqual({ left: 0, right: 0 });
    expect(all.at(-1)).toEqual({ left: dijkstra.length - 1, right: bmssp.length - 1 });
    for (let p = 1; p < all.length; p++) {
      expect(all[p].left).toBeGreaterThanOrEqual(all[p - 1].left);
      expect(all[p].right).toBeGreaterThanOrEqual(all[p - 1].right);
    }
  });

  it("lockstep advances both sides by one step per position", () => {
    const alignment = alignTraces(dijkstra, bmssp, "lockstep");
    expect(alignment.length).toBe(Math.max(dijkstra.length, bmssp.length));
    expect(alignment.at(3)).toEqual({ left: 3, right: 3 });
    expect(alignment.at(alignment.length + 50)).toEqual({ left: dijkstra.length - 1, right: bmssp.length - 1 });
  });

  it("progress keeps both sides at the same fraction of their run", () => {
    const alignment = alignTraces(dijkstra, bmssp, "progress");
    const middle = alignment.at((alignment.length - 1) / 2);
    expect(Math.abs(middle.left / (dijkstra.length - 1) - 0.5)).toBeLessThan(0.02);
    expect(Math.abs(middle.right / (bmssp.length - 1) - 0.5)).toBeLessThan(0.02);
  });

  it("settled visits every step of both runs and holds whichever side is ahead", () => {
    const alignment = alignTraces(dijkstra, bmssp, "settled");
    const all = positions(alignment);
    expect(new Set(all.map((a) => a.left)).size).toBe(dijkstra.length);
    expect(new Set(all.map((a) => a.right)).size).toBe(bmssp.length);

    const nextCount = (steps: readonly TraceStep[], i: number) =>
      i + 1 < steps.length ? settledCount(steps[i + 1]) : Infinity;
    for (const { left, right } of all) {
      expect(settledCount(dijkstra[left])).toBeLessThanOrEqual(nextCount(bmssp, right));
      expect(settledCount(bmssp[right])).toBeLessThanOrEqual(nextCount(dijkstra, left));
    }
  });

  it.each(SYNC_MODES)("%s maps a step on either side back to a position showing it", (mode) => {
    const alignment = alignTraces(dijkstra, bmssp, mode);
    const sides: [Side, readonly TraceStep[]][] = [["left", dijkstra], ["right", bmssp]];
    for (const [side, steps] of sides) {
      for (const stepIndex of [0, 1, Math.floor(steps.length / 3), steps.length - 1]) {
        const shown = alignment.at(alignment.positionOf(side, stepIndex))[side];
        // Progress mode may skip steps on the shorter side; it lands on the nearest one after.
        if (mode === "progress") expect(shown).toBeGreaterThanOrEqual(stepIndex);
        else expect(shown).toBe(stepIndex);
      }
    }
  });
});

describe("alignment edge cases", () => {
  it("handles empty traces", () => {
    const alignment = alignTraces([], [], "settled");
    expect(alignment.length).toBe(0);
    expect(alignment.at(0)).toEqual({ left: -1, right: -1 });
    expect(alignment.positionOf("left", 3)).toBe(0);
  });

  it("lets one side run alone when the other is empty", () => {
    const steps = runDijkstraTrace(TRACE_NOTE_GRAPH).steps;
    for (const mode of SYNC_MODES) {
      const alignment = alignTraces(steps, [], mode);
      expect(alignment.length).toBe(steps.length);
      expect(alignment.at(alignment.length - 1)).toEqual({ left: steps.length - 1, right: -1 });
    }
  });
});
