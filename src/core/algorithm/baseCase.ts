import { vertexLabel } from "../graph/labels";
import { formatKey, formatKeys, keyLess, maxKey, type PathKey } from "../graph/pathKey";
import type { VertexId } from "../graph/types";
import { formatNumber } from "../util/format";
import { edgeAt, outgoingEdges, type ExecutionContext } from "./ExecutionContext";

export interface BoundedResult {
  /** B′ — the new upper bound this call vouches for. */
  readonly boundPrime: PathKey;
  /** U — vertices whose distance is now final below B′. */
  readonly complete: Set<VertexId>;
}

/**
 * Algorithm 2 — BaseCase.
 *
 * A mini-Dijkstra from the singleton source, stopped as soon as k+1 vertices
 * are settled. Stopping early is what bounds the work; the caller learns how
 * far the result is trustworthy from the returned B′.
 */
export function baseCase(
  ctx: ExecutionContext,
  bound: PathKey,
  sources: ReadonlySet<VertexId>,
): BoundedResult {
  const { labels, tracer, params, structures, ops } = ctx;
  const { k } = params;
  const d = labels.distances;
  const start = [...sources][0] as VertexId;

  const frame = tracer.open(
    "BaseCase",
    { bound, sources: [...sources] },
    { B: formatKey(bound), S: sources, x: start, k },
  );
  tracer.emit(
    1,
    { sets: { S: sources }, node: start },
    `BaseCase(B=${formatKey(bound)}, x=${vertexLabel(start)})`,
  );

  const settledHere = new Set<VertexId>(sources);
  frame.locals["U₀"] = settledHere;
  tracer.emit(2, { sets: { U0: settledHere }, node: start });

  const heap = structures.createHeap();
  tracer.attachHeap(frame, heap);
  heap.insert(start, labels.keyOf(start));
  tracer.emit(
    3,
    { sets: { U0: settledHere }, node: start },
    `H = [⟨${vertexLabel(start)}, ${formatNumber(d[start])}⟩]`,
  );

  for (;;) {
    const keepGoing = heap.size > 0 && settledHere.size < k + 1;
    tracer.emit(
      4,
      { sets: { U0: settledHere } },
      `|H|=${heap.size}, |U₀|=${settledHere.size} ${keepGoing ? "→ continue" : "→ exit loop"}`,
    );
    if (!keepGoing) break;

    const min = heap.extractMin();
    const u = min.key;
    frame.locals.u = u;
    tracer.emit(
      5,
      { node: u, sets: { U0: settledHere } },
      `ExtractMin → ⟨${vertexLabel(u)}, ${formatNumber(min.rank.dist)}⟩`,
    );

    settledHere.add(u);
    labels.settle(u);
    tracer.emit(
      6,
      { node: u, sets: { U0: settledHere } },
      `U₀ now has ${settledHere.size} vertices`,
    );

    for (const edgeIndex of outgoingEdges(ctx, u)) {
      const edge = edgeAt(ctx, edgeIndex);
      if (!edge) continue;
      const v = edge.v;
      const candidate = d[u] + edge.w;
      frame.locals.v = v;
      frame.locals.w_uv = edge.w;
      frame.locals.e = edgeIndex;

      tracer.emit(7, { edge: edgeIndex, sets: { U0: settledHere } });

      ops.relax++;
      const candidateKey = labels.candidateKey(u, v, edge.w);
      const admissible = labels.improves(u, v, edge.w) && keyLess(candidateKey, bound);
      const [shownCandidate, shownBound] = formatKeys(candidateKey, bound);
      tracer.emit(
        8,
        { edge: edgeIndex, probe: true, sets: { U0: settledHere } },
        `${shownCandidate} vs d̂[${vertexLabel(v)}]=${formatNumber(d[v])}, B=${shownBound} → ${admissible ? "relax" : "skip"}`,
      );
      if (!admissible) continue;

      labels.relax(u, v, candidate, edgeIndex);
      tracer.emit(
        9,
        { edge: edgeIndex, relaxed: v, sets: { U0: settledHere } },
        `d̂[${vertexLabel(v)}] = ${formatNumber(candidate)}`,
      );

      const fresh = !heap.has(v);
      tracer.emit(
        10,
        { edge: edgeIndex, relaxed: v, sets: { U0: settledHere } },
        fresh ? `${vertexLabel(v)} not in H` : `${vertexLabel(v)} already in H`,
      );

      if (fresh) {
        heap.insert(v, labels.keyOf(v));
        tracer.emit(11, { edge: edgeIndex, relaxed: v, sets: { U0: settledHere } });
      } else {
        tracer.emit(12, { edge: edgeIndex, sets: { U0: settledHere } });
        heap.decreaseKey(v, labels.keyOf(v));
        tracer.emit(13, { edge: edgeIndex, relaxed: v, sets: { U0: settledHere } });
      }
    }
  }

  const successful = settledHere.size <= k;
  tracer.emit(
    14,
    { sets: { U0: settledHere } },
    `|U₀|=${settledHere.size} ${successful ? "≤" : ">"} k=${k}`,
  );

  let boundPrime: PathKey;
  let complete: Set<VertexId>;
  if (successful) {
    boundPrime = bound;
    complete = new Set(settledHere);
    frame.locals["B′"] = formatKey(boundPrime);
    frame.locals.U = complete;
    tracer.emit(
      15,
      { sets: { U: complete } },
      `successful: B′ = B = ${formatKey(bound)}, |U| = ${complete.size}`,
    );
  } else {
    boundPrime = [...settledHere].map((v) => labels.keyOf(v)).reduce(maxKey);
    ops.compare += Math.max(0, settledHere.size - 1);
    ops.scan += settledHere.size;
    const below = boundPrime;
    complete = new Set([...settledHere].filter((v) => keyLess(labels.keyOf(v), below)));
    frame.locals["B′"] = formatKey(boundPrime);
    frame.locals.U = complete;
    tracer.emit(
      17,
      { sets: { U: complete } },
      `partial: B′ = ${formatKey(boundPrime)}, |U| = ${complete.size}`,
    );
  }

  labels.settleAll(complete);
  tracer.close(
    frame,
    { kind: "bounded", boundPrime, complete: [...complete], partial: !successful },
    successful ? "success" : "partial",
  );
  return { boundPrime, complete };
}
