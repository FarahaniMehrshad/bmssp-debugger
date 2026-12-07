import { vertexLabel } from "../core/graph/labels";
import type { FrameStatus, Trace, TraceStep } from "../core/trace/types";
import { palette } from "../styles/palette";
import type { CallTimeline, TraceCall } from "./callTraceView";

/**
 * Dijkstra's run in the same flame-chart shape as BMSSP's calls. Dijkstra
 * never recurses, so the rows are its loop structure instead: the whole run,
 * then initialisation, one bar per ExtractMin iteration and the exit, then
 * one bar per edge relaxation inside each iteration.
 */

export const DIJKSTRA_COLORS = {
  run: palette.baseline,
  iteration: palette.frontier,
  bookkeeping: "#6f7f9c",
  inserted: palette.complete,
  decreased: palette.pivot,
  unchanged: "#4a5874",
} as const;

const LINE = { loopTest: 4, extract: 5, edge: 7, compare: 8, insert: 11, decrease: 13 } as const;

type Draft = { -readonly [K in keyof TraceCall]: TraceCall[K] } & { children: number[] };

export function buildDijkstraTimeline(trace: Trace): CallTimeline {
  const { steps } = trace;
  if (steps.length === 0) return { calls: [], rowLabels: [], totalSteps: 0 };
  const lastIndex = steps.length - 1;
  const truncated = trace.truncated;

  const calls: Draft[] = [];
  const statusFor = (lastStep: number): FrameStatus =>
    truncated && lastStep === lastIndex ? "truncated" : "done";
  const add = (
    draft: Omit<Draft, "id" | "children" | "beforeStep" | "afterStep" | "status" | "frameId">,
  ): number => {
    const id = calls.length;
    calls.push({
      ...draft,
      id,
      frameId: 0,
      children: [],
      beforeStep: draft.firstStep,
      afterStep: Math.min(draft.lastStep + 1, lastIndex),
      status: statusFor(draft.lastStep),
    });
    if (draft.parent !== null) calls[draft.parent]?.children.push(id);
    return id;
  };

  const settledAtEnd = steps[lastIndex]?.settled.length ?? 0;
  const root = add({
    kind: "frame",
    depth: 0,
    parent: null,
    callLabel: steps[0]?.note || "Dijkstra(s)",
    returnLabel: truncated ? "truncated" : `${settledAtEnd} settled`,
    shortLabel: "Dijkstra",
    firstStep: 0,
    lastStep: lastIndex,
    color: DIJKSTRA_COLORS.run,
  });

  const loopTests = steps.filter((s) => s.line === LINE.loopTest).map((s) => s.index);
  const firstTest = loopTests[0] ?? lastIndex + 1;
  if (firstTest > 0) {
    add({
      kind: "phase",
      depth: 1,
      parent: root,
      callLabel: "init: d̂[s] = 0, H = [s]",
      returnLabel: steps[firstTest - 1]?.note ?? "",
      shortLabel: "init",
      firstStep: 0,
      lastStep: firstTest - 1,
      color: DIJKSTRA_COLORS.bookkeeping,
    });
  }

  let iteration = 0;
  loopTests.forEach((start, k) => {
    const end = (loopTests[k + 1] ?? lastIndex + 1) - 1;
    const extract = steps[start + 1];
    if (extract?.line !== LINE.extract || extract.index > end) {
      add({
        kind: "phase",
        depth: 1,
        parent: root,
        callLabel: "exit: H is empty",
        returnLabel: steps[end]?.note ?? "",
        shortLabel: "exit",
        firstStep: start,
        lastStep: end,
        color: DIJKSTRA_COLORS.bookkeeping,
      });
      return;
    }

    iteration++;
    const u = extract.locals.u;
    const edgeStarts: number[] = [];
    for (let i = start; i <= end; i++) if (steps[i]?.line === LINE.edge) edgeStarts.push(i);

    const outcomes = edgeStarts.map((first, j) => {
      const last = (edgeStarts[j + 1] ?? end + 1) - 1;
      return { first, last, ...edgeOutcome(steps, first, last) };
    });
    const improved = outcomes.filter((o) => o.kind !== "unchanged").length;

    const iterationId = add({
      kind: "phase",
      depth: 1,
      parent: root,
      callLabel: `#${iteration} ${extract.note}`,
      returnLabel: `${outcomes.length} edge${outcomes.length === 1 ? "" : "s"}, ${improved} improved`,
      shortLabel: typeof u === "number" ? vertexLabel(u) : `#${iteration}`,
      firstStep: start,
      lastStep: end,
      color: DIJKSTRA_COLORS.iteration,
    });

    for (const outcome of outcomes) {
      add({
        kind: "edge",
        depth: 2,
        parent: iterationId,
        callLabel: outcome.label,
        returnLabel: outcome.result,
        shortLabel: outcome.short,
        firstStep: outcome.first,
        lastStep: outcome.last,
        color: DIJKSTRA_COLORS[outcome.kind],
      });
    }
  });

  return { calls, rowLabels: ["run", "iter", "edge"], totalSteps: steps.length };
}

type EdgeKind = "inserted" | "decreased" | "unchanged";

function edgeOutcome(
  steps: readonly TraceStep[],
  first: number,
  last: number,
): { kind: EdgeKind; label: string; result: string; short: string } {
  const head = steps[first];
  const { u, v, w_uv: w } = head?.locals ?? {};
  const from = typeof u === "number" ? vertexLabel(u) : "?";
  const to = typeof v === "number" ? vertexLabel(v) : "?";
  const label = `${from}→${to} (w=${typeof w === "number" ? w : "?"})`;

  let kind: EdgeKind = "unchanged";
  let compare = "";
  for (let i = first; i <= last; i++) {
    const step = steps[i];
    if (!step) continue;
    if (step.line === LINE.compare) compare = step.note;
    if (step.line === LINE.insert) kind = "inserted";
    if (step.line === LINE.decrease) kind = "decreased";
  }
  const action =
    kind === "inserted" ? "H.Insert" : kind === "decreased" ? "H.DecreaseKey" : "no change";
  return { kind, label, result: compare ? `${compare} · ${action}` : action, short: `→${to}` };
}
