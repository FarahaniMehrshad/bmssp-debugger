import { vertexLabel } from "../core/graph/labels";
import type { VertexId } from "../core/graph/types";
import type { Frame, FrameStatus, Trace, TraceStep } from "../core/trace/types";
import { clamp, formatNumber } from "../core/util/format";
import { palette } from "../styles/palette";
import { COLOR_BY_ALGORITHM, describeCall, describeReturn } from "./callStackView";

/**
 * BMSSP on the Trace screen, as a flame chart: time (step index) runs left to
 * right, one row per call depth, and every call is a bar over the steps it
 * ran. Whatever a call makes — FindPivots, the recursive BMSSP calls, each
 * while-loop iteration's relax-and-prepend work, BaseCase — sits in the row
 * under it, inside its span.
 */

export interface TraceCall {
  readonly id: number;
  /**
   * `frame` for a procedure call, `loop` for one BMSSP iteration's
   * relax-and-prepend work, `own` for a BMSSP call's own lines between those
   * (setup, D initialisation, each pull, the return); Dijkstra's timeline
   * uses `phase` for the run's init / iteration / exit stretches and `edge`
   * for one relaxation.
   */
  readonly kind: "frame" | "loop" | "own" | "phase" | "edge";
  /** The callee frame, or for `loop` the BMSSP frame whose loop it is. */
  readonly frameId: number;
  /** Row of the flame chart: 0 for the top-level call. */
  readonly depth: number;
  /** Enclosing call id; `null` for the top-level call. */
  readonly parent: number | null;
  /** Calls made inside this one, in execution order. */
  readonly children: readonly number[];
  readonly callLabel: string;
  readonly returnLabel: string;
  /** Fits a narrow bar: `l=2`, `FP`, `BC`, `lp`. */
  readonly shortLabel: string;
  /** Step showing the state as the call begins. */
  readonly beforeStep: number;
  /** Step showing the state once the caller has the result back. */
  readonly afterStep: number;
  /** First and last step executed inside the call; the bar spans [firstStep, lastStep + 1). */
  readonly firstStep: number;
  readonly lastStep: number;
  readonly status: FrameStatus;
  readonly color: string;
}

export interface CallTimeline {
  /** Every call in execution (pre-)order, so a call's id is its position. */
  readonly calls: readonly TraceCall[];
  /** One label per row: `l=3`, …, `l=0`, `base`. */
  readonly rowLabels: readonly string[];
  readonly totalSteps: number;
}

const LOOP_FIRST_LINE = 11;
const LOOP_LAST_LINE = 21;

const SHORT_LABEL: Record<Frame["algorithm"], string> = {
  BMSSP: "BMSSP",
  FindPivots: "FP",
  BaseCase: "BC",
  Dijkstra: "Dij",
};

interface LoopSegment {
  readonly first: number;
  last: number;
}

/** A bar before ids are assigned: the tree is built first, then numbered in pre-order. */
type Bar = Omit<TraceCall, "id" | "depth" | "parent" | "children">;
interface BarNode {
  readonly bar: Bar;
  readonly kids: BarNode[];
}

/** Bars for a BMSSP call's own lines: what runs between its child bars. */
export const OWN_STEPS_COLOR = "#6f7f9c";

