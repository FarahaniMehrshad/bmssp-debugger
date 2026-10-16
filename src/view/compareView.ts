import { settledCount } from "../core/compare/alignment";
import { OP_DESCRIPTIONS, totalOps, type OpCounts } from "../core/metrics/OpCounts";
import type { TraceStep } from "../core/trace/types";

export interface OpsCell {
  readonly label: string;
  readonly value: string;
  readonly title: string;
}

export type DeltaTone = "ahead" | "behind" | "even";

export interface PaneStats {
  readonly progress: string;
  readonly settled: string;
  readonly cells: readonly OpsCell[];
  readonly total: string;
  /** Cumulative work against the other pane at the same scrubber position. */
  readonly delta: { readonly text: string; readonly tone: DeltaTone } | null;
}

const count = (n: number): string => n.toLocaleString("en-US");

const structureOps = (ops: OpCounts): number => ops.insert + ops.extract + ops.decreaseKey;

/**
 * The live counters under one Compare pane. Structure work (inserts, extracts,
 * decrease-keys) is folded into one cell; the full breakdown is in the title.
 */
export function buildPaneStats(
  step: TraceStep | null,
  stepCount: number,
  order: number,
  other: { readonly step: TraceStep | null; readonly name: string },
): PaneStats {
  if (!step) {
    return { progress: "—", settled: "—", cells: [], total: "0", delta: null };
  }
  const { ops } = step;
  const cells: OpsCell[] = [
    { label: "relax", value: count(ops.relax), title: `${OP_DESCRIPTIONS.relax} (${count(ops.improve)} improved d̂)` },
    { label: "compare", value: count(ops.compare), title: OP_DESCRIPTIONS.compare },
    {
      label: "struct",
      value: count(structureOps(ops)),
      title: `insert ${count(ops.insert)} · extract ${count(ops.extract)} · decrease-key ${count(ops.decreaseKey)}`,
    },
    { label: "scan", value: count(ops.scan), title: OP_DESCRIPTIONS.scan },
  ];

  const mine = totalOps(ops);
  let delta: PaneStats["delta"] = null;
  if (other.step) {
    const diff = mine - totalOps(other.step.ops);
    delta =
      diff === 0
        ? { text: `even with ${other.name}`, tone: "even" }
        : {
            text: `${diff < 0 ? "−" : "+"}${count(Math.abs(diff))} vs ${other.name}`,
            tone: diff < 0 ? "ahead" : "behind",
          };
  }

  return {
    progress: `step ${count(step.index + 1)}/${count(stepCount)}`,
    settled: `settled ${settledCount(step)}/${order}`,
    cells,
    total: count(mine),
    delta,
  };
}
