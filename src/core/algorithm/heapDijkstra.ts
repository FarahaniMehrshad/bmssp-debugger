import { vertexLabel } from "../graph/labels";
import { INFINITE_KEY } from "../graph/pathKey";
import type { VertexId } from "../graph/types";
import { formatNumber } from "../util/format";
import type { BoundedResult } from "./baseCase";
import { edgeAt, outgoingEdges, type ExecutionContext } from "./ExecutionContext";

/**
 * Binary-heap Dijkstra — the practical baseline BMSSP is raced against.
 *
 * Deliberately built from the same parts as BaseCase (the injected heap, the
 * shared `LabelStore`, the same tracer and op counters) so a side-by-side
 * comparison measures the algorithms rather than their plumbing. Unlike the
 * O(n²) oracle in `core/graph/dijkstra.ts`, this one is under test.
 *
 * Returned as a `BoundedResult` with B′ = ∞: Dijkstra is the unbounded case.
 * Relaxation is the textbook strict `<` on lengths; the heap still orders by
 * full `PathKey`, so equal lengths extract in the same order BaseCase uses.
 */
export function heapDijkstra(ctx: ExecutionContext): BoundedResult {
  const { labels, tracer, structures, ops, topology } = ctx;
  const d = labels.distances;
  const source = topology.source;
  const settled = new Set<VertexId>();

  const frame = tracer.open(
    "Dijkstra",
    { bound: INFINITE_KEY, sources: [source] },
    { s: source, n: topology.order, U: settled },
  );
  tracer.emit(1, { node: source }, `Dijkstra(s=${vertexLabel(source)})`);
  tracer.emit(2, { node: source }, `d̂[${vertexLabel(source)}] = 0, all others ∞`);

  const heap = structures.createHeap();
  tracer.attachHeap(frame, heap);
  heap.insert(source, labels.keyOf(source));
  tracer.emit(3, { node: source }, `H = [⟨${vertexLabel(source)}, 0⟩]`);

  for (;;) {
    const keepGoing = heap.size > 0;
    tracer.emit(
      4,
      { sets: { U: settled } },
      `|H| = ${heap.size} ${keepGoing ? "→ continue" : "→ exit loop"}`,
    );
    if (!keepGoing) break;

    const min = heap.extractMin();
    const u = min.key;
    frame.locals.u = u;
    tracer.emit(
      5,
      { node: u, sets: { U: settled } },
      `ExtractMin → ⟨${vertexLabel(u)}, ${formatNumber(min.rank.dist)}⟩`,
    );

    settled.add(u);
    labels.settle(u);
    tracer.emit(6, { node: u, sets: { U: settled } }, `settled ${settled.size} of ${topology.order}`);

    for (const edgeIndex of outgoingEdges(ctx, u)) {
      const edge = edgeAt(ctx, edgeIndex);
      if (!edge) continue;
      const v = edge.v;
      const candidate = d[u] + edge.w;
      frame.locals.v = v;
      frame.locals.w_uv = edge.w;
      frame.locals.e = edgeIndex;

      tracer.emit(7, { edge: edgeIndex, sets: { U: settled } });

      ops.relax++;
      const improves = candidate < d[v];
      tracer.emit(
        8,
        { edge: edgeIndex, probe: true, sets: { U: settled } },
        `${formatNumber(candidate)} ${improves ? "<" : "≥"} d̂[${vertexLabel(v)}] = ${formatNumber(d[v])}`,
      );
      if (!improves) continue;

      labels.relax(u, v, candidate, edgeIndex);
      tracer.emit(
        9,
        { edge: edgeIndex, relaxed: v, sets: { U: settled } },
        `d̂[${vertexLabel(v)}] = ${formatNumber(candidate)}`,
      );

      const fresh = !heap.has(v);
      tracer.emit(
        10,
        { edge: edgeIndex, relaxed: v, sets: { U: settled } },
        fresh ? `${vertexLabel(v)} not in H` : `${vertexLabel(v)} already in H`,
      );

      if (fresh) {
        heap.insert(v, labels.keyOf(v));
        tracer.emit(11, { edge: edgeIndex, relaxed: v, sets: { U: settled } });
      } else {
        tracer.emit(12, { edge: edgeIndex, sets: { U: settled } });
        heap.decreaseKey(v, labels.keyOf(v));
        tracer.emit(13, { edge: edgeIndex, relaxed: v, sets: { U: settled } });
      }
    }
  }

  tracer.emit(14, { sets: { U: settled } }, `done · ${settled.size} vertices settled`);
  tracer.close(
    frame,
    { kind: "bounded", boundPrime: INFINITE_KEY, complete: [...settled], partial: false },
    "success",
  );
  return { boundPrime: INFINITE_KEY, complete: settled };
}
