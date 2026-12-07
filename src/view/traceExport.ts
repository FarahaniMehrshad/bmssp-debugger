import { documentToJson } from "../core/graph/io";
import { VERTEX_LABELS, vertexLabel } from "../core/graph/labels";
import { formatKey } from "../core/graph/pathKey";
import type { GraphDocument, VertexId } from "../core/graph/types";
import { LISTINGS } from "../core/listings/code";
import { OP_DESCRIPTIONS, OP_KINDS } from "../core/metrics/OpCounts";
import type { BlockSnapshot } from "../core/structures/BoundedBatchQueue";
import type { HeapSnapshot } from "../core/structures/PriorityQueue";
import type { AlgorithmName, FrozenLocals, Trace, TraceStep } from "../core/trace/types";
import { formatNumber } from "../core/util/format";
import {
  diffSnapshots,
  firstReturnedIn,
  settledNotReturned,
  type CallTimeline,
  type TraceCall,
} from "./callTraceView";
import { formatLocal } from "./valueFormat";

/**
 * A trace written out as Markdown for a reader who was not watching: a person
 * later, or an LLM asked questions about the run. Everything is spelled out
 * in text — vertex labels, the pseudocode line each step executed, what
 * changed at each step — so no context from the app is needed to follow it.
 */

export const TRACE_EXPORT_FORMAT = "bmssp-tracer/trace-export@1";

/** How much of the step-by-step log to include. */
export type ExportDetail = "outline" | "operations" | "full";

export const EXPORT_DETAILS: readonly { value: ExportDetail; label: string; title: string }[] = [
  { value: "outline", label: "Outline", title: "Summary, graph, result and the call tree — no step log" },
  { value: "operations", label: "Operations", title: "Plus one log entry per operation (the debugger's coarse steps)" },
  { value: "full", label: "Every line", title: "Plus one log entry per executed pseudocode line" },
];

export type TracedAlgorithm = "BMSSP" | "Dijkstra";

export interface TraceExportInput {
  readonly algorithm: TracedAlgorithm;
  readonly trace: Trace;
  readonly timeline: CallTimeline;
  readonly document: GraphDocument;
  readonly detail: ExportDetail;
  /** Fixed in tests; defaults to now. */
  readonly generatedAt?: Date;
}

/** Steps the log will contain at a detail level. */
export function loggedSteps(trace: Trace, detail: ExportDetail): TraceStep[] {
  if (detail === "outline") return [];
  if (detail === "full") return [...trace.steps];
  const last = trace.steps.length - 1;
  // The loop test and counter are not operations, but they mark where each
  // while-loop iteration begins, so they stay in.
  return trace.steps.filter(
    (s) =>
      s.major ||
      s.index === 0 ||
      s.index === last ||
      (s.algorithm === "BMSSP" && (s.line === 8 || s.line === 9)),
  );
}

export function exportFileName(input: Pick<TraceExportInput, "algorithm" | "document" | "detail">): string {
  const { order, edges } = input.document.topology;
  return `${input.algorithm.toLowerCase()}-trace-n${order}-m${edges.length}-${input.detail}.md`;
}

export function exportTraceMarkdown(input: TraceExportInput): string {
  const out: string[] = [];
  const push = (...lines: string[]) => out.push(...lines);

  writeHeader(input, push);
  writePrimer(input, push);
  writeSummary(input, push);
  writeGraph(input, push);
  writeResult(input, push);
  writeListings(input, push);
  writeTimeline(input, push);
  writeStepLog(input, push);
  writeReproduce(input, push);

  return out.join("\n") + "\n";
}

type Push = (...lines: string[]) => void;

const OWN_NAMES: Record<string, string> = {
  setup: "setup",
  init: "D init",
  pull: "pull",
  ret: "return",
  test: "loop test",
};

// ── Sections ────────────────────────────────────────────────────────────────

