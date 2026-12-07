import type { VertexId } from "../core/graph/types";
import type { Trace, TraceStep } from "../core/trace/types";
import type { TraceCall } from "./callTraceView";

/** D is BMSSP's block structure (Lemma 3.3); H is a binary heap (BaseCase's, or Dijkstra's). */
export type StructureKind = "D" | "H";

/** How one structure changed between the two snapshots, by vertex. */
export interface StructureChanges {
  readonly added: ReadonlySet<VertexId>;
  readonly removed: ReadonlySet<VertexId>;
  /** Still present, with a smaller key. */
  readonly lowered: ReadonlySet<VertexId>;
}

/** One structure instance shown before and after a bar. */
export interface StructurePair {
  readonly kind: StructureKind;
  /** The frame that owns the structure. */
  readonly owner: number;
  /** e.g. "D of BMSSP#3 (l=2) · enclosing": `name`, then `scope` when there is one. */
  readonly title: string;
  readonly name: string;
  /** "enclosing", "this call's own", or "" when the bar is part of the owner's own work. */
  readonly scope: string;
  /** Steps whose snapshot of this structure is shown on each side. */
  readonly before: TraceStep;
  readonly after: TraceStep;
  readonly changes: StructureChanges;
}

const ownerOf = (step: TraceStep, kind: StructureKind): number | null =>
  kind === "D" ? step.queueFrameId : step.heapFrameId;

/** The vertices a structure holds at a step, with their keys. */
export function structureEntries(step: TraceStep, kind: StructureKind): Map<VertexId, number> {
  const entries = new Map<VertexId, number>();
  if (kind === "H") {
    for (const entry of step.heap ?? []) entries.set(entry.key, entry.value);
    return entries;
  }
  const queue = step.queue;
  if (!queue) return entries;
  for (const block of queue.prepended) for (const entry of block) entries.set(entry.key, entry.value);
  for (const block of queue.inserted) for (const entry of block.items) entries.set(entry.key, entry.value);
  return entries;
}

export function structureChanges(before: TraceStep, after: TraceStep, kind: StructureKind): StructureChanges {
  const was = structureEntries(before, kind);
  const now = structureEntries(after, kind);
  const added = new Set<VertexId>();
  const removed = new Set<VertexId>();
  const lowered = new Set<VertexId>();
  for (const [vertex, value] of now) {
    const old = was.get(vertex);
    if (old === undefined) added.add(vertex);
    else if (value < old) lowered.add(vertex);
  }
  for (const vertex of was.keys()) if (!now.has(vertex)) removed.add(vertex);
  return { added, removed, lowered };
}

/**
 * The D and H worth comparing for a bar. A step only records the innermost D
 * and H, so each structure is shown at the first and last step of the bar's
 * span (its before and after steps included) where it is the innermost one:
 *
 * - the structure in scope when the bar begins or ends: for a call, its
 *   caller's D; for a loop iteration or a Pull, the BMSSP call's own D; for
 *   Dijkstra, the heap;
 * - one the bar itself creates (a BMSSP call's D, a BaseCase's heap), from
 *   its creation to its last state before the call returns.
 *
 * Structures of calls nested deeper are left to their own bars.
 */
export function structurePairs(trace: Trace, call: TraceCall | null): StructurePair[] {
  if (!call) return [];
  const { steps } = trace;
  const lo = Math.max(0, Math.min(call.beforeStep, call.afterStep));
  const hi = Math.min(steps.length - 1, Math.max(call.beforeStep, call.afterStep));
  const first = steps[lo];
  const last = steps[hi];
  if (!first || !last) return [];

  const pairs: StructurePair[] = [];
  for (const kind of ["D", "H"] as const) {
    const candidates = [ownerOf(first, kind), call.kind === "frame" ? call.frameId : null, ownerOf(last, kind)];
    const owners = [...new Set(candidates.filter((o): o is number => o !== null))];
    for (const owner of owners) {
      let from = -1;
      let to = -1;
      for (let i = lo; i <= hi; i++) {
        const step = steps[i];
        if (step && ownerOf(step, kind) === owner) {
          if (from < 0) from = i;
          to = i;
        }
      }
      const before = steps[from];
      const after = steps[to];
      if (!before || !after) continue;
      pairs.push({
        kind,
        owner,
        title: structureTitle(trace, kind, owner, call),
        ...structureName(trace, kind, owner, call),
        before,
        after,
        changes: structureChanges(before, after, kind),
      });
    }
  }
  // Enclosing structures before the ones the bar creates, D before H.
  const created = (p: StructurePair) => (p.owner === call.frameId && call.kind === "frame" ? 1 : 0);
  return pairs.sort((a, b) => created(a) - created(b) || (a.kind === b.kind ? 0 : a.kind === "D" ? -1 : 1));
}

function structureTitle(trace: Trace, kind: StructureKind, owner: number, call: TraceCall): string {
  const { name, scope } = structureName(trace, kind, owner, call);
  return scope === "" ? name : `${name} · ${scope}`;
}

/** The structure's name, and how it relates to the bar ("" when that says nothing). */
export function structureName(
  trace: Trace,
  kind: StructureKind,
  owner: number,
  call: TraceCall,
): { readonly name: string; readonly scope: string } {
  const frame = trace.frames[owner];
  if (!frame) return { name: kind, scope: "" };
  if (frame.algorithm === "Dijkstra") return { name: "H · Dijkstra's heap", scope: "" };
  const name =
    kind === "D" ? `D of BMSSP#${owner} (l=${frame.args.level ?? "?"})` : `H of ${frame.algorithm}#${owner}`;
  if (owner !== call.frameId) return { name, scope: "enclosing" };
  return { name, scope: call.kind === "frame" ? "this call's own" : "" };
}
