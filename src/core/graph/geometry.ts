import type { GraphTopology, Point, Positions } from "./types";

/**
 * How the canvas draws a graph, in viewBox units at 100 % zoom: the one
 * source of truth for both the renderer (`view/graphView`) and the layout,
 * so the layout can promise what the canvas will actually show.
 *
 * The readability rule the layout enforces is stated in `findLayoutConflicts`:
 * no weight chip may touch a vertex (with its halo and distance pill) or
 * another chip, no two vertices may touch, and no edge may run under a vertex
 * it does not touch. The canvas draws every edge line before any chip, so a
 * line can cross a chip but never hide its weight. All of it is geometry in
 * one coordinate space, so it holds at every zoom level.
 */

export const VERTEX_RADIUS = 17;
export const SOURCE_HALO_RADIUS = 24;
export const HALO_RADIUS = 22;

/** Monospace advance of the 10–11 px labels. */
export const CHARACTER_WIDTH = 6.6;
export const CHIP_HEIGHT = 14;

/** Distance pill drawn under each vertex while debugging. */
export const DISTANCE_PILL_TOP = 23;
export const DISTANCE_PILL_HEIGHT = 15;

/** Edges leave a vertex this far from its centre and stop this short of the next. */
const EDGE_START_TRIM = 18;
const EDGE_END_TRIM = 20;
const EDGE_BEND = 11;
const RECIPROCAL_BEND = 26;

/** Extra clearance around every footprint, so neighbours never quite touch. */
export const CLEARANCE = 3;

export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** A vertex's footprint: halo above and beside it, distance pill (up to five characters) below. */
export function vertexBox(p: Point): Box {
  const half = Math.max(SOURCE_HALO_RADIUS, (5 * CHARACTER_WIDTH + 11) / 2);
  return {
    x0: p.x - half - CLEARANCE,
    y0: p.y - SOURCE_HALO_RADIUS - CLEARANCE,
    x1: p.x + half + CLEARANCE,
    y1: p.y + DISTANCE_PILL_TOP + DISTANCE_PILL_HEIGHT + CLEARANCE,
  };
}

export const chipWidth = (weight: string): number => weight.length * CHARACTER_WIDTH + 8;

export function chipBox(center: Point, weight: string): Box {
  const w = chipWidth(weight);
  return {
    x0: center.x - w / 2 - CLEARANCE,
    y0: center.y - CHIP_HEIGHT / 2 - CLEARANCE,
    x1: center.x + w / 2 + CLEARANCE,
    y1: center.y + CHIP_HEIGHT / 2 + CLEARANCE,
  };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** The quadratic curve an edge is drawn as: trimmed endpoints and a control point bent to its left. */
export interface EdgeCurve {
  readonly start: Point;
  readonly control: Point;
  readonly end: Point;
}

export function edgeCurve(from: Point, to: Point, reciprocal: boolean): EdgeCurve {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const bend = reciprocal ? RECIPROCAL_BEND : EDGE_BEND;
  return {
    start: { x: from.x + (dx / length) * EDGE_START_TRIM, y: from.y + (dy / length) * EDGE_START_TRIM },
    control: {
      x: (from.x + to.x) / 2 - (dy / length) * bend,
      y: (from.y + to.y) / 2 + (dx / length) * bend,
    },
    end: { x: to.x - (dx / length) * EDGE_END_TRIM, y: to.y - (dy / length) * EDGE_END_TRIM },
  };
}

export function pointOnCurve(curve: EdgeCurve, t: number): Point {
  const a = (1 - t) * (1 - t);
  const b = 2 * (1 - t) * t;
  const c = t * t;
  return {
    x: a * curve.start.x + b * curve.control.x + c * curve.end.x,
    y: a * curve.start.y + b * curve.control.y + c * curve.end.y,
  };
}

/** Where along its curve a chip may sit, most preferred first. */
const LABEL_POSITIONS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78] as const;

export interface EdgeLabel {
  readonly center: Point;
  readonly box: Box;
  readonly weight: string;
}

export const reciprocalKeys = (topology: GraphTopology): Set<string> =>
  new Set(topology.edges.map((e) => `${e.u}:${e.v}`));

/**
 * Places each weight chip on its edge's curve, at the first candidate point
 * clear of every vertex and of every chip already placed (edges in index
 * order). Falls back to the point with the least overlap. Deterministic, so
 * the canvas and the layout's checker always agree.
 */