function writeHeader({ algorithm, trace, document, detail, generatedAt }: TraceExportInput, push: Push) {
  const { topology } = document;
  const logged = loggedSteps(trace, detail).length;
  push(
    `# ${algorithm} trace export`,
    "",
    `> Format \`${TRACE_EXPORT_FORMAT}\` · detail: **${detail}** · generated ${(generatedAt ?? new Date()).toISOString()}`,
    `> One recorded run of ${algorithm === "BMSSP" ? "BMSSP (Duan et al., \"Breaking the Sorting Barrier\", arXiv 2504.17033)" : "binary-heap Dijkstra, the baseline BMSSP is compared against"} on a directed graph with ${topology.order} vertices and ${topology.edges.length} edges, from source ${vertexLabel(topology.source)}.`,
    `> The run has ${trace.steps.length} steps; this file logs ${logged === 0 ? "none of them individually (outline only)" : `${logged} of them`}.`,
    "",
  );
}

function writePrimer({ algorithm, detail }: TraceExportInput, push: Push) {
  push(
    "## How to read this file",
    "",
    "- **Vertices** are named by letter: `A` is vertex 0, `B` is 1, and so on (after `9` they become `v62`, `v63`, …). The source is listed in the summary.",
    "- **d̂[v]** is the tentative distance of v (∞ until reached). A vertex is **settled** once its distance is known to be final.",
    "- A **step** (`s123`) is one executed line of the pseudocode below; `L7` means line 7 of the listing named next to it. Steps are numbered from 0 in execution order.",
    "- **Δd̂** lists distances that changed since the previous logged step, as `C ∞→5 (via A)`: old value, new value, and the new predecessor.",
  );
  if (algorithm === "BMSSP") {
    push(
      "- Distances are compared as **path keys** `⟨length, hops, vertex⟩`, so ties in length are broken by hop count and then vertex (the paper's Assumption 2.1). A bound shown as `⟨5, 2, C⟩` is such a key; a bare number is a length.",
      "- **BMSSP(l, B, S)** settles every vertex whose shortest path enters through the frontier S and stays below bound B, recursing on level l−1. It returns **B′** (the bound it actually reached) and **U** (the vertices it completed). Status `success` means it finished below B; `partial` means it stopped early at B′ < B because its work limit k·2^(lt) was hit.",
      "- **FindPivots(B, S)** runs k rounds of Bellman–Ford from S, returning pivots **P** (roots of large shortest-path trees, which seed the recursion) and witnesses **W** (every vertex it reached). Status `early` means it stopped because W grew past k·|S|.",
      "- **BaseCase(B, S)** is the l = 0 case: a small Dijkstra from the single vertex in S that stops after k+1 extractions. It reports `success` if at most k vertices lie below B (then B′ = B), otherwise `partial` with B′ lowered so only k are kept. A BMSSP call at l = 0 that completed nothing shows status `done`.",
      "- **D** is the bounded batch-queue of a BMSSP frame. `D0` holds batch-prepended blocks, `D1` holds inserted blocks (each with its upper bound); entries are `vertex:d̂`. **Pull** removes the smallest batch S_i and returns separator B_i. **K** collects vertices to batch-prepend.",
      "- Bars in the call tree marked **while-loop work** cover one iteration's lines 11–21: folding U_i back in, relaxing its edges and BatchPrepend.",
      "- A BMSSP call's **own steps** — the lines between its child bars — have bars too: `setup` (lines 1–4, up to calling FindPivots or BaseCase), `init` (D.Initialize, inserting the pivots, B′₀), one `pull` per iteration (the loop test, i ← i+1 and D.Pull, which picks the next recursive call's S_i and B_i) and `ret` (the final loop test and line 22, where witnesses from W with d̂ below B′ join U). Together a BMSSP call's children cover every one of its steps.",
      "- **Settled is not the same as returned.** A vertex is marked settled the moment its distance is final: when a Dijkstra-style pop extracts it (in BaseCase), or when a BMSSP call returns it in U (line 22 settles all of U, including witnesses that never went through a recursive call). A **partial** BaseCase pops k+1 vertices, so all k+1 are final, but it returns only those below B′. The vertices it **kept back** are re-queued by the caller and returned in U by a later call. The timeline flags them as `kept back`, and the result table gives both the step where each vertex became final and the call that first returned it.",
    );
  } else {
    push(
      "- **H** is the binary heap of `vertex:d̂` entries (listed sorted by d̂). Each iteration extracts the minimum, settles it, and relaxes its out-edges: an improved vertex is either inserted into H or has its key decreased.",
      "- Relaxation uses strict `<`; the heap orders by `⟨length, hops, vertex⟩` so equal lengths extract in a fixed order.",
    );
  }
  push(
    "- **Bars** (`[b12]`) are the entries of the timeline below, the same bars the app's flame chart draws. Each step in the log names the innermost bar it belongs to.",
    detail === "operations"
      ? "- This export logs only **operation** steps (the lines that do real work); Δ values accumulate across the skipped lines in between."
      : detail === "full"
        ? "- This export logs **every** step."
        : "- This export has **no step log**; ask for a re-export at a finer detail if a question needs individual steps.",
    "",
  );
}

