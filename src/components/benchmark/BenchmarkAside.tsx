import { useId, useRef, useState } from "react";
import { pointsToCsv, sweepToJson } from "../../core/bench/export";
import { useWorkspace } from "../../hooks/useAppState";
import { useBenchmarkActions, useBenchmarkState } from "../../hooks/useBenchmark";
import { estimateRun, toSweepConfig, type BenchmarkForm } from "../../state/benchmarkSlice";
import { compact, formatDuration } from "../../view/benchmarkView";
import { NumberField } from "../ui/NumberField";
import { Panel } from "../ui/Panel";
import ui from "../ui/ui.module.css";
import styles from "./benchmark.module.css";
import { downloadText } from "./download";

const SIZE_OPTIONS = Array.from({ length: 18 }, (_, i) => 2 ** (i + 4)); // 16 … 2,097,152
const DOUBLING_OPTIONS = [1, 2, 4] as const;

/** Sweep settings, the run controls and export. */
export function BenchmarkAside() {
  const state = useBenchmarkState();
  const actions = useBenchmarkActions();
  const { generation, algorithm } = useWorkspace();
  const { form, status, points, runConfig } = state;
  const running = status === "running";
  const ids = { min: useId(), max: useId(), steps: useId(), overlay: useId() };
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      actions.importResults(file.name, await file.text());
      setImportError(null);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : String(error));
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const preview = toSweepConfig(form, generation, algorithm);
  const estimate = estimateRun(preview);
  const set = <K extends keyof BenchmarkForm>(key: K) => (value: BenchmarkForm[K]) => actions.patchForm({ [key]: value });

  return (
    <aside className={styles.aside}>
      <Panel className={styles.card}>
        <h2 className={styles.cardTitle}>Sweep</h2>

        <div className={styles.grid2}>
          <label className={ui.field} htmlFor={ids.min}>
            Smallest n
            <select
              id={ids.min}
              className={ui.input}
              value={form.minN}
              disabled={running}
              onChange={(e) => {
                const minN = Number(e.target.value);
                actions.patchForm({ minN, maxN: Math.max(minN, form.maxN) });
              }}
            >
              {SIZE_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString("en-US")}
                </option>
              ))}
            </select>
          </label>
          <label className={ui.field} htmlFor={ids.max}>
            Largest n
            <select
              id={ids.max}
              className={ui.input}
              value={form.maxN}
              disabled={running}
              onChange={(e) => set("maxN")(Number(e.target.value))}
            >
              {SIZE_OPTIONS.filter((n) => n >= form.minN).map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString("en-US")}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className={styles.grid2}>
          <label className={ui.field} htmlFor={ids.steps}>
            Sizes per doubling
            <select
              id={ids.steps}
              className={ui.input}
              value={form.perDoubling}
              disabled={running}
              onChange={(e) => set("perDoubling")(Number(e.target.value))}
            >
              {DOUBLING_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <NumberField label="Edges per vertex" min={1} max={16} integer={false} value={form.density} onChange={set("density")} />
        </div>

        <div className={styles.grid3}>
          <NumberField label="Seeds" min={1} max={10} value={form.seeds} onChange={set("seeds")} />
          <NumberField label="Warmup" min={0} max={5} value={form.warmup} onChange={set("warmup")} />
          <NumberField label="Repeats" min={1} max={10} value={form.repeats} onChange={set("repeats")} />
        </div>

        <label className={styles.check} htmlFor={ids.overlay}>
          <input
            id={ids.overlay}
            type="checkbox"
            checked={form.overlayStudio}
            disabled={running}
            onChange={(e) => set("overlayStudio")(e.target.checked)}
          />
          <span>
            Also run BMSSP with the studio’s k = {algorithm.k}, t = {algorithm.t}
          </span>
        </label>

        <p className={styles.hint}>
          {preview.sizes.length} sizes ({compact(preview.sizes[0] ?? 0)} → {compact(preview.sizes.at(-1) ?? 0)}) ·
          weights {preview.weightMin}–{preview.weightMax} from the studio · BMSSP uses the paper’s k and t per n.
        </p>
        <p className={styles.estimate}>
          {estimate.runs.toLocaleString("en-US")} runs · roughly {formatDuration(estimate.seconds)}
        </p>

        <div className={styles.actions}>
          {running ? (
            <button type="button" className={[ui.action, ui.actionSecondary].join(" ")} onClick={actions.cancel}>
              Cancel
            </button>
          ) : (
            <button type="button" className={[ui.action, ui.actionRun].join(" ")} onClick={actions.start}>
              Run benchmark
            </button>
          )}
          <button
            type="button"
            className={[ui.action, ui.actionSecondary].join(" ")}
            disabled={running || points.length === 0}
            onClick={actions.clear}
          >
            Clear
          </button>
        </div>
      </Panel>

      <Panel className={styles.card}>
        <h2 className={styles.cardTitle}>Results file</h2>
        <p className={styles.hint}>
          Import a run from the native engine (<code>bmssp-bench sweep</code>) or an earlier export. Export raw points
          as CSV, or the full run as JSON.
        </p>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className={styles.fileInput}
          aria-label="Benchmark results file"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <button
          type="button"
          className={[ui.action, ui.actionSecondary].join(" ")}
          disabled={running}
          onClick={() => fileRef.current?.click()}
        >
          Import JSON…
        </button>
        {importError && (
          <p className={styles.error} role="alert">
            Couldn’t import: {importError}
          </p>
        )}
        <div className={styles.actions}>
          <button
            type="button"
            className={[ui.action, ui.actionSecondary].join(" ")}
            disabled={points.length === 0}
            onClick={() => downloadText("bmssp-benchmark.csv", "text/csv", pointsToCsv(points))}
          >
            CSV
          </button>
          <button
            type="button"
            className={[ui.action, ui.actionSecondary].join(" ")}
            disabled={points.length === 0 || runConfig === null}
            onClick={() =>
              runConfig && downloadText("bmssp-benchmark.json", "application/json", sweepToJson(runConfig, points))
            }
          >
            JSON
          </button>
        </div>
      </Panel>
    </aside>
  );
}
