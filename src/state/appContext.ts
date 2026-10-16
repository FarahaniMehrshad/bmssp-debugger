import { createContext, type Dispatch } from "react";
import type { Trace } from "../core/trace/types";
import type { SessionAction, SessionState } from "./sessionSlice";
import type { WorkspaceAction, WorkspaceState } from "./workspaceSlice";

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
