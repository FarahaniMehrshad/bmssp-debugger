import type { SweepConfig } from "../core/bench/sweep";
import type { BenchRequest, BenchResponse } from "./bench.worker";

export interface BenchRun {
  /** Stops the sweep immediately, even mid-instance, and reports `cancelled`. */
  readonly cancel: () => void;
}

/**
 * Runs a sweep in a dedicated worker so the UI stays responsive. Each run gets
 * a fresh worker: cancelling terminates it outright rather than waiting for a
 * multi-second instance to finish, and no JIT or heap state leaks between runs.
 */
export function startBench(config: SweepConfig, onEvent: (event: BenchResponse) => void): BenchRun {
  const worker = new Worker(new URL("./bench.worker.ts", import.meta.url), { type: "module" });
  let finished = false;
  const finish = () => {
    finished = true;
    worker.terminate();
  };

  worker.onmessage = (event: MessageEvent<BenchResponse>) => {
    if (finished) return;
    onEvent(event.data);
    if (event.data.type === "done" || event.data.type === "error") finish();
  };
  worker.onerror = (event) => {
    if (finished) return;
    onEvent({ type: "error", message: event.message || "benchmark worker failed" });
    finish();
  };

  const request: BenchRequest = { type: "start", config };
  worker.postMessage(request);

  return {
    cancel: () => {
      if (finished) return;
      finish();
      onEvent({ type: "cancelled" });
    },
  };
}
