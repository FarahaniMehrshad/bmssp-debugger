import {
  CHARACTER_WIDTH,
  CHIP_HEIGHT,
  HALO_RADIUS,
  SOURCE_HALO_RADIUS,
  chipWidth,
  drawingBounds,
  edgeCurve,
  placeEdgeLabels,
  reciprocalKeys,
} from "../core/graph/geometry";
import { vertexLabel } from "../core/graph/labels";
import type { GraphDocument, VertexId } from "../core/graph/types";
import { formatNumber } from "../core/util/format";
import { palette } from "../styles/palette";
import type { Highlights } from "./highlights";
import type { PathStyle } from "./pathColors";

export { VERTEX_RADIUS } from "../core/graph/geometry";

export interface EdgeView {
  readonly index: number;
  readonly path: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  /** SVG `stroke-dasharray`, or "" for a solid line. */
  readonly dash: string;
  /** Applies to the arrowhead too, unlike `stroke-opacity`. */
  readonly opacity: number;
  readonly marker: string;
  readonly animated: boolean;
  readonly weight: string;
  readonly labelX: number;
  readonly labelY: number;
  readonly chipX: number;
  readonly chipY: number;
  readonly chipWidth: number;
  readonly chipFill: string;
  readonly chipStroke: string;
  readonly labelFill: string;
}

export interface VertexView {
  readonly id: VertexId;
  readonly x: number;
  readonly y: number;
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly labelFill: string;
  readonly label: string;
  readonly haloRadius: number;
  readonly ringColor: string;
  readonly pulsing: boolean;
  readonly distance: string;
  readonly distanceX: number;
  readonly distanceWidth: number;
  readonly distanceFill: string;
  readonly distanceStroke: string;
  readonly distanceLabelFill: string;
}

/**
 * Curves each edge away from the straight line so that a 2-cycle draws as two
 * distinct arcs rather than one overlapping segment. The curve and the chip
 * position come from `core/graph/geometry`, the same code the layout checks
 * its drawings against.
 *
 * `pathStyles`, when given, colors the shortest-path tree by branch (see
 * `view/pathColors`) and dims every other idle edge. Precedence, later wins:
 * idle < ghost path < current tree < solid path < witness forest < active,
 * so a tentative tree edge whose head is not complete yet stays visible.
 */
export function buildEdgeViews(
  document: GraphDocument,
  highlights: Highlights,
  predecessors: readonly number[] | null,
  pathStyles: ReadonlyMap<number, PathStyle> | null = null,
): EdgeView[] {
  const { edges } = document.topology;
  const reciprocal = reciprocalKeys(document.topology);
  const labels = placeEdgeLabels(document.topology, document.positions);
  const views: EdgeView[] = [];

  edges.forEach((edge, index) => {
    const from = document.positions[edge.u];
    const to = document.positions[edge.v];
    const label = labels[index];
    if (!from || !to || !label) return;
    const { start, control, end } = edgeCurve(from, to, reciprocal.has(`${edge.v}:${edge.u}`));

    const isActive = index === highlights.activeEdge;
    const isForest = highlights.forest.has(index);
    const isTree = predecessors !== null && predecessors[edge.v] === edge.u;
    const path = pathStyles?.get(index);

    let stroke: string = palette.edgeIdle;
    let strokeWidth = 1.3;
    let marker = "url(#arrow-idle)";
    let dash = "";
    let opacity = pathStyles ? 0.55 : 1;
    if (isTree) {
      stroke = palette.edgeTree;
      strokeWidth = 1.9;
      marker = "url(#arrow-tree)";
      opacity = 1;
    }
    if (path && (path.solid || !isTree)) {
      stroke = path.color;
      marker = `url(#${pathMarkerId(path.color)})`;
      strokeWidth = path.solid ? 2.6 : 1.6;
      dash = path.solid ? "" : "5 4";
      opacity = path.solid ? 1 : 0.45;
    }
    if (isForest) {
      stroke = palette.witness;
      strokeWidth = 2.2;
      marker = "url(#arrow-forest)";
      dash = "";
      opacity = 1;
    }
    if (isActive) {
      stroke = highlights.probing ? palette.probe : palette.active;
      strokeWidth = 3.2;
      marker = "url(#arrow-active)";
      dash = "";
      opacity = 1;
    }

    const weight = label.weight;
    const width = chipWidth(weight);
    const { x: labelX, y: labelY } = label.center;

    views.push({
      index,
      path: `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${control.x.toFixed(1)} ${control.y.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`,
      stroke,
      strokeWidth,
      dash,
      opacity,
      marker,
      animated: isActive,
      weight,
      labelX,
      labelY: labelY + 4,
      chipX: labelX - width / 2,
      chipY: labelY - CHIP_HEIGHT / 2,
      chipWidth: width,
      chipFill: isActive ? "rgba(58,40,8,.95)" : "rgba(9,14,25,.88)",
      chipStroke: isActive ? "rgba(255,194,77,.55)" : "rgba(120,145,190,.20)",
      labelFill: isActive ? palette.edgeLabelActive : palette.edgeLabel,
    });
  });

  return views;
}

