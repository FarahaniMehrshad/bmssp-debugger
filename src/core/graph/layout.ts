import { mulberry32 } from "../util/random";
import {
  chipBox,
  EDGE_VERTEX_CLEARANCE,
  edgeVertexHits,
  findLayoutConflicts,
  placeEdgeLabels,
  requiredArea,
  vertexBox,
  type Box,
  type EdgeVertexHit,
  type LayoutConflict,
} from "./geometry";
import type { GraphTopology, Point, Positions } from "./types";

export interface Viewport {
  readonly width: number;
  readonly height: number;
  readonly padding: number;
}

export const DEFAULT_VIEWPORT: Viewport = { width: 1000, height: 700, padding: 60 };

export interface LayoutOptions {
  readonly seed: number;
  readonly viewport?: Viewport;
}

/**
 * Open seam for drawing: swap in a hierarchical or radial layout without the
 * canvas or the engine noticing.
 */
export interface LayoutStrategy {
  compute(topology: GraphTopology, options: LayoutOptions): Positions;
}

interface ForceParams {
  readonly repulsion: number;
  readonly springiness: number;
  readonly idealLength: number;
  readonly iterations: number;
}

const DEFAULT_FORCES: ForceParams = {
  repulsion: 26000,
  springiness: 0.012,
  idealLength: 130,
  iterations: 460,
};

/** Fruchterman-Reingold-ish spring embedder with a mild centring pull. */
export class ForceDirectedLayout implements LayoutStrategy {
  constructor(private readonly forces: ForceParams = DEFAULT_FORCES) {}

  /** The spring embedding, fitted to the viewport, then made readable and centred. */
  compute(topology: GraphTopology, options: LayoutOptions): Positions {
    const viewport = options.viewport ?? DEFAULT_VIEWPORT;
    const readable = makeReadable(topology, this.embed(topology, options), { seed: options.seed });
    return centreInViewport(topology, readable, viewport);
  }

  /** The spring embedding alone, fitted to the viewport; it may still have conflicts. */
  embed(topology: GraphTopology, options: LayoutOptions): Positions {
    const viewport = options.viewport ?? DEFAULT_VIEWPORT;
    const n = topology.order;
    if (n === 0) return [];

    const rng = mulberry32((options.seed >>> 0) + 991);
    const xs = new Array<number>(n);
    const ys = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2;
      xs[i] = Math.cos(angle) * 300 + (rng() - 0.5) * 90;
      ys[i] = Math.sin(angle) * 220 + (rng() - 0.5) * 90;
    }

    const { repulsion, springiness, idealLength, iterations } = this.forces;
    for (let step = 0; step < iterations; step++) {
      const cooling = 1 - step / iterations;
      const fx = new Array<number>(n).fill(0);
      const fy = new Array<number>(n).fill(0);

      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          let dx = xs[i] - xs[j];
          let dy = ys[i] - ys[j];
          let d2 = dx * dx + dy * dy;
          if (d2 < 1) {
            dx = rng() - 0.5;
            dy = rng() - 0.5;
            d2 = 1;
          }
          const d = Math.sqrt(d2);
          const f = repulsion / d2;
          fx[i] += (dx / d) * f;
          fy[i] += (dy / d) * f;
          fx[j] -= (dx / d) * f;
          fy[j] -= (dy / d) * f;
        }
      }

      for (const edge of topology.edges) {
        const dx = xs[edge.v] - xs[edge.u];
        const dy = ys[edge.v] - ys[edge.u];
        const d = Math.hypot(dx, dy) || 1;
        const f = springiness * (d - idealLength) * 60;
        fx[edge.u] += (dx / d) * f;
        fy[edge.u] += (dy / d) * f;
        fx[edge.v] -= (dx / d) * f;
        fy[edge.v] -= (dy / d) * f;
      }

      for (let i = 0; i < n; i++) {
        fx[i] -= xs[i] * 0.02;
        fy[i] -= ys[i] * 0.02;
        const magnitude = Math.hypot(fx[i], fy[i]) || 1;
        const travel = Math.min(24, magnitude) * cooling;
        xs[i] += (fx[i] / magnitude) * travel;
        ys[i] += (fy[i] / magnitude) * travel;
      }
    }

    const points: Point[] = [];
    for (let i = 0; i < n; i++) points.push({ x: xs[i], y: ys[i] });
    return fitToViewport(points, viewport);
  }
}

/** Uniformly scales and centres a point cloud into the viewport. */
export function fitToViewport(points: Positions, viewport: Viewport = DEFAULT_VIEWPORT): Positions {
  if (points.length === 0) return [];
  const { width, height, padding } = viewport;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const scale = Math.min(
    (width - padding * 2) / Math.max(1, x1 - x0),
    (height - padding * 2) / Math.max(1, y1 - y0),
  );
  const offsetX = (width - (x1 - x0) * scale) / 2;
  const offsetY = (height - (y1 - y0) * scale) / 2;
  return points.map((p) => ({
    x: (p.x - x0) * scale + offsetX,
    y: (p.y - y0) * scale + offsetY,
  }));
}