export function buildCallTimeline(trace: Trace): CallTimeline {
  const { frames, steps } = trace;
  if (frames.length === 0 || steps.length === 0) {
    return { calls: [], rowLabels: [], totalSteps: steps.length };
  }
  const lastIndex = steps.length - 1;

  // Each iteration's work after the recursive call: lines 11 through 21.
  const loopSegments = new Map<number, LoopSegment[]>();
  for (const step of steps) {
    if (step.algorithm !== "BMSSP") continue;
    if (step.line === LOOP_FIRST_LINE) {
      const list = loopSegments.get(step.frameId) ?? [];
      list.push({ first: step.index, last: -1 });
      loopSegments.set(step.frameId, list);
    } else if (step.line === LOOP_LAST_LINE) {
      const open = loopSegments.get(step.frameId)?.at(-1);
      if (open && open.last < 0) open.last = step.index;
    }
  }

  const visit = (frameId: number): BarNode | null => {
    const frame = frames[frameId];
    if (!frame) return null;
    const firstStep = Math.min(frame.start, lastIndex);
    const lastStep = frame.end >= frame.start ? frame.end : lastIndex;
    const bar: Bar = {
      kind: "frame",
      frameId,
      callLabel: describeCall(frame),
      returnLabel:
        frame.status === "truncated" ? "truncated" : describeReturn(frame).replace(/^→ /, ""),
      shortLabel:
        frame.algorithm === "BMSSP" ? `l=${frame.args.level}` : SHORT_LABEL[frame.algorithm],
      beforeStep: firstStep,
      afterStep: Math.min(lastStep + 1, lastIndex),
      firstStep,
      lastStep,
      status: frame.status,
      color: COLOR_BY_ALGORITHM[frame.algorithm],
    };

    const kids: BarNode[] = [];
    const segments = loopSegments.get(frameId) ?? [];
    let iteration = 0;
    for (const childId of frame.children) {
      const child = visit(childId);
      if (child) kids.push(child);
      if (frame.algorithm !== "BMSSP" || frames[childId]?.algorithm !== "BMSSP") continue;
      const segment = segments[iteration++];
      if (!segment) continue;
      const first = steps[segment.first];
      const last = segment.last >= 0 ? steps[segment.last] : undefined;
      kids.push({
        bar: {
          kind: "loop",
          frameId,
          callLabel: loopCallLabel(first, iteration),
          returnLabel: last ? last.note : "truncated",
          shortLabel: "lp",
          beforeStep: segment.first,
          afterStep: last ? last.index : lastIndex,
          firstStep: segment.first,
          lastStep: last ? last.index : lastIndex,
          status: last ? "done" : "truncated",
          color: palette.pivot,
        },
        kids: [],
      });
    }

    if (frame.algorithm === "BMSSP") {
      kids.push(...ownStepBars(steps, frameId, firstStep, lastStep, kids, lastIndex));
      kids.sort((x, y) => x.bar.firstStep - y.bar.firstStep);
    }
    return { bar, kids };
  };

  const calls: Draft[] = [];
  const number = (node: BarNode, parent: number | null, depth: number): void => {
    const id = calls.length;
    calls.push({ ...node.bar, id, depth, parent, children: [] });
    for (const kid of node.kids) {
      calls[id]?.children.push(calls.length);
      number(kid, id, depth + 1);
    }
  };
  const root = visit(0);
  if (root) number(root, null, 0);

  const topLevel = frames[0]?.args.level ?? 0;
  const rows = Math.max(...calls.map((c) => c.depth)) + 1;
  const rowLabels = Array.from({ length: rows }, (_, r) =>
    r <= topLevel ? `l=${topLevel - r}` : "base",
  );
  return { calls, rowLabels, totalSteps: steps.length };
}

type Draft = { -readonly [K in keyof TraceCall]: TraceCall[K] } & { children: number[] };

const LOOP_TEST_LINE = 8;

/**
 * The stretches of a BMSSP call not covered by any child bar: its own lines.
 * Each run of consecutive own steps is cut at the while-loop test (line 8),
 * giving setup (lines 1–4), D initialisation (4–7), one pull per iteration
 * (8–10) and the return (8, 22) where witnesses from W join U.
 */
function ownStepBars(
  steps: readonly TraceStep[],
  frameId: number,
  firstStep: number,
  lastStep: number,
  kids: readonly BarNode[],
  lastIndex: number,
): BarNode[] {
  const covered = kids
    .map((k) => [k.bar.firstStep, k.bar.lastStep] as const)
    .sort((x, y) => x[0] - y[0]);
  const groups: TraceStep[][] = [];
  let current: TraceStep[] = [];
  let previous = -2;
  let k = 0;
  for (let i = firstStep; i <= lastStep; i++) {
    while (k < covered.length && (covered[k]?.[1] ?? -1) < i) k++;
    const range = covered[k];
    if (range && range[0] <= i) {
      i = range[1];
      continue;
    }
    const step = steps[i];
    if (!step || step.frameId !== frameId) continue;
    const split = i !== previous + 1 || (step.line === LOOP_TEST_LINE && current.length > 0);
    if (split && current.length > 0) {
      groups.push(current);
      current = [];
    }
    current.push(step);
    previous = i;
  }
  if (current.length > 0) groups.push(current);

  return groups.map((group) => {
    const first = group[0];
    const last = group[group.length - 1];
    const firstIndex = first?.index ?? firstStep;
    const lastIdx = last?.index ?? firstIndex;
    return {
      bar: {
        ...describeOwnSteps(group),
        kind: "own",
        frameId,
        beforeStep: firstIndex,
        afterStep: Math.min(lastIdx + 1, lastIndex),
        firstStep: firstIndex,
        lastStep: lastIdx,
        status: "done",
        color: OWN_STEPS_COLOR,
      },
      kids: [],
    };
  });
}

