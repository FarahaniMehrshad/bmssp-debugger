import { describe, expect, it } from "vitest";
import { runDijkstraTrace, runTrace } from "../algorithm/runTrace";
import { TRACE_NOTE_GRAPH } from "../testing/fixtures";
import { alignTraces, SYNC_MODES } from "./alignment";
import { advancePosition, isMajorPosition } from "./navigation";

const left = runDijkstraTrace(TRACE_NOTE_GRAPH).steps;
const right = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } }).steps;

describe.each(SYNC_MODES)("advancePosition (%s)", (mode) => {
  const alignment = alignTraces(left, right, mode);
  const last = alignment.length - 1;

  it("moves one position per press at line granularity, clamped at both ends", () => {
    expect(advancePosition(alignment, left, right, 0, 1, "line")).toBe(1);
    expect(advancePosition(alignment, left, right, 5, -1, "line")).toBe(4);
    expect(advancePosition(alignment, left, right, 0, -1, "line")).toBe(0);
    expect(advancePosition(alignment, left, right, last, 1, "line")).toBe(last);
  });

  it("lands only on positions where a side arrives at a major step at operation granularity", () => {
    let position = 0;
    let presses = 0;
    while (position < last) {
      const next = advancePosition(alignment, left, right, position, 1, "operation");
      expect(next).toBeGreaterThan(position);
      if (next < last) expect(isMajorPosition(alignment, left, right, next)).toBe(true);
      position = next;
      presses++;
    }
    // Coarse stepping must actually skip something.
    expect(presses).toBeLessThan(alignment.length - 1);
  });

  it("steps back to the previous major position", () => {
    const forward = advancePosition(alignment, left, right, 0, 1, "operation");
    const further = advancePosition(alignment, left, right, forward, 1, "operation");
    expect(advancePosition(alignment, left, right, further, -1, "operation")).toBe(forward);
  });
});

describe("isMajorPosition", () => {
  it("ignores a side that is only holding on a major step", () => {
    const alignment = alignTraces(left, right, "lockstep");
    // Past the end of the shorter Dijkstra trace only BMSSP moves.
    const p = left.length + 2;
    const here = alignment.at(p);
    expect(here.left).toBe(left.length - 1);
    expect(isMajorPosition(alignment, left, right, p)).toBe(right[here.right].major);
  });
});