export interface ReadableOptions {
  readonly seed?: number;
  /** Safety valve; the tests show real graphs settle in far fewer. */
  readonly maxIterations?: number;
}

/** Iterations without fewer conflicts before the whole drawing is spread out a little. */
const STALL_ITERATIONS = 12;
const SPREAD_FACTOR = 1.12;
const MAX_STEP = 14;

/**
 * Moves vertices until the drawing breaks none of the rules in
 * `findLayoutConflicts`: every weight chip and vertex fully visible, and no
 * edge running under a vertex it does not touch.
 *
 * A drawing smaller than the graph needs (`requiredArea`) is first scaled up.
 * Then each iteration pushes apart exactly the things that collide (the
 * vertices themselves, or the endpoints of the edges whose chips collide).
 * When that stops reducing the conflicts, the drawing is scaled up about its
 * centre: vertex and chip sizes are fixed, so spreading always makes room, and
 * a small jitter breaks exact collinearity, which spreading alone cannot fix.
 * A drawing with no conflicts is returned unchanged.
 */
export function makeReadable(
  topology: GraphTopology,
  positions: Positions,
  options: ReadableOptions = {},
): Positions {
  const n = positions.length;
  if (n === 0) return positions;
  if (findLayoutConflicts(topology, positions).length === 0) return positions;

  const rng = mulberry32(((options.seed ?? 1) >>> 0) + 4243);
  const xs = positions.map((p) => p.x);
  const ys = positions.map((p) => p.y);
  const current = (): Point[] => xs.map((x, i) => ({ x, y: ys[i] ?? 0 }));
  const maxIterations = options.maxIterations ?? 3000;

  const spread = (factor: number, jitter: number) => {
    const cx = xs.reduce((a, b) => a + b, 0) / n;
    const cy = ys.reduce((a, b) => a + b, 0) / n;
    for (let i = 0; i < n; i++) {
      xs[i] = cx + ((xs[i] ?? 0) - cx) * factor + (rng() - 0.5) * jitter;
      ys[i] = cy + ((ys[i] ?? 0) - cy) * factor + (rng() - 0.5) * jitter;
    }
  };

  // A graph too dense for its current extent cannot be repaired by nudging
  // alone, so give it the room it needs before starting.
  const extent = spanArea(positions);
  const needed = requiredArea(topology);
  if (extent > 0 && needed > extent) spread(Math.sqrt(needed / extent), 0);

  let best = Infinity;
  let sinceImproved = 0;
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    const points = current();
    const labels = placeEdgeLabels(topology, points);
    const hitList = edgeVertexHits(topology, points);
    const conflicts = findLayoutConflicts(topology, points, labels, hitList);
    if (conflicts.length === 0) return points;

    // Nudging that has stopped helping gets a little more room instead.
    if (conflicts.length < best) {
      best = conflicts.length;
      sinceImproved = 0;
    } else if (++sinceImproved >= STALL_ITERATIONS) {
      spread(SPREAD_FACTOR, 6);
      best = Infinity;
      sinceImproved = 0;
      continue;
    }

    const fx = new Array<number>(n).fill(0);
    const fy = new Array<number>(n).fill(0);
    const push = (id: number, x: number, y: number) => {
      fx[id] = (fx[id] ?? 0) + x;
      fy[id] = (fy[id] ?? 0) + y;
    };
    const hits = new Map<string, EdgeVertexHit>();
    for (const hit of hitList) hits.set(`${hit.edge}:${hit.vertex}`, hit);
    for (const conflict of conflicts) applyConflict(conflict, topology, points, labels, hits, push, rng);
    for (let i = 0; i < n; i++) {
      const dx = fx[i] ?? 0;
      const dy = fy[i] ?? 0;
      const length = Math.hypot(dx, dy);
      if (length === 0) continue;
      const step = Math.min(MAX_STEP, length);
      xs[i] = (xs[i] ?? 0) + (dx / length) * step;
      ys[i] = (ys[i] ?? 0) + (dy / length) * step;
    }
  }
  return current();
}

/** Area of the bounding box of the vertex centres. */
function spanArea(positions: Positions): number {
  const xs = positions.map((p) => p.x);
  const ys = positions.map((p) => p.y);
  return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
}

