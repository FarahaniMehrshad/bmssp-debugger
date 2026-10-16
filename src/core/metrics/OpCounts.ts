/**
 * The shared operation model. Every algorithm and structure reports into one
 * mutable `OpCounts` record, so Dijkstra and BMSSP are charged for the same
 * kind of work in the same place. Counting is a field increment — cheap enough
 * to leave on in benchmarks, so there is no separate "null" counter.
 */
export const OP_KINDS = [
  "relax",
  "improve",
  "compare",
  "insert",
  "extract",
  "decreaseKey",
  "scan",
] as const;

export type OpKind = (typeof OP_KINDS)[number];

export type OpCounts = Record<OpKind, number>;

export const OP_DESCRIPTIONS: Readonly<Record<OpKind, string>> = {
  relax: "edge relaxations tested",
  improve: "relaxations that lowered d̂",
  compare: "key comparisons",
  insert: "items entering a structure",
  extract: "items leaving a structure",
  decreaseKey: "in-place key decreases",
  scan: "other linear element / edge inspections",
};

export function createOpCounts(): OpCounts {
  return { relax: 0, improve: 0, compare: 0, insert: 0, extract: 0, decreaseKey: 0, scan: 0 };
}

export function snapshotOpCounts(ops: Readonly<OpCounts>): OpCounts {
  return { ...ops };
}

export function totalOps(ops: Readonly<OpCounts>): number {
  let total = 0;
  for (const kind of OP_KINDS) total += ops[kind];
  return total;
}
