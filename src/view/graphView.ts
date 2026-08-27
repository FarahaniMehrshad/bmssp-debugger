import { vertexLabel } from "../core/graph/labels";
import type { GraphDocument, VertexId } from "../core/graph/types";
import { formatNumber } from "../core/util/format";
import { palette } from "../styles/palette";
import type { Highlights } from "./highlights";

export const VERTEX_RADIUS = 17;

export interface EdgeView {
  readonly index: number;
  readonly path: string;
  readonly stroke: string;
  readonly strokeWidth: number;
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

const CHARACTER_WIDTH = 6.6;

/**
 * Curves each edge away from the straight line so that a 2-cycle draws as two
 * distinct arcs rather than one overlapping segment.
 */
export function buildEdgeViews(
  document: GraphDocument,
  highlights: Highlights,
  predecessors: readonly number[] | null,
): EdgeView[] {
  const { edges } = document.topology;
  const reciprocal = new Set(edges.map((e) => `${e.u}:${e.v}`));
  const views: EdgeView[] = [];

  edges.forEach((edge, index) => {
    const from = document.positions[edge.u];
    const to = document.positions[edge.v];
    if (!from || !to) return;

    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    const bend = reciprocal.has(`${edge.v}:${edge.u}`) ? 26 : 11;
    const midX = (from.x + to.x) / 2 - (dy / length) * bend;
    const midY = (from.y + to.y) / 2 + (dx / length) * bend;
    const startX = from.x + (dx / length) * 18;
    const startY = from.y + (dy / length) * 18;
    const endX = to.x - (dx / length) * 20;
    const endY = to.y - (dy / length) * 20;

    const isActive = index === highlights.activeEdge;
    const isForest = highlights.forest.has(index);
    const isTree = predecessors !== null && predecessors[edge.v] === edge.u;

    let stroke: string = palette.edgeIdle;
    let strokeWidth = 1.3;
    let marker = "url(#arrow-idle)";
    if (isTree) {
      stroke = palette.edgeTree;
      strokeWidth = 1.9;
      marker = "url(#arrow-tree)";
    }
    if (isForest) {
      stroke = palette.witness;
      strokeWidth = 2.2;
      marker = "url(#arrow-forest)";
    }
    if (isActive) {
      stroke = highlights.probing ? palette.probe : palette.active;
      strokeWidth = 3.2;
      marker = "url(#arrow-active)";
    }

    const weight = String(edge.w);
    const chipWidth = weight.length * CHARACTER_WIDTH + 8;

    views.push({
      index,
      path: `M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`,
      stroke,
      strokeWidth,
      marker,
      animated: isActive,
      weight,
      labelX: midX,
      labelY: midY + 4,
      chipX: midX - chipWidth / 2,
      chipY: midY - 7,
      chipWidth,
      chipFill: isActive ? "rgba(58,40,8,.95)" : "rgba(9,14,25,.88)",
      chipStroke: isActive ? "rgba(255,194,77,.55)" : "rgba(120,145,190,.20)",
      labelFill: isActive ? palette.edgeLabelActive : palette.edgeLabel,
    });
  });

  return views;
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
      haloRadius: isSource ? 24 : 22,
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
