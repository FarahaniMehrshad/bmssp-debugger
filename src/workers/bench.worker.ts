import { runSweep, type SweepConfig, type SweepEvent } from "../core/bench/sweep";

export interface BenchRequest {
  readonly type: "start";
  readonly config: SweepConfig;
}

export type BenchResponse =
  | SweepEvent
  | { readonly type: "cancelled" }
  | { readonly type: "error"; readonly message: string };

// The app is type-checked against the DOM lib, where `self` is a Window; this
// file only ever runs as a dedicated worker, so narrow it to what we use.
const scope = self as unknown as {
  postMessage(message: BenchResponse): void;
  addEventListener(type: "message", listener: (event: MessageEvent<BenchRequest>) => void): void;
};

/** Hands control back to the event loop so posted events flush promptly. */
const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function drive(config: SweepConfig): Promise<void> {
  try {
    for (const event of runSweep(config)) {
      scope.postMessage(event);
      await yieldToEventLoop();
    }
  } catch (error) {
    scope.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
}

scope.addEventListener("message", (event) => {
  if (event.data.type === "start") void drive(event.data.config);
});
