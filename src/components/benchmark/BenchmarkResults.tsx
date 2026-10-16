import { useEffect, useId, useState } from "react";
import { SERIES_LABELS } from "../../core/bench/sweep";
import type { Trend } from "../../core/bench/trend";
import { OP_DESCRIPTIONS } from "../../core/metrics/OpCounts";
import { useBenchmarkResults, useBenchmarkState } from "../../hooks/useBenchmark";
import {
  buildBreakdown,
  compact,
  describeCrossover,
  formatDuration,
  formatMs,
  SERIES_COLORS,
  type RatioChart,
} from "../../view/benchmarkView";
import { Panel } from "../ui/Panel";
import ui from "../ui/ui.module.css";
import styles from "./benchmark.module.css";
import { UPlotChart, type ChartMarker, type ParityZones } from "./UPlotChart";

const ratioFormat = (v: number) => `${v.toFixed(2)}×`;

const RATIO_ZONES: ParityZones = { below: "BMSSP better", above: "Dijkstra better" };

function markerFor(trend: Trend): ChartMarker | null {
  if (trend.crossoverN === null) return null;
  if (trend.status === "measured") return { n: trend.crossoverN, label: `≈ ${compact(trend.crossoverN)} measured`, projected: false };
  if (trend.status === "projected") return { n: trend.crossoverN, label: `≈ ${compact(trend.crossoverN)} projected`, projected: true };
  return null;
}

export function BenchmarkResults() {
  const state = useBenchmarkState();
  const results = useBenchmarkResults();
  const hasData = results.summaries.length > 0;
  const largest = results.sizes.at(-1) ?? null;

  return (
    <section className={styles.results} aria-label="Benchmark results">
      <RunStatus />

      {!hasData ? (
        <Panel className={styles.empty}>
          <h2 className={styles.cardTitle}>Where does BMSSP overtake Dijkstra?</h2>
          <p>
            A sweep generates random graphs at each size, runs binary-heap Dijkstra and BMSSP on the same graphs,
            and records operation counts and wall-clock time. The ratio charts then show whether BMSSP’s
            asymptotic edge appears inside the measured range — or where the trend says it would.
          </p>
          <p className={styles.hint}>
            {state.status === "running" ? "Waiting for the first size to finish…" : "Set the sizes on the left and run the benchmark."}
          </p>
        </Panel>
      ) : (
        <>
          <div className={styles.callouts}>
            <Callout ratio={results.opsRatio} what="operations" largest={largest} />
            <Callout ratio={results.timeRatio} what="wall-clock time" largest={largest} />
          </div>

          <div className={styles.charts}>
            <Panel className={styles.chartCard}>
              <UPlotChart
                title="Work: BMSSP ÷ Dijkstra"
                subtitle="BMSSP’s operation count as a fraction of Dijkstra’s on the same graphs. Below 1 means BMSSP does less work."
                data={results.opsRatio}
                yFormat={ratioFormat}
                logY={false}
                zones={RATIO_ZONES}
                marker={markerFor(results.opsRatio.trend)}
              />
            </Panel>
            <Panel className={styles.chartCard}>
              <UPlotChart
                title="Time: BMSSP ÷ Dijkstra"
                subtitle="BMSSP’s running time as a fraction of Dijkstra’s on the same graphs. Below 1 means BMSSP is faster."
                data={results.timeRatio}
                yFormat={ratioFormat}
                logY={false}
                zones={RATIO_ZONES}
                marker={markerFor(results.timeRatio.trend)}
              />
            </Panel>
            <Panel className={styles.chartCard}>
              <UPlotChart
                title="Total operations"
                subtitle="Median operation count per graph size, both axes logarithmic. Lower is less work."
                data={results.opsChart}
                yFormat={compact}
                logY
              />
            </Panel>
            <Panel className={styles.chartCard}>
              <UPlotChart
                title="Wall-clock time"
                subtitle="Median running time per graph size, both axes logarithmic. Lower is faster."
                data={results.timeChart}
                yFormat={formatMs}
                logY
              />
            </Panel>
          </div>

          <Breakdown />
          <ResultsTable />
        </>
      )}
    </section>
  );
}

