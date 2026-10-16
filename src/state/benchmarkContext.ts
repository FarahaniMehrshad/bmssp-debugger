import { createContext } from "react";
import type { BenchmarkForm, BenchmarkState } from "./benchmarkSlice";

export interface BenchmarkActions {
  readonly patchForm: (patch: Partial<BenchmarkForm>) => void;
  /** Starts a sweep from the current form, studio weights and studio k/t. */
  readonly start: () => void;
  readonly cancel: () => void;
  readonly clear: () => void;
  /** Loads a benchmark JSON file's contents; throws with a reason if it is not one. */
  readonly importResults: (name: string, text: string) => void;
}

export const BenchmarkStateContext = createContext<BenchmarkState | null>(null);
export const BenchmarkActionsContext = createContext<BenchmarkActions | null>(null);
