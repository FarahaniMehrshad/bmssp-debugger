import { mulberry32, randomInt, shuffle, type Rng } from "../util/random";
import type { Edge, GraphTopology, VertexId } from "./types";

export interface GenerationParams {
  /** |V| */
  readonly order: number;
  /** target |E| */
  readonly size: number;
  readonly weightMin: number;
  readonly weightMax: number;
  readonly seed: number;
  /** 0 = broad and bushy, 1 = long and chain-like. */
  readonly sparsity: number;
  readonly source: VertexId;
}

export const DEFAULT_GENERATION_PARAMS: GenerationParams = {
  order: 24,
  size: 40,
  weightMin: 1,
  weightMax: 24,
  seed: 7,
  sparsity: 0.45,
  source: 0,
};

/**
 * Builds a random reachable digraph.
 *
 * Step 1 lays down a spanning arborescence out of the source so every vertex
 * has a finite distance (an unreachable vertex makes the trace uninteresting
 * rather than incorrect). Step 2 tops up to the requested edge count.
 */
export function generateTopology(params: GenerationParams): GraphTopology {
  const { order, size, weightMin, weightMax, seed, sparsity, source } = params;
  const rng: Rng = mulberry32(seed >>> 0 || 1);
  const randomWeight = () => randomInt(rng, weightMin, weightMax);

  const edges: Edge[] = [];
  const seen = new Set<number>();
  const tryAdd = (u: VertexId, v: VertexId): boolean => {
    const key = u * order + v;
    if (u === v || seen.has(key)) return false;
    seen.add(key);
    edges.push({ u, v, w: randomWeight() });
    return true;
  };

  const reached: VertexId[] = [source];
  const remaining: VertexId[] = [];
  for (let i = 0; i < order; i++) if (i !== source) remaining.push(i);
  shuffle(remaining, rng);

  for (const v of remaining) {
    // Biasing the parent toward recently reached vertices stretches the graph
    // into a chain, which is what produces deep BMSSP recursions.
    const span = Math.max(1, Math.round(reached.length * (1 - sparsity * 0.85)));
    const u = reached[reached.length - 1 - Math.floor(rng() * span)] ?? source;
    tryAdd(u, v);
    reached.push(v);
  }

  const target = Math.max(order - 1, Math.min(size, order * (order - 1)));
  let guard = 0;
  while (edges.length < target && guard++ < target * 60) {
    const u = Math.floor(rng() * order);
    let v = Math.floor(rng() * order);
    if (rng() < 0.65) {
      // Prefer nearby indices so the drawing stays readable.
      v = Math.min(order - 1, Math.max(0, u + 1 + Math.floor(rng() * 4)));
    }
    tryAdd(u, v);
  }

  return { order, edges, source };
}