function describeOwnSteps(group: readonly TraceStep[]): Pick<Bar, "callLabel" | "returnLabel" | "shortLabel"> {
  const at = (line: number) => group.find((s) => s.line === line);
  const lines = group.map((s) => s.line);
  const ret = at(22);
  if (ret) {
    return { callLabel: "return: U ← U ∪ {x ∈ W : d̂[x] < B′}", returnLabel: ret.note, shortLabel: "ret" };
  }
  const pull = at(10);
  if (pull) {
    const i = at(9)?.locals.i ?? pull.locals.i;
    const pulled = pull.focus.pulled ?? [];
    return {
      callLabel: `pull ${typeof i === "number" ? i : "?"}: D.Pull()`,
      returnLabel: `S_i={${[...pulled].sort((a, b) => a - b).map(vertexLabel).join(", ")}}, ${pull.note.replace(/^Pull → \|S_i\| = \d+, /, "")}`,
      shortLabel: "pull",
    };
  }
  const init = at(5);
  if (init) {
    const parts = [init.note, at(6)?.note, at(7)?.note].filter((n): n is string => Boolean(n));
    return { callLabel: "setup D: Initialize, insert pivots, B′₀", returnLabel: parts.join(" · "), shortLabel: "init" };
  }
  if (lines[0] === 1) {
    return { callLabel: `enter: ${at(2)?.note ?? ""}`.trim(), returnLabel: group[group.length - 1]?.note ?? "", shortLabel: "setup" };
  }
  if (lines.every((l) => l === LOOP_TEST_LINE)) {
    return { callLabel: "while-loop test", returnLabel: group[0]?.note ?? "", shortLabel: "test" };
  }
  return { callLabel: `lines ${[...new Set(lines)].join(", ")}`, returnLabel: group[group.length - 1]?.note ?? "", shortLabel: "·" };
}

function loopCallLabel(step: TraceStep | undefined, iteration: number): string {
  const received = step?.locals.U_i;
  const size = Array.isArray(received) ? received.length : 0;
  return `iteration ${iteration}: relax |U_i|=${size}`;
}

/** The innermost call executing at `stepIndex`. */
export function callAtStep(timeline: CallTimeline, stepIndex: number): TraceCall | null {
  let best: TraceCall | null = null;
  for (const call of timeline.calls) {
    if (call.firstStep > stepIndex || call.lastStep < stepIndex) continue;
    if (!best || call.firstStep >= best.firstStep) best = call;
  }
  return best;
}

export type CallDirection = "parent" | "child" | "prev" | "next";

/**
 * Keyboard moves over the call tree. `next` and `prev` stay among siblings;
 * past the last sibling `next` climbs to the nearest ancestor that has one,
 * and before the first `prev` steps up to the parent.
 */
export function neighbourCall(timeline: CallTimeline, id: number, direction: CallDirection): number {
  const { calls } = timeline;
  const call = calls[id];
  if (!call) return id;
  const siblings = (c: TraceCall) => (c.parent === null ? [c.id] : (calls[c.parent]?.children ?? [c.id]));

  switch (direction) {
    case "parent":
      return call.parent ?? id;
    case "child":
      return call.children[0] ?? id;
    case "prev": {
      const list = siblings(call);
      const at = list.indexOf(id);
      return at > 0 ? (list[at - 1] ?? id) : (call.parent ?? id);
    }
    case "next": {
      for (let c: TraceCall | undefined = call; c; c = c.parent === null ? undefined : calls[c.parent]) {
        const list = siblings(c);
        const at = list.indexOf(c.id);
        const after = list[at + 1];
        if (after !== undefined) return after;
      }
      return id;
    }
  }
}

/** All ancestors of a call, nearest first. */
export function ancestorsOf(timeline: CallTimeline, id: number): number[] {
  const out: number[] = [];
  for (let up = timeline.calls[id]?.parent ?? null; up !== null; up = timeline.calls[up]?.parent ?? null) {
    out.push(up);
  }
  return out;
}

export interface SnapshotDiff {
  /** Vertices whose tentative distance dropped, with old and new values. */
  readonly improved: readonly { readonly vertex: VertexId; readonly from: string; readonly to: string }[];
  /** Vertices settled after but not before. */
  readonly settled: readonly VertexId[];
}

export function diffSnapshots(before: TraceStep | null, after: TraceStep | null): SnapshotDiff {
  if (!before || !after) return { improved: [], settled: [] };
  const improved: { vertex: VertexId; from: string; to: string }[] = [];
  after.distances.forEach((to, vertex) => {
    const from = before.distances[vertex] ?? Infinity;
    if (to < from) improved.push({ vertex, from: formatNumber(from), to: formatNumber(to) });
  });
  const wasSettled = new Set(before.settled);
  const settled = after.settled.filter((v) => !wasSettled.has(v)).sort((a, b) => a - b);
  return { improved, settled };
}

