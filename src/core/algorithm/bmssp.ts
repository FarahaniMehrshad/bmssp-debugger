import { vertexLabel } from "../graph/labels";
import type { VertexId } from "../graph/types";
import type { KeyedValue } from "../structures/Snapshotable";
import { formatNumber } from "../util/format";
import { baseCase, type BoundedResult } from "./baseCase";
import { edgeAt, outgoingEdges, type ExecutionContext } from "./ExecutionContext";
import { findPivots } from "./findPivots";

/**
 * Algorithm 3 — BMSSP(l, B, S).
 *
 * Shrinks the frontier with FindPivots, then repeatedly pulls the smallest
 * batch out of D and recurses one level down. Each iteration folds the
 * returned U back in by relaxing its out-edges, routing each improved vertex
 * either into D (value in [B_i, B)) or into the batch-prepend set K
 * (value in [B′_i, B_i)).
 */
export function bmssp(
  ctx: ExecutionContext,
  level: number,
  bound: number,
  sources: ReadonlySet<VertexId>,
): BoundedResult {
  const { labels, tracer, params, structures } = ctx;
  const { k, t } = params;
  const d = labels.distances;

  const frame = tracer.open(
    "BMSSP",
    { level, bound, sources: [...sources] },
    { l: level, B: bound, S: [...sources], k, t },
  );
  tracer.emit(
    1,
    { sets: { S: [...sources] } },
    `BMSSP(l=${level}, B=${formatNumber(bound)}, |S|=${sources.size})`,
  );

  const atBase = level === 0;
  tracer.emit(
    2,
    { sets: { S: [...sources] } },
    atBase ? "l = 0 → base case" : `l = ${level} > 0 → recurse`,
  );

  if (atBase) {
    tracer.emit(3, { sets: { S: [...sources] } }, "call BaseCase");
    const result = baseCase(ctx, bound, sources);
    frame.locals["B′"] = result.boundPrime;
    frame.locals.U = [...result.complete];
    tracer.close(
      frame,
      {
        kind: "bounded",
        boundPrime: result.boundPrime,
        complete: [...result.complete],
        partial: false,
      },
      result.complete.size > 0 ? "success" : "done",
    );
    return result;
  }

  tracer.emit(4, { sets: { S: [...sources] } }, "call FindPivots");
  const { pivots, witnesses } = findPivots(ctx, bound, sources);
  frame.locals.P = pivots;
  frame.locals.W = witnesses;
  tracer.emit(
    4,
    { sets: { S: [...sources], P: [...pivots], W: [...witnesses] } },
    `returned |P| = ${pivots.size}, |W| = ${witnesses.size}`,
  );

  const capacity = Math.max(1, Math.pow(2, (level - 1) * t));
  const queue = structures.createQueue(capacity, bound);
  tracer.attachQueue(frame, queue);
  frame.locals.M = capacity;
  tracer.emit(
    5,
    { sets: { P: [...pivots], W: [...witnesses] } },
    `D.Initialize(M=${capacity}, B=${formatNumber(bound)})`,
  );

  for (const x of pivots) queue.insert(x, d[x]);
  tracer.emit(
    6,
    { sets: { P: [...pivots], W: [...witnesses] } },
    `inserted ${pivots.size} pivots into D`,
  );

  // Line 7 — with the P = ∅ convention that B′₀ falls back to B.
  const initialBoundPrime = pivots.size > 0 ? Math.min(...[...pivots].map((v) => d[v])) : bound;
  const complete = new Set<VertexId>();
  frame.locals.i = 0;
  frame.locals["B′₀"] = initialBoundPrime;
  frame.locals["B′_i"] = initialBoundPrime;
  frame.locals.U = complete;
  tracer.emit(
    7,
    { sets: { P: [...pivots], W: [...witnesses] } },
    `B′₀ = ${formatNumber(initialBoundPrime)}`,
  );

  const workCap = k * Math.pow(2, level * t);
  let boundPrimeI = initialBoundPrime;
  let iteration = 0;
  let exhausted = false;

  for (;;) {
    const keepGoing = complete.size < workCap && !queue.isEmpty();
    tracer.emit(
      8,
      { sets: { U: [...complete], W: [...witnesses] } },
      `|U|=${complete.size} < k·2^(lt)=${workCap === Infinity ? "∞" : workCap} and |D|=${queue.size} → ${keepGoing ? "iterate" : "exit"}`,
    );
    if (!keepGoing) {
      exhausted = queue.isEmpty();
      break;
    }

    iteration++;
    frame.locals.i = iteration;
    tracer.emit(9, { sets: { U: [...complete] } }, `iteration ${iteration}`);

    const pulled = queue.pull();
    const subFrontier = new Set<VertexId>(pulled.items.map((item) => item.key));
    const subBound = pulled.separator;
    frame.locals["S_i"] = subFrontier;
    frame.locals["B_i"] = subBound;
    tracer.emit(
      10,
      { sets: { U: [...complete], Si: [...subFrontier] }, pulled: [...subFrontier] },
      `Pull → |S_i| = ${subFrontier.size}, separator B_i = ${formatNumber(subBound)}`,
    );

    const sub = bmssp(ctx, level - 1, subBound, subFrontier);
    boundPrimeI = sub.boundPrime;
    const subComplete = sub.complete;
    frame.locals["B′_i"] = boundPrimeI;
    frame.locals["U_i"] = subComplete;
    tracer.emit(
      11,
      { sets: { U: [...complete], Ui: [...subComplete], Si: [...subFrontier] } },
      `returned B′_i = ${formatNumber(boundPrimeI)}, |U_i| = ${subComplete.size}`,
    );

    for (const v of subComplete) complete.add(v);
    tracer.emit(
      12,
      { sets: { U: [...complete], Ui: [...subComplete] } },
      `|U| = ${complete.size}`,
    );

    const carryBack: KeyedValue<VertexId>[] = [];
    frame.locals.K = [];
    tracer.emit(13, { sets: { U: [...complete], Ui: [...subComplete] } });

    for (const u of subComplete) {
      for (const edgeIndex of outgoingEdges(ctx, u)) {
        const edge = edgeAt(ctx, edgeIndex);
        if (!edge) continue;
        const v = edge.v;
        const candidate = d[u] + edge.w;
        frame.locals.u = u;
        frame.locals.v = v;
        frame.locals.w_uv = edge.w;
        frame.locals.e = edgeIndex;

        tracer.emit(14, {
          edge: edgeIndex,
          sets: { U: [...complete], Ui: [...subComplete] },
        });

        // `≤` rather than `<` on purpose (Remark 3.4): it lets a parent reuse
        // relaxations already performed by a deeper, partially-run call.
        const improves = candidate <= d[v];
        tracer.emit(
          15,
          { edge: edgeIndex, probe: true, sets: { U: [...complete], Ui: [...subComplete] } },
          `${formatNumber(candidate)} ${improves ? "≤" : ">"} d̂[${vertexLabel(v)}] = ${formatNumber(d[v])}`,
        );
        if (!improves) continue;

        labels.relax(u, v, candidate, edgeIndex);
        tracer.emit(
          16,
          { edge: edgeIndex, relaxed: v, sets: { U: [...complete], Ui: [...subComplete] } },
          `d̂[${vertexLabel(v)}] = ${formatNumber(candidate)}`,
        );

        const forQueue = candidate >= subBound && candidate < bound;
        tracer.emit(
          17,
          { edge: edgeIndex, relaxed: v, sets: { U: [...complete], Ui: [...subComplete] } },
          `${formatNumber(candidate)} ∈ [${formatNumber(subBound)}, ${formatNumber(bound)}) ? ${forQueue ? "yes → Insert" : "no"}`,
        );
        if (forQueue) {
          queue.insert(v, candidate);
          tracer.emit(
            18,
            { edge: edgeIndex, relaxed: v, sets: { U: [...complete], Ui: [...subComplete] } },
            `D.Insert(${vertexLabel(v)}, ${formatNumber(candidate)})`,
          );
          continue;
        }

        const forCarryBack = candidate >= boundPrimeI && candidate < subBound;
        tracer.emit(
          19,
          { edge: edgeIndex, relaxed: v, sets: { U: [...complete], Ui: [...subComplete] } },
          `${formatNumber(candidate)} ∈ [${formatNumber(boundPrimeI)}, ${formatNumber(subBound)}) ? ${forCarryBack ? "yes → K" : "no"}`,
        );
        if (forCarryBack) {
          carryBack.push({ key: v, value: candidate });
          frame.locals.K = carryBack.map((p) => `${vertexLabel(p.key)}:${formatNumber(p.value)}`);
          tracer.emit(20, {
            edge: edgeIndex,
            relaxed: v,
            sets: { U: [...complete], Ui: [...subComplete] },
          });
        }
      }
    }

    const unfinished = [...subFrontier]
      .filter((v) => d[v] >= boundPrimeI && d[v] < subBound)
      .map((v) => ({ key: v, value: d[v] }));
    const prepended = queue.batchPrepend([...carryBack, ...unfinished]);
    tracer.emit(
      21,
      { sets: { U: [...complete], Si: [...subFrontier] } },
      `BatchPrepend ${carryBack.length} from K + ${unfinished.length} pulled-back → ${prepended} keys, |D| = ${queue.size}`,
    );
  }

  const boundPrime = exhausted ? bound : Math.min(boundPrimeI, bound);
  const harvested = [...witnesses].filter((v) => d[v] < boundPrime);
  for (const v of harvested) complete.add(v);
  labels.settleAll(complete);
  frame.locals["B′"] = boundPrime;
  frame.locals.U = complete;

  tracer.emit(
    22,
    { sets: { U: [...complete], W: [...witnesses] } },
    `${exhausted ? "successful" : "partial"} execution · B′ = ${formatNumber(boundPrime)} · |U| = ${complete.size} (+${harvested.length} from W)`,
  );
  tracer.close(
    frame,
    { kind: "bounded", boundPrime, complete: [...complete], partial: !exhausted },
    exhausted ? "success" : "partial",
  );
  return { boundPrime, complete };
}