export function placeEdgeLabels(topology: GraphTopology, positions: Positions): EdgeLabel[] {
  const reciprocal = reciprocalKeys(topology);
  const vertexBoxes = positions.map(vertexBox);
  const grid = new BoxGrid(96);
  vertexBoxes.forEach((box) => grid.add(box));

  const labels: EdgeLabel[] = [];
  for (const edge of topology.edges) {
    const from = positions[edge.u];
    const to = positions[edge.v];
    const weight = String(edge.w);
    if (!from || !to || edge.u === edge.v) {
      const origin = { x: 0, y: 0 };
      labels.push({ center: origin, box: chipBox(origin, weight), weight });
      continue;
    }
    const curve = edgeCurve(from, to, reciprocal.has(`${edge.v}:${edge.u}`));
    let best: EdgeLabel | null = null;
    let bestOverlap = Infinity;
    for (const t of LABEL_POSITIONS) {
      const center = pointOnCurve(curve, t);
      const box = chipBox(center, weight);
      const overlap = grid.overlapArea(box);
      if (overlap < bestOverlap) {
        best = { center, box, weight };
        bestOverlap = overlap;
        if (overlap === 0) break;
      }
    }
    if (!best) continue;
    labels.push(best);
    grid.add(best.box);
  }
  return labels;
}

export type LayoutConflict =
  | { readonly kind: "vertex-vertex"; readonly a: number; readonly b: number }
  | { readonly kind: "chip-vertex"; readonly edge: number; readonly vertex: number }
  | { readonly kind: "chip-chip"; readonly a: number; readonly b: number }
  | { readonly kind: "edge-vertex"; readonly edge: number; readonly vertex: number };

/** An edge must stay this far from the centre of any vertex it does not touch. */
export const EDGE_VERTEX_CLEARANCE = HALO_RADIUS + 2;
const CURVE_SAMPLES = 24;

/**
 * Every way a drawing breaks the readability rule. Empty means that, at any
 * zoom, every vertex and every weight chip is fully visible and no edge runs
 * under a vertex it does not touch (where it would look like it ended there).
 */
export function findLayoutConflicts(
  topology: GraphTopology,
  positions: Positions,
  labels: readonly EdgeLabel[] = placeEdgeLabels(topology, positions),
  hits: readonly EdgeVertexHit[] = edgeVertexHits(topology, positions),
): LayoutConflict[] {
  const drawn = topology.edges.map((e) => e.u !== e.v && positions[e.u] !== undefined && positions[e.v] !== undefined);
  const items: { box: Box; kind: "v" | "c"; id: number }[] = [
    ...positions.map((p, id) => ({ box: vertexBox(p), kind: "v" as const, id })),
    ...labels.flatMap((l, id) => (drawn[id] ? [{ box: l.box, kind: "c" as const, id }] : [])),
  ];
  const conflicts: LayoutConflict[] = [];
  forEachOverlap(
    items.map((i) => i.box),
    (i, j) => {
      const a = items[i];
      const b = items[j];
      if (!a || !b) return;
      if (a.kind === "v" && b.kind === "v") conflicts.push({ kind: "vertex-vertex", a: a.id, b: b.id });
      else if (a.kind === "c" && b.kind === "c") conflicts.push({ kind: "chip-chip", a: a.id, b: b.id });
      else {
        const chip = a.kind === "c" ? a : b;
        const vertex = a.kind === "v" ? a : b;
        conflicts.push({ kind: "chip-vertex", edge: chip.id, vertex: vertex.id });
      }
    },
  );
  for (const hit of hits) conflicts.push({ kind: "edge-vertex", edge: hit.edge, vertex: hit.vertex });
  return conflicts;
}

export interface EdgeVertexHit {
  readonly edge: number;
  readonly vertex: number;
  /** The curve point closest to the vertex. */
  readonly nearest: Point;
  readonly distance: number;
}

/** Edges whose curve passes within `EDGE_VERTEX_CLEARANCE` of a vertex they do not touch. */
export function edgeVertexHits(topology: GraphTopology, positions: Positions): EdgeVertexHit[] {
  const reciprocal = reciprocalKeys(topology);
  const grid = new PointGrid(64);
  positions.forEach((p, id) => grid.add(p, id));
  const hits: EdgeVertexHit[] = [];
  const samples: Point[] = [];
  topology.edges.forEach((edge, index) => {
    const from = positions[edge.u];
    const to = positions[edge.v];
    if (!from || !to || edge.u === edge.v) return;
    const curve = edgeCurve(from, to, reciprocal.has(`${edge.v}:${edge.u}`));
    samples.length = 0;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i <= CURVE_SAMPLES; i++) {
      const p = pointOnCurve(curve, i / CURVE_SAMPLES);
      samples.push(p);
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    const r = EDGE_VERTEX_CLEARANCE;
    grid.query({ x0: x0 - r, y0: y0 - r, x1: x1 + r, y1: y1 + r }, (id, c) => {
      if (id === edge.u || id === edge.v) return;
      let best = Infinity;
      let nearest: Point = c;
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i];
        const b = samples[i + 1];
        if (!a || !b) continue;
        const q = closestOnSegment(a, b, c);
        const d = Math.hypot(q.x - c.x, q.y - c.y);
        if (d < best) {
          best = d;
          nearest = q;
        }
      }
      if (best < r) hits.push({ edge: index, vertex: id, nearest, distance: best });
    });
  });
  return hits;
}