/** The arrowhead `ArrowMarkers` defines for one of `palette.pathColors`. */
export function pathMarkerId(color: string): string {
  const slot = (palette.pathColors as readonly string[]).indexOf(color);
  return slot < 0 ? "arrow-tree" : `arrow-path-${slot}`;
}

/**
 * Later rules win, so the ordering below is the display precedence:
 * queued < witness < frontier < complete < pivot < relaxed < focused.
 */
export function buildVertexViews(
  document: GraphDocument,
  highlights: Highlights,
  distances: readonly number[] | null,
  selectedForEdge: VertexId | null,
): VertexView[] {
  return document.positions.map((point, id) => {
    let fill: string = palette.vertexFill;
    let stroke: string = palette.vertexStroke;
    let strokeWidth = 1.5;
    let labelFill: string = palette.vertexLabel;

    if (highlights.queued.has(id)) stroke = palette.queuedStroke;
    if (highlights.witnesses.has(id)) {
      fill = palette.witnessFill;
      stroke = palette.witness;
      labelFill = palette.witnessLabel;
    }
    if (highlights.frontier.has(id)) {
      fill = palette.frontierFill;
      stroke = palette.frontier;
      strokeWidth = 2;
      labelFill = palette.frontierLabel;
    }
    if (highlights.complete.has(id)) {
      fill = palette.completeFill;
      stroke = palette.complete;
      strokeWidth = 2;
      labelFill = palette.completeLabel;
    }
    if (highlights.pivots.has(id)) {
      fill = palette.pivotFill;
      stroke = palette.pivot;
      strokeWidth = 2.4;
      labelFill = palette.pivotLabel;
    }
    if (id === highlights.relaxedVertex) {
      fill = palette.relaxedFill;
      stroke = palette.active;
      strokeWidth = 2.8;
      labelFill = palette.relaxedLabel;
    }
    if (id === highlights.activeVertex) {
      stroke = palette.focusRing;
      strokeWidth = 2.8;
      labelFill = palette.focusRing;
    }

    const isSource = id === document.topology.source;
    const pulsing = id === highlights.relaxedVertex || id === highlights.activeVertex;
    const distance = distances ? formatNumber(distances[id]) : "";
    const distanceWidth = Math.max(1, distance.length) * CHARACTER_WIDTH + 11;
    const unknown = distance === "∞";

    return {
      id,
      x: point.x,
      y: point.y,
      fill,
      stroke,
      strokeWidth,
      labelFill,
      label: vertexLabel(id),
      haloRadius: isSource ? SOURCE_HALO_RADIUS : HALO_RADIUS,
      ringColor: pulsing
        ? palette.active
        : selectedForEdge === id
          ? palette.complete
          : isSource
            ? palette.sourceRing
            : "transparent",
      pulsing,
      distance,
      distanceX: -distanceWidth / 2,
      distanceWidth,
      distanceFill: distance === "" ? "transparent" : unknown ? "rgba(12,18,30,.9)" : "rgba(10,42,42,.92)",
      distanceStroke:
        distance === "" ? "transparent" : unknown ? "rgba(120,145,190,.22)" : "rgba(63,208,201,.45)",
      distanceLabelFill: unknown ? palette.distanceUnknown : palette.distanceKnown,
    };
  });
}

/** The canvas frame every layout aims for, in graph units. */
export const BASE_VIEWBOX = { x: 0, y: 0, width: 1000, height: 700 } as const;
const VIEWBOX_MARGIN = 16;

/**
 * The SVG view box: the base frame, widened to take in everything drawn when
 * a graph needs more room than the frame (the layout never shrinks vertices
 * or chips to fit, since that is what makes weights unreadable).
 */
export function canvasViewBox(document: GraphDocument): string {
  const bounds = drawingBounds(document.topology, document.positions);
  const { x, y, width, height } = BASE_VIEWBOX;
  if (!bounds) return `${x} ${y} ${width} ${height}`;
  const x0 = Math.floor(Math.min(x, bounds.x0 - VIEWBOX_MARGIN));
  const y0 = Math.floor(Math.min(y, bounds.y0 - VIEWBOX_MARGIN));
  const x1 = Math.ceil(Math.max(x + width, bounds.x1 + VIEWBOX_MARGIN));
  const y1 = Math.ceil(Math.max(y + height, bounds.y1 + VIEWBOX_MARGIN));
  return `${x0} ${y0} ${x1 - x0} ${y1 - y0}`;
}
