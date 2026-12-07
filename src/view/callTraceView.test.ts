import { describe, expect, it } from "vitest";
import { runTrace } from "../core/algorithm/runTrace";
import { generateTopology, DEFAULT_GENERATION_PARAMS } from "../core/graph/generate";
import { TRACE_NOTE_GRAPH } from "../core/testing/fixtures";
import type { Trace } from "../core/trace/types";
import {
  ancestorsOf,
  buildCallTimeline,
  callAtStep,
  diffSnapshots,
  firstReturnedIn,
  fitLabel,
  fullWindow,
  neighbourCall,
  niceTicks,
  panWindow,
  revealInWindow,
  settledNotReturned,
  summarizeVertices,
  windowAround,
  zoomWindow,
  type CallTimeline,
} from "./callTraceView";

const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
const timeline = buildCallTimeline(trace);

function call(t: CallTimeline, id: number) {
  const found = t.calls[id];
  if (!found) throw new Error(`no call ${id}`);
  return found;
}

function checkStructure(run: Trace) {
  const t = buildCallTimeline(run);
  const { calls } = t;

  // One call per frame, plus one loop call per recursive BMSSP child.
  expect(
    calls.filter((c) => c.kind === "frame").map((c) => c.frameId).sort((a, b) => a - b),
  ).toEqual(run.frames.map((f) => f.id));
  const recursive = run.frames.filter(
    (f) => f.algorithm === "BMSSP" && f.parent !== null && run.frames[f.parent]?.algorithm === "BMSSP",
  );
  expect(calls.filter((c) => c.kind === "loop")).toHaveLength(recursive.length);

  for (const c of calls) {
    expect(c.id).toBe(calls.indexOf(c));
    expect(c.firstStep).toBeLessThanOrEqual(c.lastStep);
    expect(c.beforeStep).toBeLessThanOrEqual(c.afterStep);
    expect(t.rowLabels[c.depth]).toBeDefined();

    // Children sit one row down, inside the parent's span, in time order.
    let previousEnd = c.firstStep - 1;
    for (const childId of c.children) {
      const child = call(t, childId);
      expect(child.parent).toBe(c.id);
      expect(child.depth).toBe(c.depth + 1);
      expect(child.firstStep).toBeGreaterThan(previousEnd);
      expect(child.lastStep).toBeLessThanOrEqual(c.lastStep);
      previousEnd = child.lastStep;
    }
  }
  expect(calls[0]?.parent).toBeNull();

  // A BMSSP call's children — sub-calls, loop work and its own steps — cover
  // every one of its steps, with no gaps.
  for (const c of calls) {
    if (c.kind !== "frame" || run.frames[c.frameId]?.algorithm !== "BMSSP") continue;
    let next = c.firstStep;
    for (const childId of c.children) {
      expect(call(t, childId).firstStep).toBe(next);
      next = call(t, childId).lastStep + 1;
    }
    expect(next).toBe(c.lastStep + 1);
  }

  // One pull bar per Pull, one return bar per BMSSP call that reached line 22.
  const own = calls.filter((c) => c.kind === "own");
  expect(own.filter((c) => c.shortLabel === "pull")).toHaveLength(
    run.steps.filter((s) => s.algorithm === "BMSSP" && s.line === 10).length,
  );
  expect(own.filter((c) => c.shortLabel === "ret")).toHaveLength(
    run.steps.filter((s) => s.algorithm === "BMSSP" && s.line === 22).length,
  );
  for (const c of own) expect(run.steps[c.firstStep]?.frameId).toBe(c.frameId);
}

