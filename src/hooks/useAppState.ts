import { useContext, type Dispatch } from "react";
import {
  DijkstraTraceContext,
  SessionContext,
  SessionDispatchContext,
  TraceContext,
  WorkspaceContext,
  WorkspaceDispatchContext,
} from "../state/appContext";
import type { SessionAction, SessionState } from "../state/sessionSlice";
import type { WorkspaceAction, WorkspaceState } from "../state/workspaceSlice";
import type { Trace } from "../core/trace/types";

function required<T>(value: T | null, name: string): T {
  if (value === null) throw new Error(`${name} must be used inside <AppProvider>`);
  return value;
}

export const useWorkspace = (): WorkspaceState =>
  required(useContext(WorkspaceContext), "useWorkspace");

export const useWorkspaceDispatch = (): Dispatch<WorkspaceAction> =>
  required(useContext(WorkspaceDispatchContext), "useWorkspaceDispatch");

export const useSession = (): SessionState => required(useContext(SessionContext), "useSession");

export const useSessionDispatch = (): Dispatch<SessionAction> =>
  required(useContext(SessionDispatchContext), "useSessionDispatch");

export const useTrace = (): Trace => required(useContext(TraceContext), "useTrace");

export const useDijkstraTrace = (): Trace =>
  required(useContext(DijkstraTraceContext), "useDijkstraTrace");

/** Dijkstra on its debugger screen and when the Trace screen shows it, BMSSP everywhere else. */
export function useActiveTrace(): Trace {
  const { screen, traceAlgorithm } = useSession();
  const bmssp = useTrace();
  const dijkstra = useDijkstraTrace();
  return screen === "dijkstra" || (screen === "trace" && traceAlgorithm === "Dijkstra") ? dijkstra : bmssp;
}
