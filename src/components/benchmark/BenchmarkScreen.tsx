import { BenchmarkAside } from "./BenchmarkAside";
import { BenchmarkResults } from "./BenchmarkResults";

/** Sweep settings on the left, live charts and the table view on the right. */
export function BenchmarkScreen() {
  return (
    <>
      <BenchmarkAside />
      <BenchmarkResults />
    </>
  );
}
