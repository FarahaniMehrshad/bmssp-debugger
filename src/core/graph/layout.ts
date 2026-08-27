import { mulberry32 } from "../util/random";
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

  compute(topology: GraphTopology, options: LayoutOptions): Positions {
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

export const defaultLayout = new ForceDirectedLayout();