describe("buildCallTimeline", () => {
  it("labels one row per BMSSP level, then the base case", () => {
    const top = trace.params.topLevel;
    expect(timeline.rowLabels).toEqual([
      ...Array.from({ length: top + 1 }, (_, r) => `l=${top - r}`),
      "base",
    ]);
    expect(timeline.totalSteps).toBe(trace.steps.length);
  });

  it("puts each BMSSP call on the row of its level", () => {
    for (const c of timeline.calls) {
      const frame = trace.frames[c.frameId];
      if (c.kind === "frame" && frame?.algorithm === "BMSSP") {
        expect(timeline.rowLabels[c.depth]).toBe(`l=${frame.args.level}`);
        expect(c.shortLabel).toBe(`l=${frame.args.level}`);
      }
      if (frame?.algorithm === "BaseCase") expect(timeline.rowLabels[c.depth]).toBe("base");
    }
  });

  it("nests every call inside its caller, on the trace-note instance and generated graphs", () => {
    checkStructure(trace);
    for (let seed = 1; seed <= 12; seed++) {
      const topology = generateTopology({
        ...DEFAULT_GENERATION_PARAMS,
        order: 10 + seed,
        size: 20 + 2 * seed,
        seed,
      });
      checkStructure(runTrace(topology, { params: { k: 2, t: 1 } }));
    }
  });

  it("places each loop call straight after the recursive call it follows", () => {
    for (const loop of timeline.calls.filter((c) => c.kind === "loop")) {
      const siblings = call(timeline, loop.parent ?? -1).children;
      const before = call(timeline, siblings[siblings.indexOf(loop.id) - 1] ?? -1);
      expect(trace.frames[before.frameId]?.algorithm).toBe("BMSSP");
      expect(loop.shortLabel).toBe("lp");
      expect(trace.steps[loop.beforeStep]?.line).toBe(11);
      expect(trace.steps[loop.afterStep]?.line).toBe(21);
    }
  });

  it("snapshots FindPivots from its first line to the caller's 'returned' line", () => {
    const fp = timeline.calls.find((c) => trace.frames[c.frameId]?.algorithm === "FindPivots");
    expect(fp).toBeDefined();
    const before = trace.steps[fp?.beforeStep ?? -1];
    const after = trace.steps[fp?.afterStep ?? -1];
    expect(before?.frameId).toBe(fp?.frameId);
    expect(before?.line).toBe(1);
    expect(after?.algorithm).toBe("BMSSP");
    expect(after?.line).toBe(4);
    expect(after?.note).toMatch(/^returned/);
    expect(fp?.returnLabel).toMatch(/^\|P\|=/);
    expect(fp?.shortLabel).toBe("FP");
  });

  it("spans the whole run for the top-level call", () => {
    const root = call(timeline, 0);
    expect(root.beforeStep).toBe(0);
    expect(root.firstStep).toBe(0);
    expect(root.lastStep).toBe(trace.steps.length - 1);
    expect(root.afterStep).toBe(trace.steps.length - 1);
  });

  it("is empty for an empty trace", () => {
    expect(buildCallTimeline({ ...trace, steps: [], frames: [] }).calls).toEqual([]);
  });
});

describe("own-step bars", () => {
  it("names the setup, init, pull and return stretches", () => {
    const own = timeline.calls.filter((c) => c.kind === "own" && c.parent === 0);
    expect(own.map((c) => c.shortLabel)).toEqual(["setup", "init", "pull", "ret"]);
    const pull = own.find((c) => c.shortLabel === "pull");
    expect(pull?.callLabel).toBe("pull 1: D.Pull()");
    expect(pull?.returnLabel).toMatch(/^S_i=\{A\}, separator B_i = /);
    expect(trace.steps[pull?.firstStep ?? -1]?.line).toBe(8);
    expect(trace.steps[pull?.lastStep ?? -1]?.line).toBe(10);
    // The pull ends right where the recursive call it feeds begins.
    const next = call(timeline, call(timeline, 0).children[call(timeline, 0).children.indexOf(pull?.id ?? -1) + 1] ?? -1);
    expect(next.firstStep).toBe((pull?.lastStep ?? 0) + 1);
    expect(trace.frames[next.frameId]?.algorithm).toBe("BMSSP");
  });
});

describe("settled versus returned", () => {
  const partial = timeline.calls.find(
    (c) => c.kind === "frame" && trace.frames[c.frameId]?.algorithm === "BaseCase" && c.status === "partial",
  );

  it("flags what a partial BaseCase popped but did not return", () => {
    expect(partial).toBeDefined();
    const frame = trace.frames[partial?.frameId ?? -1];
    const kept = settledNotReturned(trace, partial ?? call(timeline, 0));
    expect(kept.length).toBeGreaterThan(0);
    for (const v of kept) {
      expect(frame?.ret?.kind === "bounded" && frame.ret.complete.includes(v)).toBe(false);
    }
    // Calls that return everything they settle flag nothing.
    expect(settledNotReturned(trace, call(timeline, 0))).toEqual([]);
  });

  it("finds the call that later returns a kept-back vertex", () => {
    const kept = settledNotReturned(trace, partial ?? call(timeline, 0));
    const returned = firstReturnedIn(trace, timeline);
    for (const v of kept) {
      const by = returned.get(v);
      expect(by).toBeDefined();
      expect(by?.lastStep).toBeGreaterThan(partial?.lastStep ?? Infinity);
    }
    for (let v = 0; v < 8; v++) expect(returned.has(v)).toBe(true);
  });
});

describe("callAtStep", () => {
  it("finds the innermost call running at a step", () => {
    const step = trace.steps.find((s) => s.algorithm === "BaseCase");
    expect(callAtStep(timeline, step?.index ?? -1)?.frameId).toBe(step?.frameId);
    // Step 0 is the top-level call's own first line: its `setup` bar.
    expect(callAtStep(timeline, 0)?.kind).toBe("own");
    expect(callAtStep(timeline, 0)?.parent).toBe(0);

    const relax = trace.steps.find((s) => s.algorithm === "BMSSP" && s.line === 15);
    const loop = callAtStep(timeline, relax?.index ?? -1);
    expect(loop?.kind).toBe("loop");
    expect(loop?.frameId).toBe(relax?.frameId);
  });
});

