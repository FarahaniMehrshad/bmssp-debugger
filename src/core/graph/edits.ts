import { clamp } from "../util/format";
import type { Edge, GraphDocument, Point, VertexId } from "./types";

/**
 * Every editor gesture is a pure function `GraphDocument -> GraphDocument`.
 * Keeping them here (rather than inside the reducer) means they are unit
 * testable and reusable by anything else that needs to build an instance.
 */

export function addVertex(doc: GraphDocument, at: Point): GraphDocument {
  return {
    topology: { ...doc.topology, order: doc.topology.order + 1 },
    positions: [...doc.positions, at],
  };
}

export function removeVertex(doc: GraphDocument, id: VertexId): GraphDocument {
  const { topology, positions } = doc;
  if (topology.order <= 1) return doc;
  const reindex = (v: VertexId) => (v > id ? v - 1 : v);
  const edges = topology.edges
    .filter((e) => e.u !== id && e.v !== id)
    .map((e) => ({ ...e, u: reindex(e.u), v: reindex(e.v) }));
  const order = topology.order - 1;
  const source = topology.source === id ? 0 : Math.min(reindex(topology.source), order - 1);
  return {
    topology: { order, edges, source },
    positions: positions.filter((_, i) => i !== id),
  };
}

export function moveVertex(doc: GraphDocument, id: VertexId, to: Point): GraphDocument {
  if (id < 0 || id >= doc.positions.length) return doc;
  const positions = doc.positions.slice();
  positions[id] = to;
  return { ...doc, positions };
}

export function addEdge(doc: GraphDocument, u: VertexId, v: VertexId, w: number): GraphDocument {
  if (u === v) return doc;
  if (doc.topology.edges.some((e) => e.u === u && e.v === v)) return doc;
  const edge: Edge = { u, v, w: Math.max(0, w) };
  return { ...doc, topology: { ...doc.topology, edges: [...doc.topology.edges, edge] } };
}

export function removeEdgeAt(doc: GraphDocument, index: number): GraphDocument {
  if (index < 0 || index >= doc.topology.edges.length) return doc;
  return {
    ...doc,
    topology: { ...doc.topology, edges: doc.topology.edges.filter((_, i) => i !== index) },
  };
}

export function setEdgeWeight(doc: GraphDocument, index: number, w: number): GraphDocument {
  const current = doc.topology.edges[index];
  if (!current) return doc;
  const edges = doc.topology.edges.slice();
  edges[index] = { ...current, w: clamp(w, 0, 999) };
  return { ...doc, topology: { ...doc.topology, edges } };
}

export function setSource(doc: GraphDocument, id: VertexId): GraphDocument {
  if (id < 0 || id >= doc.topology.order) return doc;
  return { ...doc, topology: { ...doc.topology, source: id } };
}