/**
 * Vertices whose distance became final during a call but that the call did
 * not return in U. A partial BaseCase pops k+1 vertices (each pop makes d̂
 * final) yet returns only those below B′; the caller puts the rest back into
 * D and a later call returns them.
 */
export function settledNotReturned(trace: Trace, call: TraceCall): VertexId[] {
  if (call.kind !== "frame") return [];
  const frame = trace.frames[call.frameId];
  if (frame?.ret?.kind !== "bounded") return [];
  const diff = diffSnapshots(trace.steps[call.beforeStep] ?? null, trace.steps[call.afterStep] ?? null);
  const returned = new Set(frame.ret.complete);
  return diff.settled.filter((v) => !returned.has(v));
}

/** For each vertex, the first call (by return time) whose returned U contains it. */
export function firstReturnedIn(trace: Trace, timeline: CallTimeline): Map<VertexId, TraceCall> {
  const byReturn = timeline.calls
    .filter((c) => c.kind === "frame" && trace.frames[c.frameId]?.ret?.kind === "bounded")
    .sort((x, y) => x.lastStep - y.lastStep || y.depth - x.depth);
  const first = new Map<VertexId, TraceCall>();
  for (const call of byReturn) {
    const ret = trace.frames[call.frameId]?.ret;
    if (ret?.kind !== "bounded") continue;
    for (const v of ret.complete) if (!first.has(v)) first.set(v, call);
  }
  return first;
}

/** "A, B, C +4 more" for a strip with limited room. */
export function summarizeVertices(vertices: readonly VertexId[], limit = 8): string {
  if (vertices.length === 0) return "none";
  const shown = vertices.slice(0, limit).map(vertexLabel).join(", ");
  return vertices.length > limit ? `${shown} +${vertices.length - limit} more` : shown;
}

// ── Viewport arithmetic for the chart, in step units ────────────────────────

/** The visible stretch of the run, `[from, to)` in steps. */
export interface StepWindow {
  readonly from: number;
  readonly to: number;
}

const MIN_WINDOW = 8;

export const fullWindow = (total: number): StepWindow => ({ from: 0, to: Math.max(1, total) });

function fit(from: number, width: number, total: number): StepWindow {
  const span = Math.max(1, total);
  const w = clamp(width, Math.min(MIN_WINDOW, span), span);
  const start = clamp(from, 0, span - w);
  return { from: start, to: start + w };
}

/** Scales the window by `factor` (< 1 zooms in) keeping `anchor` in place. */
export function zoomWindow(win: StepWindow, factor: number, anchor: number, total: number): StepWindow {
  const width = win.to - win.from;
  const next = clamp(width * factor, Math.min(MIN_WINDOW, Math.max(1, total)), Math.max(1, total));
  const ratio = width > 0 ? (anchor - win.from) / width : 0;
  return fit(anchor - ratio * next, next, total);
}

export function panWindow(win: StepWindow, delta: number, total: number): StepWindow {
  return fit(win.from + delta, win.to - win.from, total);
}

/** Zooms to `[first, last + 1)` with a little margin either side. */
export function windowAround(first: number, last: number, total: number): StepWindow {
  const width = last + 1 - first;
  const margin = Math.max(2, width * 0.08);
  return fit(first - margin, width + 2 * margin, total);
}

/** The smallest pan that brings `[first, last + 1)` on screen; zooms out if it cannot fit. */
export function revealInWindow(win: StepWindow, first: number, last: number, total: number): StepWindow {
  const width = win.to - win.from;
  if (last + 1 - first > width) return windowAround(first, last, total);
  if (first < win.from) return fit(first - width * 0.05, width, total);
  if (last + 1 > win.to) return fit(last + 1 - width * 0.95, width, total);
  return win;
}

/** Round step numbers for the axis: spacing 1, 2 or 5 × 10^k. */
export function niceTicks(from: number, to: number, maxTicks: number): number[] {
  const span = to - from;
  if (!(span > 0) || maxTicks < 1) return [];
  const raw = span / maxTicks;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = Math.max(1, ([1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow));
  const ticks: number[] = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) ticks.push(t);
  return ticks;
}

/** Approximate advance of one monospace glyph at the bar label size. */
export const LABEL_CHAR_PX = 6.3;
const LABEL_PAD_PX = 8;
const MIN_TRUNCATED_CHARS = 14;

/** The richest label a bar `widthPx` wide can hold: full, truncated, short, or none. */
export function fitLabel(full: string, short: string, widthPx: number): string {
  const capacity = Math.floor((widthPx - LABEL_PAD_PX) / LABEL_CHAR_PX);
  if (capacity >= full.length) return full;
  if (capacity >= MIN_TRUNCATED_CHARS) return `${full.slice(0, capacity - 1)}…`;
  if (capacity >= short.length) return short;
  return "";
}
