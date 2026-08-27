import type { VertexId } from "../core/graph/types";
import type { TraceStep } from "../core/trace/types";

/**
 * The paper's sets, flattened into the form the canvas actually needs.
 *
 * Built once per step and handed to the renderers, so no component has to know
 * the shape of a `TraceStep` — they only ask "is this vertex a pivot?".
 */
export interface Highlights {
  readonly frontier: ReadonlySet<VertexId>;
  readonly witnesses: ReadonlySet<VertexId>;
  readonly pivots: ReadonlySet<VertexId>;
  readonly complete: ReadonlySet<VertexId>;
  readonly queued: ReadonlySet<VertexId>;
  readonly heaped: ReadonlySet<VertexId>;
  readonly forest: ReadonlySet<number>;
  readonly activeEdge: number | null;
  readonly relaxedVertex: VertexId | null;
  readonly activeVertex: VertexId | null;
  readonly probing: boolean;
}

const EMPTY_VERTICES: ReadonlySet<VertexId> = new Set();
const EMPTY_EDGES: ReadonlySet<number> = new Set();

export const NO_HIGHLIGHTS: Highlights = {
  frontier: EMPTY_VERTICES,
  witnesses: EMPTY_VERTICES,
  pivots: EMPTY_VERTICES,
  complete: EMPTY_VERTICES,
  queued: EMPTY_VERTICES,
  heaped: EMPTY_VERTICES,
  forest: EMPTY_EDGES,
  activeEdge: null,
  relaxedVertex: null,
  activeVertex: null,
  probing: false,
};

export function computeHighlights(step: TraceStep | null): Highlights {
  if (!step) return NO_HIGHLIGHTS;
  const sets = step.focus.sets ?? {};
  const union = (...groups: (readonly VertexId[] | undefined)[]): Set<VertexId> => {
    const out = new Set<VertexId>();
    for (const group of groups) for (const v of group ?? []) out.add(v);
    return out;
  };

  const queued = new Set<VertexId>();
  if (step.queue) {
    for (const block of step.queue.prepended) for (const item of block) queued.add(item.key);
    for (const block of step.queue.inserted) for (const item of block.items) queued.add(item.key);
  }

  return {
    frontier: union(sets.S, sets.Si),
    witnesses: union(sets.W, sets.Wi),
    pivots: union(sets.P),
    complete: union(sets.U, sets.U0, sets.Ui, step.settled),
    queued,
    heaped: new Set((step.heap ?? []).map((entry) => entry.key)),
    forest: new Set(step.focus.forest ?? []),
    activeEdge: step.focus.edge ?? null,
    relaxedVertex: step.focus.relaxed ?? null,
    activeVertex: step.focus.node ?? null,
    probing: step.focus.probe === true,
  };
}
