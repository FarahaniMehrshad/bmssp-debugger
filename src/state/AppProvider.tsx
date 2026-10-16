import {
  createContext,
  useDeferredValue,
  useMemo,
  useReducer,
  type Dispatch,
  type ReactNode,
} from "react";
import { runDijkstraTrace, runTrace } from "../core/algorithm/runTrace";
import { BenchmarkProvider } from "./BenchmarkProvider";
import type { BenchmarkState } from "./benchmarkSlice";
import type { Trace } from "../core/trace/types";
import {
  createInitialWorkspace,
  workspaceReducer,
  type WorkspaceAction,
  type WorkspaceState,
} from "./workspaceSlice";
import {
  initialSessionState,
  sessionReducer,
  type SessionAction,
  type SessionState,
} from "./sessionSlice";

/**
 * State and dispatch are separate contexts on purpose: components that only
 * dispatch (buttons, tool pickers) never re-render when the trace changes.
 */
export const WorkspaceContext = createContext<WorkspaceState | null>(null);
export const WorkspaceDispatchContext = createContext<Dispatch<WorkspaceAction> | null>(null);
export const SessionContext = createContext<SessionState | null>(null);
export const SessionDispatchContext = createContext<Dispatch<SessionAction> | null>(null);
export const TraceContext = createContext<Trace | null>(null);
/** The binary-heap Dijkstra baseline on the same instance, for the Compare screen. */
export const DijkstraTraceContext = createContext<Trace | null>(null);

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