function RunStatus() {
  const { status, progress, error, startedAt, elapsedMs, source } = useBenchmarkState();
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (status !== "running") return;
    const timer = window.setInterval(() => setNow(performance.now()), 500);
    return () => window.clearInterval(timer);
  }, [status]);

  if (status === "idle") return null;
  if (source.kind === "imported") {
    return (
      <div className={styles.status} role="status">
        <div className={styles.statusLine}>
          <span>
            Imported <strong>{source.name}</strong>
            {source.engine === "native-cpp" ? " · native C++ engine" : ""}
          </span>
          <span className={styles.statusMeta}>{progress.total} graphs</span>
        </div>
      </div>
    );
  }
  const elapsed = status === "running" && startedAt !== null ? now - startedAt : (elapsedMs ?? 0);
  const fraction = progress.total === 0 ? 0 : progress.completed / progress.total;
  const label =
    status === "running"
      ? progress.current
        ? `Running n = ${progress.current.n.toLocaleString("en-US")}, graph ${progress.current.seed}`
        : "Starting…"
      : status === "done"
        ? "Finished"
        : status === "cancelled"
          ? "Cancelled — partial results below"
          : `Failed: ${error ?? "unknown error"}`;

  return (
    <div className={styles.status} role="status" aria-live="polite">
      <div className={styles.statusLine}>
        <span>{label}</span>
        <span className={styles.statusMeta}>
          {progress.completed} / {progress.total} graphs · {formatDuration(elapsed / 1000)}
        </span>
      </div>
      <div className={styles.progressTrack}>
        <div
          className={[styles.progressFill, status === "error" ? styles.progressError : ""].join(" ")}
          style={{ width: `${Math.round(fraction * 100)}%` }}
        />
      </div>
    </div>
  );
}

function Callout({ ratio, what, largest }: { readonly ratio: RatioChart; readonly what: string; readonly largest: number | null }) {
  const callout = describeCrossover(ratio.trend, largest, what);
  return (
    <Panel className={[styles.callout, styles[`callout_${callout.tone}`]].join(" ")}>
      <span className={styles.calloutTag}>
        {callout.tone === "measured" ? "measured" : callout.tone === "projected" ? "extrapolated" : "no crossover"}
      </span>
      <strong className={styles.calloutHeadline}>{callout.headline}</strong>
      <span className={styles.hint}>{callout.detail}</span>
    </Panel>
  );
}

function Breakdown() {
  const { summaries, sizes } = useBenchmarkResults();
  const [picked, setPicked] = useState<number | null>(null);
  const selectId = useId();
  const n = picked !== null && sizes.includes(picked) ? picked : (sizes.at(-1) ?? 0);
  const rows = buildBreakdown(summaries, n);
  const series = rows[0]?.values.map((v) => v.series) ?? [];

  return (
    <Panel className={styles.section}>
      <div className={styles.sectionHead}>
        <h2 className={styles.cardTitle}>Where the work goes</h2>
        <label className={styles.inlineField} htmlFor={selectId}>
          at n =
          <select id={selectId} className={ui.input} value={n} onChange={(e) => setPicked(Number(e.target.value))}>
            {sizes.map((size) => (
              <option key={size} value={size}>
                {size.toLocaleString("en-US")}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.legend}>
          {series.map((id) => (
            <span key={id}>
              <i style={{ background: SERIES_COLORS[id] }} /> {SERIES_LABELS[id]}
            </span>
          ))}
        </div>
      </div>
      <div className={styles.breakdown}>
        {rows.map((row) => (
          <div key={row.kind} className={styles.breakdownRow}>
            <span className={styles.breakdownKind} title={OP_DESCRIPTIONS[row.kind]}>
              {row.kind}
            </span>
            <div className={styles.breakdownBars}>
              {row.values.map((v) => (
                <div key={v.series} className={styles.barLine} title={`${SERIES_LABELS[v.series]}: ${v.value.toLocaleString("en-US")} ${row.kind}`}>
                  <span className={styles.bar} style={{ width: `${Math.max(0.4, v.share * 100)}%`, background: SERIES_COLORS[v.series] }} />
                  <span className={styles.barValue}>{compact(v.value)}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function ResultsTable() {
  const { rows } = useBenchmarkResults();
  const series = rows[0]?.cells.map((c) => c.series) ?? [];
  return (
    <Panel className={styles.section}>
      <h2 className={styles.cardTitle}>Results</h2>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>n</th>
              <th>m</th>
              {series.map((id) => (
                <th key={id} colSpan={2}>
                  <i style={{ background: SERIES_COLORS[id] }} /> {SERIES_LABELS[id]}
                </th>
              ))}
              <th>ops ratio</th>
              <th>time ratio</th>
              <th>correct</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.n}>
                <td>{row.n.toLocaleString("en-US")}</td>
                <td>{row.m.toLocaleString("en-US")}</td>
                {row.cells.flatMap((cell) => [
                  <td key={`${cell.series}-ops`} title={cell.params}>
                    {cell.ops.toLocaleString("en-US")}
                  </td>,
                  <td key={`${cell.series}-time`}>{formatMs(cell.timeMs)}</td>,
                ])}
                <td className={row.opsRatio !== null && row.opsRatio < 1 ? styles.ahead : undefined}>
                  {row.opsRatio === null ? "—" : ratioFormat(row.opsRatio)}
                </td>
                <td className={row.timeRatio !== null && row.timeRatio < 1 ? styles.ahead : undefined}>
                  {row.timeRatio === null ? "—" : ratioFormat(row.timeRatio)}
                </td>
                <td>{row.allCorrect ? "✓" : "✗"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