function writeSummary({ algorithm, trace, timeline, document }: TraceExportInput, push: Push) {
  const { topology } = document;
  const weights = topology.edges.map((e) => e.w);
  const final = trace.steps[trace.steps.length - 1];
  push("## Run summary", "");
  push(
    `- Instance: ${topology.order} vertices, ${topology.edges.length} directed edges, source ${vertexLabel(topology.source)}${weights.length > 0 ? `, weights ${formatNumber(Math.min(...weights))}–${formatNumber(Math.max(...weights))}` : ""}.`,
  );
  if (algorithm === "BMSSP") {
    push(`- Parameters: k = ${trace.params.k}, t = ${trace.params.t}, top level L = ${trace.params.topLevel}.`);
  }
  push(
    `- Steps recorded: ${trace.steps.length}${trace.truncated ? " — **truncated**: the step budget ran out, so the run is incomplete" : ""}.`,
    `- Result ${trace.correct ? "**matches**" : "**does not match**"} an independent O(n²) Dijkstra reference.`,
    `- Settled at the end: ${final?.settled.length ?? 0} of ${topology.order} vertices.`,
  );

  const counts = new Map<string, number>();
  for (const call of timeline.calls) {
    const name =
      call.kind === "loop"
        ? "while-loop work"
        : call.kind === "own"
          ? `own steps: ${OWN_NAMES[call.shortLabel] ?? call.shortLabel}`
        : call.kind === "edge"
          ? "edge relaxations"
          : call.kind === "phase"
            ? call.shortLabel === "init" || call.shortLabel === "exit"
              ? call.shortLabel
              : "iterations"
            : (call.callLabel.split("(")[0] ?? call.callLabel);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  push(
    `- Timeline bars: ${timeline.calls.length} (${[...counts].map(([name, n]) => `${name} ${n}`).join(", ")}).`,
  );
  if (algorithm === "BMSSP") {
    const statuses = new Map<string, number>();
    for (const frame of trace.frames) {
      const key = `${frame.algorithm} ${frame.status}`;
      statuses.set(key, (statuses.get(key) ?? 0) + 1);
    }
    push(`- Call outcomes: ${[...statuses].map(([key, n]) => `${key} ×${n}`).join(", ")}.`);
  }
  push(
    `- Operation counts: ${OP_KINDS.map((kind) => `${kind} ${trace.ops[kind]} (${OP_DESCRIPTIONS[kind]})`).join("; ")}.`,
    "",
  );
}

function writeGraph({ document }: TraceExportInput, push: Push) {
  const { topology } = document;
  push("## Graph", "");
  if (topology.order <= VERTEX_LABELS.length) {
    push(`Vertex names: ${Array.from({ length: topology.order }, (_, v) => `${vertexLabel(v)}=${v}`).join(", ")}.`, "");
  }
  push("Out-edges of each vertex, as `→target weight` (edge index in brackets):", "", "```text");
  const byVertex = new Map<VertexId, string[]>();
  topology.edges.forEach((e, i) => {
    const list = byVertex.get(e.u) ?? [];
    list.push(`→${vertexLabel(e.v)} ${formatNumber(e.w)} [e${i}]`);
    byVertex.set(e.u, list);
  });
  for (let v = 0; v < topology.order; v++) {
    const list = byVertex.get(v);
    push(`${vertexLabel(v)}${v === topology.source ? " (source)" : ""}: ${list ? list.join(", ") : "no out-edges"}`);
  }
  push("```", "");
}

function writeResult({ algorithm, trace, timeline, document }: TraceExportInput, push: Push) {
  const final = trace.steps[trace.steps.length - 1];
  if (!final) return;
  const order = document.topology.order;
  const firstReached = new Array<number>(order).fill(-1);
  const settledAt = new Array<number>(order).fill(-1);
  for (const step of trace.steps) {
    step.distances.forEach((d, v) => {
      if (firstReached[v] === -1 && d < Infinity) firstReached[v] = step.index;
    });
    for (const v of step.settled) if (settledAt[v] === -1) settledAt[v] = step.index;
  }

  const returned = algorithm === "BMSSP" ? firstReturnedIn(trace, timeline) : null;
  push(
    "## Final result",
    "",
    returned
      ? "`settled at` is the step where d̂ became final; `first returned in U` is the call that first handed the vertex back as complete (it can come later — see *Settled is not the same as returned*)."
      : "`settled at` is the step where the vertex was extracted from H and its distance became final.",
    "",
    returned
      ? "| vertex | d̂ | reference | ok | predecessor | first reached at | settled at | first returned in U |"
      : "| vertex | d̂ | reference | ok | predecessor | first reached at | settled at |",
    returned ? "|---|---|---|---|---|---|---|---|" : "|---|---|---|---|---|---|---|",
  );
  for (let v = 0; v < order; v++) {
    const d = final.distances[v] ?? Infinity;
    const ref = trace.reference[v] ?? Infinity;
    const pred = final.predecessors[v] ?? -1;
    push(
      `| ${vertexLabel(v)} | ${formatNumber(d)} | ${formatNumber(ref)} | ${d === ref ? "✓" : "✗"} | ${pred >= 0 ? vertexLabel(pred) : "—"} | ${stepRef(firstReached[v])} | ${stepRef(settledAt[v])} |${returned ? ` ${returnedRef(returned.get(v))} |` : ""}`,
    );
  }
  push("");
}

function writeListings({ algorithm, trace }: TraceExportInput, push: Push) {
  const used: AlgorithmName[] =
    algorithm === "Dijkstra"
      ? ["Dijkstra"]
      : (["BMSSP", "FindPivots", "BaseCase"] as const).filter((name) =>
          trace.frames.some((f) => f.algorithm === name),
        );
  push("## Pseudocode", "", "Line numbers match the `L` numbers in the step log.", "");
  for (const name of used) {
    const listing = LISTINGS[name];
    push(`### ${listing.title} — ${listing.caption}`, "", "```text");
    for (const line of listing.lines) {
      push(`${String(line.number).padStart(2)}  ${"  ".repeat(line.indent)}${line.text}`);
    }
    push("```", "");
  }
}

function writeTimeline({ algorithm, trace, timeline }: TraceExportInput, push: Push) {
  push(
    "## Timeline",
    "",
    algorithm === "BMSSP"
      ? "The call tree in execution order. Indentation is call depth; each bar covers the steps `sFirst–sLast` executed inside it. The second line gives the call's inputs and outputs, then what changed in the graph between the call's first step and the caller's next step."
      : "The run in execution order: the whole run, then init / each ExtractMin iteration / exit, then each edge relaxation inside an iteration. Each bar covers the steps `sFirst–sLast`; the second line says what changed between its first step and the step after it.",
    "",
  );
  for (const call of timeline.calls) {
    const indent = "  ".repeat(call.depth);
    push(
      `${indent}- [b${call.id}] s${call.firstStep}–s${call.lastStep} · ${call.callLabel} → ${call.returnLabel} · ${call.status}`,
    );
    const keptBack = settledNotReturned(trace, call);
    const details = [
      ...callIo(call, trace),
      changeSummary(trace.steps[call.beforeStep] ?? null, trace.steps[call.afterStep] ?? null),
      keptBack.length > 0
        ? `kept back ${setText(keptBack)}: final but not returned in U — the caller re-queues ${keptBack.length === 1 ? "it" : "them"}`
        : "",
    ].filter((s) => s !== "");
    if (details.length > 0) push(`${indent}  ${details.join(" · ")}`);
  }
  push("");
}

function writeStepLog(input: TraceExportInput, push: Push) {
  const { trace, timeline, detail } = input;
  const steps = loggedSteps(trace, detail);
  if (steps.length === 0) return;

  push(
    "## Step log",
    "",
    "Each entry: `s<step> [b<bar>] <procedure> L<line>: <pseudocode line> — <what happened>`, then indented lines for what changed:",
    "`Δd̂` distances (old→new, via predecessor) · `settled+` newly settled vertices · `vars` local variables that changed in this frame (all of them on a frame's first logged step) · `edge` the edge now under consideration (stays current until the next `edge` line) · `pulled` the batch a Pull returned · `D`/`H` the frame's queue or heap whenever its contents changed.",
    "",
    "```text",
  );

  const barAt = innermostBars(timeline, trace.steps.length);
  let previous: TraceStep | null = null;
  const lastLocals = new Map<number, FrozenLocals>();
  const lastQueue = new Map<number, string>();
  const lastHeap = new Map<number, string>();
  let lastEdge: number | undefined;

  for (const step of steps) {
    const listing = LISTINGS[step.algorithm];
    const code = listing.lines.find((l) => l.number === step.line)?.text ?? "";
    push(
      `s${step.index} [b${barAt[step.index] ?? 0}] ${step.algorithm}#${step.frameId} L${step.line}: ${code}${step.note ? ` — ${step.note}` : ""}`,
    );

    const distances = distanceDelta(previous, step);
    if (distances) push(`    Δd̂ ${distances}`);
    const settled = settledDelta(previous, step);
    if (settled) push(`    settled+ ${settled}`);

    const vars = localsDelta(lastLocals.get(step.frameId), step.locals);
    lastLocals.set(step.frameId, step.locals);
    if (vars) push(`    vars ${vars}`);

    const edge =
      step.focus.edge !== undefined && step.focus.edge !== lastEdge
        ? input.document.topology.edges[step.focus.edge]
        : undefined;
    lastEdge = step.focus.edge;
    if (edge) {
      push(`    edge ${vertexLabel(edge.u)}→${vertexLabel(edge.v)} (w=${formatNumber(edge.w)}, e${step.focus.edge})`);
    }
    if (step.focus.pulled && step.focus.pulled.length > 0) {
      push(`    pulled ${setText(step.focus.pulled)}`);
    }

    if (step.queue && step.queueFrameId !== null) {
      const text = queueText(step.queue);
      if (lastQueue.get(step.queueFrameId) !== text) {
        lastQueue.set(step.queueFrameId, text);
        push(`    D(frame #${step.queueFrameId}) ${text}`);
      }
    }
    if (step.heap && step.heapFrameId !== null) {
      const text = heapText(step.heap);
      if (lastHeap.get(step.heapFrameId) !== text) {
        lastHeap.set(step.heapFrameId, text);
        push(`    H(frame #${step.heapFrameId}) ${text}`);
      }
    }
    const frame = trace.frames[step.frameId];
    if (frame?.algorithm === "BaseCase" && frame.ret?.kind === "bounded" && frame.ret.partial && step.index === frame.end) {
      const popped = step.locals["U₀"];
      const returnedSet = new Set(frame.ret.complete);
      const kept = Array.isArray(popped)
        ? popped.filter((v): v is number => typeof v === "number" && !returnedSet.has(v))
        : [];
      if (kept.length > 0) {
        push(`    kept back ${setText(kept)} — popped (so d̂ is final) but not below B′, so not in the returned U`);
      }
    }
    previous = step;
  }
  push("```", "");
}

function writeReproduce({ document }: TraceExportInput, push: Push) {
  push(
    "## Reproduce",
    "",
    "The graph as a `bmssp-tracer/graph@1` file. Save it as `.json` and load it in the app's Graph studio (Graph file → Import) to re-run this trace.",
    "",
    "```json",
    documentToJson(document).trimEnd(),
    "```",
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────────

const stepRef = (index: number | undefined) => (index === undefined || index < 0 ? "never" : `s${index}`);

const returnedRef = (call: TraceCall | undefined) =>
  call ? `[b${call.id}] ${call.callLabel.split("(")[0]} at s${call.lastStep}` : "never";

function setText(vertices: readonly VertexId[]): string {
  return `{${[...vertices].sort((a, b) => a - b).map(vertexLabel).join(", ")}}`;
}

/** Inputs and outputs of a frame bar, from the frame itself. */
function callIo(call: TraceCall, trace: Trace): string[] {
  if (call.kind !== "frame") return [];
  const frame = trace.frames[call.frameId];
  if (!frame || frame.algorithm === "Dijkstra") return [];
  const parts = [`S=${setText(frame.args.sources)}`];
  const ret = frame.ret;
  if (ret?.kind === "pivots") {
    parts.push(`P=${setText(ret.pivots)}`, `W=${setText(ret.witnesses)}`);
  } else if (ret?.kind === "bounded") {
    parts.push(`B′=${formatKey(ret.boundPrime)}`, `U=${setText(ret.complete)}`);
  }
  return parts;
}

function changeSummary(before: TraceStep | null, after: TraceStep | null): string {
  const diff = diffSnapshots(before, after);
  const parts: string[] = [];
  if (diff.improved.length > 0) {
    parts.push(`d̂ improved: ${diff.improved.map((d) => `${vertexLabel(d.vertex)} ${d.from}→${d.to}`).join(", ")}`);
  }
  if (diff.settled.length > 0) parts.push(`settled: ${setText(diff.settled)}`);
  return parts.length > 0 ? parts.join(" · ") : "no change to d̂ or settled";
}

/** For each step, the deepest bar covering it. Calls are in pre-order, so children overwrite parents. */
function innermostBars(timeline: CallTimeline, total: number): Int32Array {
  const bars = new Int32Array(total);
  for (const call of timeline.calls) {
    bars.fill(call.id, Math.max(0, call.firstStep), Math.min(total, call.lastStep + 1));
  }
  return bars;
}

function distanceDelta(previous: TraceStep | null, step: TraceStep): string {
  const changes: string[] = [];
  step.distances.forEach((d, v) => {
    const old = previous ? (previous.distances[v] ?? Infinity) : Infinity;
    if (d === old) return;
    const pred = step.predecessors[v] ?? -1;
    changes.push(`${vertexLabel(v)} ${formatNumber(old)}→${formatNumber(d)}${pred >= 0 ? ` (via ${vertexLabel(pred)})` : ""}`);
  });
  return changes.join(", ");
}

function settledDelta(previous: TraceStep | null, step: TraceStep): string {
  const before = new Set(previous?.settled ?? []);
  const added = step.settled.filter((v) => !before.has(v));
  return added.length > 0 ? setText([...added].sort((a, b) => a - b)) : "";
}

function localsDelta(before: FrozenLocals | undefined, now: FrozenLocals): string {
  const changes: string[] = [];
  for (const [name, value] of Object.entries(now)) {
    const old = before?.[name];
    if (before && old !== undefined && sameValue(old, value)) continue;
    changes.push(`${name}=${formatLocal(value, name).replace(/\s+\(\d+\)$/, "").replace(/\s+\(index \d+\)$/, "")}`);
  }
  return changes.join(", ");
}

function sameValue(a: FrozenLocals[string], b: FrozenLocals[string]): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }
  return a === b;
}

function entries(items: readonly { key: number; value: number }[]): string {
  return items.map((item) => `${vertexLabel(item.key)}:${formatNumber(item.value)}`).join(" ");
}

function queueText(queue: BlockSnapshot): string {
  const d0 = queue.prepended.map((block) => `[${entries(block)}]`).join(" ");
  const d1 = queue.inserted.map((block) => `(bound ${formatKey(block.bound)}) [${entries(block.items)}]`).join(" ");
  return `size ${queue.size}, block cap M=${queue.capacity}, bound ${formatKey(queue.upperBound)} · D0: ${d0 || "∅"} · D1: ${d1 || "∅"}`;
}

function heapText(heap: HeapSnapshot): string {
  if (heap.length === 0) return "∅";
  const sorted = [...heap].sort((a, b) => a.value - b.value || a.key - b.key);
  return `[${entries(sorted)}]`;
}
