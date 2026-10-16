import { vertexLabel } from "../core/graph/labels";
import type { Edge } from "../core/graph/types";
import type { FrozenLocalValue, TraceStep } from "../core/trace/types";
import { formatNumber } from "../core/util/format";

/** Locals rendered as sets rather than as ordered lists. */
const SET_VALUED = new Set([
  "S", "W", "P", "U", "K", "U₀", "U_i", "S_i", "W_i", "W₀", "W_{i−1}",
]);

/** Locals that name a vertex, so the value should read as a label. */
const VERTEX_VALUED = new Set(["u", "v", "x", "s"]);

/** Preferred display order in the variables panel; anything else follows. */
const DISPLAY_ORDER: readonly string[] = [
  "l", "B", "S", "k", "t", "M", "P", "W", "i", "B′₀", "B_i", "S_i", "B′_i", "U_i",
  "U", "K", "W_i", "W₀", "W_{i−1}", "F", "treeSizes", "u", "v", "w_uv", "x", "U₀", "B′",
];

export interface VariableRow {
  readonly name: string;
  readonly value: string;
}

export function formatLocal(value: FrozenLocalValue, name: string): string {
  if (Array.isArray(value)) {
    if (SET_VALUED.has(name)) {
      const body = value.map((x) => (typeof x === "number" ? vertexLabel(x) : String(x))).join(", ");
      return `{${body}}  (${value.length})`;
    }
    return `[${value.map(String).join(", ")}]`;
  }
  if (typeof value === "number") {
    return VERTEX_VALUED.has(name) ? `${vertexLabel(value)}  (index ${value})` : formatNumber(value);
  }
  return String(value);
}

export function buildVariableRows(step: TraceStep | null): VariableRow[] {
  if (!step) return [];
  const rows: VariableRow[] = [];
  const seen = new Set<string>();
  for (const name of DISPLAY_ORDER) {
    if (!(name in step.locals)) continue;
    seen.add(name);
    rows.push({ name, value: formatLocal(step.locals[name] as FrozenLocalValue, name) });
  }
  for (const [name, value] of Object.entries(step.locals)) {
    if (seen.has(name)) continue;
    rows.push({ name, value: formatLocal(value, name) });
  }
  return rows;
}

/**
 * Resolves a pseudocode symbol to its current value, for the inline chips and
 * hover titles in the code panel. Returns null when the symbol has no value at
 * this point in the run — the caller renders it plain rather than misleading.
 */
export function resolveSymbol(
  symbol: string,
  step: TraceStep,
  edges: readonly Edge[],
): string | null {
  const locals = step.locals;
  const distances = step.distances;

  const distanceOf = (name: string): string | null => {
    const index = locals[name];
    return typeof index === "number" ? formatNumber(distances[index]) : null;
  };

  switch (symbol) {
    case "d̂[u]":
      return distanceOf("u");
    case "d̂[v]":
      return distanceOf("v");
    case "d̂[x]":
      return distanceOf("x");
    case "d̂":
      return null;
    case "w_uv":
      return typeof locals.w_uv === "number" ? String(locals.w_uv) : null;
    case "D":
      return step.queue ? String(step.queue.size) : null;
    case "H":
      return step.heap ? String(step.heap.length) : null;
    case "e": {
      const index = locals.e;
      const edge = typeof index === "number" ? edges[index] : undefined;
      return edge ? `${vertexLabel(edge.u)}→${vertexLabel(edge.v)} (${edge.w})` : null;
    }
    default:
      break;
  }

  if (!(symbol in locals)) return null;
  const value = locals[symbol] as FrozenLocalValue;
  if (Array.isArray(value)) {
    if (value.length > 8) return `${value.length} elems`;
    return `{${value.map((x) => (typeof x === "number" ? vertexLabel(x) : String(x))).join(",")}}`;
  }
  if (typeof value === "number") {
    return VERTEX_VALUED.has(symbol) ? vertexLabel(value) : formatNumber(value);
  }
  return String(value);
}
