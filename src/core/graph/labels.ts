import type { VertexId } from "./types";

export const VERTEX_LABELS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789".split("");

/** Human-facing name for a vertex index ("A", "B", ... then "v62"). */
export function vertexLabel(id: VertexId | null | undefined): string {
  if (id === null || id === undefined || id < 0) return "—";
  return VERTEX_LABELS[id] ?? `v${id}`;
}

export function edgeLabel(u: VertexId, v: VertexId): string {
  return `${vertexLabel(u)} → ${vertexLabel(v)}`;
}