/** Vertex centres bucketed in square cells, for "which vertices lie in this box". */
class PointGrid {
  private readonly cells = new Map<number, { id: number; p: Point }[]>();
  constructor(private readonly size: number) {}

  add(p: Point, id: number): void {
    const key = cellKey(Math.floor(p.x / this.size), Math.floor(p.y / this.size));
    const list = this.cells.get(key);
    if (list) list.push({ id, p });
    else this.cells.set(key, [{ id, p }]);
  }

  query(box: Box, visit: (id: number, p: Point) => void): void {
    for (let x = Math.floor(box.x0 / this.size); x <= Math.floor(box.x1 / this.size); x++) {
      for (let y = Math.floor(box.y0 / this.size); y <= Math.floor(box.y1 / this.size); y++) {
        for (const { id, p } of this.cells.get(cellKey(x, y)) ?? []) {
          if (p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1) visit(id, p);
        }
      }
    }
  }
}

/** One number per grid cell; exact for any coordinate a drawing can reach. */
const cellKey = (x: number, y: number): number => (x + 1_000_000) * 2_000_003 + (y + 1_000_000);

function closestOnSegment(a: Point, b: Point, p: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { x: a.x + t * dx, y: a.y + t * dy };
}

/**
 * Roughly how much area a drawing of this graph needs before it can be free
 * of conflicts: every footprint and chip, times a packing allowance.
 */
export function requiredArea(topology: GraphTopology): number {
  const probe = vertexBox({ x: 0, y: 0 });
  const vertexArea = (probe.x1 - probe.x0) * (probe.y1 - probe.y0);
  let chipArea = 0;
  for (const edge of topology.edges) {
    const box = chipBox({ x: 0, y: 0 }, String(edge.w));
    chipArea += (box.x1 - box.x0) * (box.y1 - box.y0);
  }
  return (topology.order * vertexArea + chipArea) * 2.4;
}

/** The bounding box of everything drawn: vertex footprints and weight chips. */
export function drawingBounds(topology: GraphTopology, positions: Positions): Box | null {
  if (positions.length === 0) return null;
  const boxes = [...positions.map(vertexBox), ...placeEdgeLabels(topology, positions).map((l) => l.box)];
  return boxes.reduce((acc, b) => ({
    x0: Math.min(acc.x0, b.x0),
    y0: Math.min(acc.y0, b.y0),
    x1: Math.max(acc.x1, b.x1),
    y1: Math.max(acc.y1, b.y1),
  }));
}

/** Calls `visit(i, j)` once for every overlapping pair, by sweeping along x. */
export function forEachOverlap(boxes: readonly Box[], visit: (i: number, j: number) => void): void {
  const order = boxes.map((_, i) => i).sort((i, j) => (boxes[i]?.x0 ?? 0) - (boxes[j]?.x0 ?? 0));
  const active: number[] = [];
  for (const i of order) {
    const box = boxes[i];
    if (!box) continue;
    let keep = 0;
    for (const j of active) {
      const other = boxes[j];
      if (!other || other.x1 <= box.x0) continue;
      active[keep++] = j;
      if (boxesOverlap(box, other)) visit(Math.min(i, j), Math.max(i, j));
    }
    active.length = keep;
    active.push(i);
  }
}

/** A coarse uniform grid of boxes, for "how much does this box overlap what is already placed". */
class BoxGrid {
  private readonly cells = new Map<number, { box: Box; seen: number }[]>();
  private query = 0;
  constructor(private readonly size: number) {}

  add(box: Box): void {
    const entry = { box, seen: 0 };
    for (let x = Math.floor(box.x0 / this.size); x <= Math.floor(box.x1 / this.size); x++) {
      for (let y = Math.floor(box.y0 / this.size); y <= Math.floor(box.y1 / this.size); y++) {
        const key = cellKey(x, y);
        const list = this.cells.get(key);
        if (list) list.push(entry);
        else this.cells.set(key, [entry]);
      }
    }
  }

  overlapArea(box: Box): number {
    const query = ++this.query;
    let area = 0;
    for (let x = Math.floor(box.x0 / this.size); x <= Math.floor(box.x1 / this.size); x++) {
      for (let y = Math.floor(box.y0 / this.size); y <= Math.floor(box.y1 / this.size); y++) {
        for (const entry of this.cells.get(cellKey(x, y)) ?? []) {
          if (entry.seen === query) continue;
          entry.seen = query;
          const other = entry.box;
          const w = Math.min(box.x1, other.x1) - Math.max(box.x0, other.x0);
          const h = Math.min(box.y1, other.y1) - Math.max(box.y0, other.y0);
          if (w > 0 && h > 0) area += w * h;
        }
      }
    }
    return area;
  }
}
