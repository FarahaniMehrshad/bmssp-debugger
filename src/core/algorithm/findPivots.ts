import { vertexLabel } from "../graph/labels";
import { formatKey, formatKeys, keyLess, TIE_NOTE, type PathKey } from "../graph/pathKey";
import type { VertexId } from "../graph/types";
import { formatNumber } from "../util/format";
import { edgeAt, outgoingEdges, type ExecutionContext } from "./ExecutionContext";

export interface PivotResult {
  readonly pivots: Set<VertexId>;
  readonly witnesses: Set<VertexId>;
}

/**
 * Algorithm 1 — FindPivots.
 *
 * Runs k rounds of Bellman-Ford out of the frontier S. Either the reachable
 * set W blows past k|S| (in which case S itself is returned as the pivot set),
 * or the tight-edge forest F is built and the pivots are the roots of its
 * large trees.
 */
export function findPivots(
  ctx: ExecutionContext,
  bound: PathKey,
  sources: ReadonlySet<VertexId>,
): PivotResult {
  const { labels, tracer, params } = ctx;
  const { k } = params;
  const d = labels.distances;

  const frame = tracer.open(
    "FindPivots",
    { bound, sources: [...sources] },
    { B: formatKey(bound), S: sources, k },
  );
  tracer.emit(
    1,
    { sets: { S: sources } },
    `FindPivots(B=${formatKey(bound)}, |S|=${sources.size})`,
  );

  const witnesses = new Set<VertexId>(sources);
  frame.locals.W = witnesses;
  tracer.emit(2, { sets: { S: sources, W: witnesses } });

  let previous = new Set<VertexId>(sources);
  frame.locals["W₀"] = previous;
  tracer.emit(3, { sets: { S: sources, W: witnesses } });

  for (let round = 1; round <= k; round++) {
    frame.locals.i = round;
    tracer.emit(4, { sets: { W: witnesses } }, `Bellman–Ford round ${round} of ${k}`);

    const discovered = new Set<VertexId>();
    frame.locals["W_i"] = discovered;
    frame.locals["W_{i−1}"] = [...previous];
    tracer.emit(5, { sets: { W: witnesses, Wi: [] } });

    for (const u of previous) {
      for (const edgeIndex of outgoingEdges(ctx, u)) {
        const edge = edgeAt(ctx, edgeIndex);
        if (!edge) continue;
        const v = edge.v;
        const candidate = d[u] + edge.w;
        frame.locals.u = u;
        frame.locals.v = v;
        frame.locals.w_uv = edge.w;
        frame.locals.e = edgeIndex;

        tracer.emit(6, {
          edge: edgeIndex,
          sets: { W: witnesses, Wi: discovered },
        });

        ctx.ops.relax++;
        const improves = labels.improves(u, v, edge.w);
        tracer.emit(
          7,
          { edge: edgeIndex, probe: true, sets: { W: witnesses, Wi: discovered } },
          `${formatNumber(d[u])} + ${edge.w} = ${formatNumber(candidate)} ${improves ? "≤" : ">"} d̂[${vertexLabel(v)}]=${formatNumber(d[v])}${candidate === d[v] ? TIE_NOTE : ""}`,
        );
        if (!improves) continue;

        labels.relax(u, v, candidate, edgeIndex);
        tracer.emit(
          8,
          { edge: edgeIndex, relaxed: v, sets: { W: witnesses, Wi: discovered } },
          `relax → d̂[${vertexLabel(v)}] = ${formatNumber(candidate)}`,
        );

        const reached = labels.keyOf(v);
        const withinBound = keyLess(reached, bound);
        const [shownReached, shownBound] = formatKeys(reached, bound);
        tracer.emit(
          9,
          { edge: edgeIndex, relaxed: v, sets: { W: witnesses, Wi: discovered } },
          `${shownReached} ${withinBound ? "<" : "≥"} B=${shownBound}`,
        );
        if (!withinBound) continue;

        discovered.add(v);
        tracer.emit(10, {
          edge: edgeIndex,
          relaxed: v,
          sets: { W: witnesses, Wi: discovered },
        });
      }
    }

    for (const v of discovered) witnesses.add(v);
    tracer.emit(
      11,
      { sets: { W: witnesses, Wi: discovered } },
      `|W| = ${witnesses.size}`,
    );

    const overgrown = witnesses.size > k * sources.size;
    tracer.emit(
      12,
      { sets: { W: witnesses } },
      `|W|=${witnesses.size} ${overgrown ? ">" : "≤"} k|S|=${k * sources.size}`,
    );

    if (overgrown) {
      const pivots = new Set<VertexId>(sources);
      frame.locals.P = pivots;
      tracer.emit(
        13,
        { sets: { W: witnesses, P: pivots } },
        "frontier already small enough — P ← S",
      );
      tracer.emit(14, { sets: { W: witnesses, P: pivots } }, "return (early exit)");
      tracer.close(
        frame,
        { kind: "pivots", pivots: [...pivots], witnesses: [...witnesses], early: true },
        "early",
      );
      return { pivots, witnesses };
    }

    previous = discovered;
  }

  const { forest, parentOf } = buildTightForest(ctx, witnesses);
  frame.locals.F = () =>
    forest.map((index) => {
      const edge = edgeAt(ctx, index);
      return edge ? `${vertexLabel(edge.u)}→${vertexLabel(edge.v)}` : "?";
    });
  tracer.emit(15, { forest, sets: { W: witnesses } }, `|F| = ${forest.length} tight edges`);

  const subtreeSize = countBySubtreeRoot(ctx, witnesses, parentOf);
  const pivots = new Set<VertexId>();
  for (const u of sources) if ((subtreeSize.get(u) ?? 0) >= k) pivots.add(u);
  frame.locals.P = pivots;
  frame.locals.treeSizes = () =>
    [...sources].map((u) => `${vertexLabel(u)}:${subtreeSize.get(u) ?? 0}`);

  tracer.emit(
    16,
    { forest, sets: { W: witnesses, P: pivots } },
    `pivots = roots of trees with ≥ k=${k} vertices → |P| = ${pivots.size}`,
  );
  tracer.emit(17, { forest, sets: { W: witnesses, P: pivots } }, "return P, W");
  tracer.close(frame, {
    kind: "pivots",
    pivots: [...pivots],
    witnesses: [...witnesses],
    early: false,
  });
  return { pivots, witnesses };
}

