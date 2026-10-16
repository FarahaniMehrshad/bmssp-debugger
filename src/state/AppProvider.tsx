import { useDeferredValue, useMemo, useReducer, type ReactNode } from "react";
import { runDijkstraTrace, runTrace } from "../core/algorithm/runTrace";
import { BenchmarkProvider } from "./BenchmarkProvider";
import type { BenchmarkState } from "./benchmarkSlice";
import {
  DijkstraTraceContext,
  SessionContext,
  SessionDispatchContext,
  TraceContext,
  WorkspaceContext,
  WorkspaceDispatchContext,
} from "./appContext";
import { initialSessionState, sessionReducer, type SessionState } from "./sessionSlice";
import { createInitialWorkspace, workspaceReducer, type WorkspaceState } from "./workspaceSlice";

export interface AppProviderProps {
  readonly children: ReactNode;
  /** Overrides for the starting view — used by tests and by deep links. */
  readonly initialSession?: Partial<SessionState>;
  /** Overrides for the starting instance, so a fixture can be injected. */
  readonly initialWorkspace?: WorkspaceState;
  /** A starting benchmark state — used by tests to render results without a worker. */
  readonly initialBenchmark?: BenchmarkState;
}

export function AppProvider({ children, initialSession, initialWorkspace, initialBenchmark }: AppProviderProps) {
  const [workspace, dispatchWorkspace] = useReducer(
    workspaceReducer,
    initialWorkspace,
    (seed) => seed ?? createInitialWorkspace(),
  );
  const [session, dispatchSession] = useReducer(sessionReducer, {
    ...initialSessionState,
    ...initialSession,
  });

  // The trace is derived, not stored. Deferring its inputs keeps typing in the
  // editor responsive: the graph repaints immediately and the re-run lands a
  // frame later instead of blocking the keystroke.
  const topology = useDeferredValue(workspace.document.topology);
  const algorithm = useDeferredValue(workspace.algorithm);
  const trace = useMemo(
    () => runTrace(topology, { params: algorithm }),
    [topology, algorithm],
  );
  const dijkstraTrace = useMemo(() => runDijkstraTrace(topology), [topology]);

  return (
    <WorkspaceContext.Provider value={workspace}>
      <WorkspaceDispatchContext.Provider value={dispatchWorkspace}>
        <TraceContext.Provider value={trace}>
          <DijkstraTraceContext.Provider value={dijkstraTrace}>
            <SessionContext.Provider value={session}>
              <SessionDispatchContext.Provider value={dispatchSession}>
                <BenchmarkProvider initialState={initialBenchmark}>{children}</BenchmarkProvider>
              </SessionDispatchContext.Provider>
            </SessionContext.Provider>
          </DijkstraTraceContext.Provider>
        </TraceContext.Provider>
      </WorkspaceDispatchContext.Provider>
    </WorkspaceContext.Provider>
  );
}
