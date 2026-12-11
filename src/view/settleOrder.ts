import { vertexLabel } from "../core/graph/labels";
import type { VertexId } from "../core/graph/types";
import type { Trace } from "../core/trace/types";
import { formatNumber } from "../core/util/format";

/**
 * Where a run's settle order departs from Dijkstra's. Dijkstra settles in
 * nondecreasing distance, so the reference is just the final distances: a
 * pair is out of order when the farther vertex was settled at an earlier
 * step than the closer one. Vertices at equal distance, or settled at the
 * same step, are never counted against each other.
 */
export interface SettledVertex {
  readonly vertex: VertexId;
  readonly distance: number;
  /** First step at which the vertex appears in `settled`. */
  readonly step: number;
  /** Closer vertices still unsettled when this one was settled. */
  readonly aheadOf: readonly VertexId[];
  /** Farther vertices already settled when this one was. */
  readonly behind: readonly VertexId[];
}

/** Every vertex settled at one step. */
export interface SettleEvent {
  readonly step: number;
  readonly vertices: readonly VertexId[];
  /** Settled ahead of at least one closer vertex. */
  readonly early: readonly VertexId[];
  /** Settled after at least one farther vertex. */
  readonly late: readonly VertexId[];
}

export interface SettleOrder {
  readonly events: readonly SettleEvent[];
  /** Indexed by vertex; undefined for vertices the run never settled. */
  readonly byVertex: readonly (SettledVertex | undefined)[];
  /** Vertices that are early, late, or both. */
  readonly outOfOrder: number;
  /** Pairs settled in the opposite order to their distances. */
  readonly inversions: number;
  /** How many vertices were settled before the first out-of-order one. */
  readonly matchingPrefix: number;
}

export function buildSettleOrder(trace: Trace): SettleOrder {
  const distances = trace.steps.at(-1)?.distances ?? [];
  const stepOf = new Map<VertexId, number>();
  const events: { step: number; vertices: VertexId[] }[] = [];
  for (const step of trace.steps) {
    let fresh: VertexId[] | null = null;
    for (const v of step.settled) {
      if (stepOf.has(v)) continue;
      stepOf.set(v, step.index);
      (fresh ??= []).push(v);
    }
    if (fresh) events.push({ step: step.index, vertices: fresh });
  }

  const settled = [...stepOf.keys()];
  const byVertex: (SettledVertex | undefined)[] = new Array<SettledVertex | undefined>(distances.length).fill(undefined);
  let inversions = 0;
  for (const v of settled) {
    const step = stepOf.get(v) ?? 0;
    const distance = distances[v] ?? Infinity;
    const aheadOf: VertexId[] = [];
    const behind: VertexId[] = [];
    for (const u of settled) {
      const other = stepOf.get(u) ?? 0;
      const d = distances[u] ?? Infinity;
      if (d < distance && other > step) aheadOf.push(u);
      else if (d > distance && other < step) behind.push(u);
    }
    const byDistance = (a: VertexId, b: VertexId) => (distances[a] ?? 0) - (distances[b] ?? 0) || a - b;
    aheadOf.sort(byDistance);
    behind.sort(byDistance);
    inversions += aheadOf.length;
    byVertex[v] = { vertex: v, distance, step, aheadOf, behind };
  }

  const isEarly = (v: VertexId) => (byVertex[v]?.aheadOf.length ?? 0) > 0;
  const isLate = (v: VertexId) => (byVertex[v]?.behind.length ?? 0) > 0;
  const outOfOrder = settled.filter((v) => isEarly(v) || isLate(v)).length;

  let matchingPrefix = 0;
  for (const event of events) {
    if (event.vertices.some((v) => isEarly(v) || isLate(v))) break;
    matchingPrefix += event.vertices.length;
  }

  return {
    events: events.map((e) => ({ ...e, early: e.vertices.filter(isEarly), late: e.vertices.filter(isLate) })),
    byVertex,
    outOfOrder,
    inversions,
    matchingPrefix,
  };
}

/** "V:20". */
export const vertexWithDistance = (order: SettleOrder, v: VertexId): string =>
  `${vertexLabel(v)}:${formatNumber(order.byVertex[v]?.distance ?? Infinity)}`;

/** "V:20, b:19, B:21 +2 more". */
export function listVertices(order: SettleOrder, vertices: readonly VertexId[], shown = 4): string {
  const head = vertices.slice(0, shown).map((v) => vertexWithDistance(order, v)).join(", ");
  return vertices.length > shown ? `${head} +${vertices.length - shown} more` : head;
}

/**
 * One mark per settle event for the flame chart's settle track: ▲ ("up") if
 * a vertex settled ahead of a closer one, ▼ ("down") if one settled after a
 * farther one, a plain tick if the step kept Dijkstra's order.
 */
export function settleTrackMarks(
  order: SettleOrder,
): { step: number; kind: "plain" | "up" | "down" | "both"; title: string }[] {
  return order.events.map((event) => {
    const kind =
      event.early.length > 0 && event.late.length > 0
        ? "both"
        : event.early.length > 0
          ? "up"
          : event.late.length > 0
            ? "down"
            : "plain";
    const head = `s${event.step} · settled ${listVertices(order, event.vertices, 8)}`;
    const lines = describeOutOfOrder(order, event.vertices);
    return {
      step: event.step,
      kind,
      title: [head, ...(lines.length > 0 ? lines : ["in Dijkstra's order"])].join("\n"),
    };
  });
}

/** One line per out-of-order vertex in `vertices`, for tooltips and the summary strip. */
export function describeOutOfOrder(order: SettleOrder, vertices: readonly VertexId[]): string[] {
  const lines: string[] = [];
  for (const v of vertices) {
    const entry = order.byVertex[v];
    if (!entry) continue;
    const name = vertexWithDistance(order, v);
    if (entry.aheadOf.length > 0) lines.push(`▲ ${name} settled ahead of ${listVertices(order, entry.aheadOf)}`);
    if (entry.behind.length > 0) lines.push(`▼ ${name} settled after ${listVertices(order, entry.behind)}`);
  }
  return lines;
}
