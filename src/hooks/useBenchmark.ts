import { useContext, useMemo } from "react";
import { summarize } from "../core/bench/aggregate";
import { BenchmarkActionsContext, BenchmarkStateContext, type BenchmarkActions } from "../state/benchmarkContext";
import type { BenchmarkState } from "../state/benchmarkSlice";
import {
  buildMetricChart,
  buildRatioChart,
  buildResultRows,
  type ChartData,
  type RatioChart,
  type ResultRow,
} from "../view/benchmarkView";
import type { SeriesSummary } from "../core/bench/aggregate";

export function useBenchmarkState(): BenchmarkState {
  const state = useContext(BenchmarkStateContext);
  if (state === null) throw new Error("useBenchmarkState must be used inside <BenchmarkProvider>");
  return state;
}

export function useBenchmarkActions(): BenchmarkActions {
  const actions = useContext(BenchmarkActionsContext);
  if (actions === null) throw new Error("useBenchmarkActions must be used inside <BenchmarkProvider>");
  return actions;
}

export interface BenchmarkResults {
  readonly summaries: readonly SeriesSummary[];
  readonly sizes: readonly number[];
  readonly opsChart: ChartData;
  readonly timeChart: ChartData;
  readonly opsRatio: RatioChart;
  readonly timeRatio: RatioChart;
  readonly rows: readonly ResultRow[];
}

/** Everything the charts and table need, recomputed as points stream in. */
export function useBenchmarkResults(): BenchmarkResults {
  const { points } = useBenchmarkState();
  return useMemo(() => {
    const { summaries, ratios } = summarize(points);
    return {
      summaries,
      sizes: [...new Set(summaries.map((s) => s.n))].sort((a, b) => a - b),
      opsChart: buildMetricChart(summaries, "totalOps"),
      timeChart: buildMetricChart(summaries, "timeMs"),
      opsRatio: buildRatioChart(ratios, "opsRatio"),
      timeRatio: buildRatioChart(ratios, "timeRatio"),
      rows: buildResultRows(summaries, ratios),
    };
  }, [points]);
}
