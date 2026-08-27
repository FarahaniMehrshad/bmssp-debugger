import { describe, expect, it } from "vitest";
import { runTrace } from "../algorithm/runTrace";
import { TRACE_NOTE_GRAPH } from "../testing/fixtures";
import { advance, stepAt, stepInto, stepOut, stepOver } from "./navigation";
import type { TraceStep } from "./types";

const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
const steps = trace.steps;
const depthAt = (index: number) => (steps[index] as TraceStep).stack.length;

describe("advance", () => {
  it("moves one line at a time at line granularity", () => {
    expect(advance(steps, 4, 1, "line")).toBe(5);
    expect(advance(steps, 4, -1, "line")).toBe(3);
  });

  it("lands on a major line when stepping by operation", () => {
    const next = advance(steps, 0, 1, "operation");
    expect(next).toBeGreaterThan(0);
    expect(steps[next]?.major || next === steps.length - 1).toBe(true);
  });

  it("clamps at both ends", () => {
    expect(advance(steps, 0, -1, "line")).toBe(0);
    expect(advance(steps, steps.length - 1, 1, "line")).toBe(steps.length - 1);
  });

  it("returns 0 for an empty trace", () => {
    expect(advance([], 0, 1, "line")).toBe(0);
  });
});

describe("stepInto / stepOut / stepOver", () => {
  const callSite = steps.findIndex((s) => s.algorithm === "BMSSP" && s.line === 4);

  it("steps into a deeper frame", () => {
    const target = stepInto(steps, callSite);
    expect(depthAt(target)).toBeGreaterThan(depthAt(callSite));
  });

  it("steps out to a shallower frame", () => {
    const inside = steps.findIndex((s) => s.stack.length >= 3);
    const target = stepOut(steps, inside);
    expect(depthAt(target)).toBeLessThan(depthAt(inside));
  });

  it("steps over a call without entering it", () => {
    const target = stepOver(steps, callSite, "line");
    expect(depthAt(target)).toBeLessThanOrEqual(depthAt(callSite));
    expect(target).toBeGreaterThan(callSite);
  });

  it("never moves backwards", () => {
    for (let i = 0; i < steps.length; i += 17) {
      expect(stepInto(steps, i)).toBeGreaterThanOrEqual(i);
      expect(stepOut(steps, i)).toBeGreaterThanOrEqual(i);
      expect(stepOver(steps, i, "line")).toBeGreaterThanOrEqual(i);
    }
  });

  it("stays in range from the final step", () => {
    const last = steps.length - 1;
    expect(stepInto(steps, last)).toBe(last);
    expect(stepOut(steps, last)).toBe(last);
    expect(stepOver(steps, last, "operation")).toBe(last);
  });
});

describe("stepAt", () => {
  it("clamps out-of-range indices", () => {
    expect(stepAt(steps, -5)).toBe(steps[0]);
    expect(stepAt(steps, 10 ** 6)).toBe(steps[steps.length - 1]);
    expect(stepAt([], 0)).toBeNull();
  });
});