describe("neighbourCall", () => {
  const root = call(timeline, 0);
  const [first, second] = root.children;

  it("moves to the parent and the first child", () => {
    expect(neighbourCall(timeline, 0, "parent")).toBe(0);
    expect(neighbourCall(timeline, 0, "child")).toBe(first);
    expect(neighbourCall(timeline, first ?? -1, "parent")).toBe(0);
  });

  it("walks siblings, climbing to the parent at either end", () => {
    expect(neighbourCall(timeline, first ?? -1, "next")).toBe(second);
    expect(neighbourCall(timeline, second ?? -1, "prev")).toBe(first);
    expect(neighbourCall(timeline, first ?? -1, "prev")).toBe(0);

    // The first grandchild's last sibling continues to its parent's next sibling.
    const middle = call(timeline, second ?? -1);
    const lastGrandchild = middle.children.at(-1);
    if (lastGrandchild !== undefined && root.children.length > 2) {
      expect(neighbourCall(timeline, lastGrandchild, "next")).toBe(root.children[2]);
    }
    expect(neighbourCall(timeline, 0, "next")).toBe(0);
  });

  it("lists ancestors nearest first", () => {
    const deepest = timeline.calls.reduce((a, b) => (b.depth > a.depth ? b : a));
    const chain = ancestorsOf(timeline, deepest.id);
    expect(chain).toHaveLength(deepest.depth);
    expect(chain.at(-1)).toBe(0);
    expect(chain[0]).toBe(deepest.parent);
  });
});

describe("diffSnapshots", () => {
  it("reports improved distances and newly settled vertices", () => {
    const first = trace.steps[0] ?? null;
    const last = trace.steps[trace.steps.length - 1] ?? null;
    const diff = diffSnapshots(first, last);
    expect(diff.improved.map((d) => d.vertex)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(diff.improved[0]).toEqual({ vertex: 1, from: "∞", to: "2" });
    expect(diff.settled.length).toBeGreaterThan(0);
    expect(diffSnapshots(last, last)).toEqual({ improved: [], settled: [] });
    expect(diffSnapshots(null, last)).toEqual({ improved: [], settled: [] });
  });

  it("summarizes long vertex lists", () => {
    expect(summarizeVertices([])).toBe("none");
    expect(summarizeVertices([0, 1, 2], 2)).toBe("A, B +1 more");
  });
});

describe("step windows", () => {
  it("zooms about the anchor and clamps to the run", () => {
    const win = zoomWindow({ from: 0, to: 100 }, 0.5, 50, 100);
    expect(win).toEqual({ from: 25, to: 75 });
    expect(zoomWindow({ from: 0, to: 100 }, 0.5, 0, 100)).toEqual({ from: 0, to: 50 });
    expect(zoomWindow(win, 10, 50, 100)).toEqual(fullWindow(100));
    // Never narrower than eight steps.
    expect(zoomWindow(win, 0.0001, 50, 100).to - zoomWindow(win, 0.0001, 50, 100).from).toBe(8);
  });

  it("pans without leaving the run", () => {
    expect(panWindow({ from: 10, to: 30 }, 5, 100)).toEqual({ from: 15, to: 35 });
    expect(panWindow({ from: 10, to: 30 }, -50, 100)).toEqual({ from: 0, to: 20 });
    expect(panWindow({ from: 10, to: 30 }, 500, 100)).toEqual({ from: 80, to: 100 });
  });

  it("frames a call and reveals one off screen", () => {
    const around = windowAround(40, 59, 1000);
    expect(around.from).toBeLessThan(40);
    expect(around.to).toBeGreaterThan(60);

    const win = { from: 0, to: 100 };
    expect(revealInWindow(win, 10, 20, 1000)).toBe(win);
    const right = revealInWindow(win, 150, 160, 1000);
    expect(right.to - right.from).toBe(100);
    expect(right.to).toBeGreaterThanOrEqual(161);
    const wide = revealInWindow(win, 200, 500, 1000);
    expect(wide.from).toBeLessThanOrEqual(200);
    expect(wide.to).toBeGreaterThanOrEqual(501);
  });

  it("picks round axis ticks", () => {
    expect(niceTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(3, 9, 10)).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect(niceTicks(0, 2400, 6)).toEqual([0, 500, 1000, 1500, 2000]);
    expect(niceTicks(5, 5, 4)).toEqual([]);
  });
});

describe("fitLabel", () => {
  const full = "BMSSP(l=2, B=9, |S|=2) → B′=9, |U|=8";
  it("chooses full, truncated, short, or nothing by width", () => {
    expect(fitLabel(full, "l=2", 1000)).toBe(full);
    const cut = fitLabel(full, "l=2", 120);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeLessThan(full.length);
    expect(fitLabel(full, "l=2", 40)).toBe("l=2");
    expect(fitLabel(full, "l=2", 10)).toBe("");
  });
});