/** How far `a` must move along x or y (whichever is shorter) to clear `b`, and in which direction. */
function separation(a: Box, b: Box, rng: () => number): { x: number; y: number } {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  const ax = (a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2;
  const ay = (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2;
  const sign = (d: number) => (d === 0 ? (rng() < 0.5 ? -1 : 1) : Math.sign(d));
  return ox < oy ? { x: sign(ax) * (ox + 1), y: 0 } : { x: 0, y: sign(ay) * (oy + 1) };
}

function applyConflict(
  conflict: LayoutConflict,
  topology: GraphTopology,
  points: readonly Point[],
  labels: ReturnType<typeof placeEdgeLabels>,
  hits: ReadonlyMap<string, EdgeVertexHit>,
  push: (id: number, x: number, y: number) => void,
  rng: () => number,
): void {
  const { edges } = topology;
  switch (conflict.kind) {
    case "vertex-vertex": {
      const a = points[conflict.a];
      const b = points[conflict.b];
      if (!a || !b) return;
      const s = separation(vertexBox(a), vertexBox(b), rng);
      push(conflict.a, s.x / 2, s.y / 2);
      push(conflict.b, -s.x / 2, -s.y / 2);
      return;
    }
    case "chip-vertex": {
      const edge = edges[conflict.edge];
      const label = labels[conflict.edge];
      const vertex = points[conflict.vertex];
      if (!edge || !label || !vertex) return;
      if (conflict.vertex === edge.u || conflict.vertex === edge.v) {
        // The edge is too short to fit its chip between its own endpoints.
        const from = points[edge.u];
        const to = points[edge.v];
        if (!from || !to) return;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const length = Math.hypot(dx, dy) || 1;
        push(edge.u, (-dx / length) * 6, (-dy / length) * 6);
        push(edge.v, (dx / length) * 6, (dy / length) * 6);
        return;
      }
      const s = separation(vertexBox(vertex), label.box, rng);
      push(conflict.vertex, s.x * 0.7, s.y * 0.7);
      push(edge.u, -s.x * 0.15, -s.y * 0.15);
      push(edge.v, -s.x * 0.15, -s.y * 0.15);
      return;
    }
    case "chip-chip": {
      const ea = edges[conflict.a];
      const eb = edges[conflict.b];
      const la = labels[conflict.a];
      const lb = labels[conflict.b];
      if (!ea || !eb || !la || !lb) return;
      const s = separation(chipBox(la.center, la.weight), chipBox(lb.center, lb.weight), rng);
      // Moving both endpoints of an edge moves its chip with them.
      for (const id of [ea.u, ea.v]) push(id, s.x / 4, s.y / 4);
      for (const id of [eb.u, eb.v]) push(id, -s.x / 4, -s.y / 4);
      return;
    }
    case "edge-vertex": {
      const edge = edges[conflict.edge];
      const hit = hits.get(`${conflict.edge}:${conflict.vertex}`);
      const vertex = points[conflict.vertex];
      // Orient the chord the same way for u→v and v→u: a vertex caught between
      // the two arcs of a reciprocal pair must leave on one consistent side,
      // or each arc pushes it back into the other.
      const lo = edge ? points[Math.min(edge.u, edge.v)] : undefined;
      const hi = edge ? points[Math.max(edge.u, edge.v)] : undefined;
      if (!edge || !hit || !vertex || !lo || !hi) return;
      const cx = hi.x - lo.x;
      const cy = hi.y - lo.y;
      const chord = Math.hypot(cx, cy) || 1;
      let nx = -cy / chord;
      let ny = cx / chord;
      const side = (vertex.x - lo.x) * nx + (vertex.y - lo.y) * ny;
      if (side < 0 || (side === 0 && rng() < 0.5)) {
        nx = -nx;
        ny = -ny;
      }
      const need = EDGE_VERTEX_CLEARANCE - hit.distance + 2;
      push(conflict.vertex, nx * need * 0.7, ny * need * 0.7);
      push(edge.u, -nx * need * 0.15, -ny * need * 0.15);
      push(edge.v, -nx * need * 0.15, -ny * need * 0.15);
      return;
    }
  }
}

/**
 * Moves a drawing (without scaling it) so that it sits in the middle of the
 * viewport. A drawing too big for the viewport stays centred on it; the canvas
 * widens its view box to show it whole.
 */
export function centreInViewport(
  topology: GraphTopology,
  positions: Positions,
  viewport: Viewport = DEFAULT_VIEWPORT,
): Positions {
  if (positions.length === 0) return positions;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of positions) {
    const box = vertexBox(p);
    x0 = Math.min(x0, box.x0);
    y0 = Math.min(y0, box.y0);
    x1 = Math.max(x1, box.x1);
    y1 = Math.max(y1, box.y1);
  }
  for (const label of placeEdgeLabels(topology, positions)) {
    x0 = Math.min(x0, label.box.x0);
    y0 = Math.min(y0, label.box.y0);
    x1 = Math.max(x1, label.box.x1);
    y1 = Math.max(y1, label.box.y1);
  }
  const dx = viewport.width / 2 - (x0 + x1) / 2;
  const dy = viewport.height / 2 - (y0 + y1) / 2;
  return positions.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

export const defaultLayout = new ForceDirectedLayout();
