import { useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import { useWorkspace } from "../hooks/useAppState";
import { parseSweepJson } from "../core/bench/export";
import { startBench, type BenchRun } from "../workers/benchClient";
import { BenchmarkActionsContext, BenchmarkStateContext, type BenchmarkActions } from "./benchmarkContext";
import { benchmarkReducer, initialBenchmarkState, toSweepConfig, type BenchmarkState } from "./benchmarkSlice";

/**
 * Owns the benchmark run. It sits above the screens, so a sweep keeps running
 * (and keeps its results) while the reader switches to the debugger and back;
 * unmounting the app terminates the worker.
 */
export function BenchmarkProvider({
  children,
  initialState,
}: {
  readonly children: ReactNode;
  readonly initialState?: BenchmarkState;
}) {
  const [state, dispatch] = useReducer(benchmarkReducer, initialState ?? initialBenchmarkState);
  const { generation, algorithm } = useWorkspace();
  const runRef = useRef<BenchRun | null>(null);
  const latest = useRef({ form: state.form, generation, algorithm });
  latest.current = { form: state.form, generation, algorithm };

  useEffect(() => () => runRef.current?.cancel(), []);

  const actions = useMemo<BenchmarkActions>(
    () => ({
      patchForm: (patch) => dispatch({ type: "form/patch", patch }),
      start: () => {
        runRef.current?.cancel();
        const { form, generation: gen, algorithm: params } = latest.current;
        const config = toSweepConfig(form, gen, params);
        dispatch({ type: "run/started", config, at: performance.now() });
        runRef.current = startBench(config, (event) =>
          dispatch({ type: "run/event", event, at: performance.now() }),
        );
      },
      cancel: () => runRef.current?.cancel(),
      clear: () => dispatch({ type: "results/clear" }),
      importResults: (name, text) => {
        const { config, points } = parseSweepJson(text);
        dispatch({ type: "results/imported", name, config, points });
      },
    }),
    [],
  );

  return (
    <BenchmarkStateContext.Provider value={state}>
      <BenchmarkActionsContext.Provider value={actions}>{children}</BenchmarkActionsContext.Provider>
    </BenchmarkStateContext.Provider>
  );
}
