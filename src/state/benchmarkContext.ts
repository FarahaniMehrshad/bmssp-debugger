import { createContext } from "react";
import type { BenchmarkForm, BenchmarkState } from "./benchmarkSlice";

export interface BenchmarkActions {
  readonly patchForm: (patch: Partial<BenchmarkForm>) => void;
  /** Starts a sweep from the current form, studio weights and studio k/t. */
  readonly start: () => void;
  readonly cancel: () => void;
  readonly clear: () => void;
}

export const BenchmarkStateContext = createContext<BenchmarkState | null>(null);
export const BenchmarkActionsContext = createContext<BenchmarkActions | null>(null);