/**
 * Line 15 — F = {(u,v) ∈ E : u,v ∈ W, d̂[v] = d̂[u] + w}.
 *
 * Under Assumption 2.1 an edge is tight only if v's recorded path runs
 * through u, so each vertex has at most one tight in-edge — except for
 * parallel copies of the same edge, where the lowest edge index wins.
 *
 * Only edges leaving W can be in F, so only those are inspected — O(Σ deg⁺(W))
 * rather than a pass over all of E on every call.
 */
function buildTightForest(
  ctx: ExecutionContext,
  witnesses: ReadonlySet<VertexId>,
): { forest: number[]; parentOf: Map<VertexId, VertexId> } {
  const { distances: d, hops, predecessors } = ctx.labels;
  const parentEdge = new Map<VertexId, number>();
  for (const u of witnesses) {
    for (const index of outgoingEdges(ctx, u)) {
      ctx.ops.scan++;
      const edge = edgeAt(ctx, index);
      if (!edge || !witnesses.has(edge.v)) continue;
      // Tight under Assumption 2.1: v's recorded path is u's path plus this edge.
      if (d[edge.v] !== d[u] + edge.w) continue;
      if (hops[edge.v] !== hops[u] + 1 || predecessors[edge.v] !== u) continue;
      const current = parentEdge.get(edge.v);
      if (current === undefined || index < current) parentEdge.set(edge.v, index);
    }
  }
  // Ascending edge order is for display only; the forest itself is `parentOf`.
  const forest = [...parentEdge.values()].sort((a, b) => a - b);
  const parentOf = new Map<VertexId, VertexId>();
  for (const index of forest) {
    const edge = edgeAt(ctx, index);
    if (edge) parentOf.set(edge.v, edge.u);
  }
  return { forest, parentOf };
}

/** Line 16 — how many witnesses hang under each forest root. */
function countBySubtreeRoot(
  ctx: ExecutionContext,
  witnesses: ReadonlySet<VertexId>,
  parentOf: ReadonlyMap<VertexId, VertexId>,
): Map<VertexId, number> {
  const order = ctx.topology.order;
  const rootOf = (v: VertexId): VertexId => {
    let current = v;
    let guard = 0;
    while (parentOf.has(current) && guard++ < order) current = parentOf.get(current) as VertexId;
    ctx.ops.scan += guard + 1;
    return current;
  };
  const counts = new Map<VertexId, number>();
  for (const v of witnesses) {
    const root = rootOf(v);
    counts.set(root, (counts.get(root) ?? 0) + 1);
  }
  return counts;
}
