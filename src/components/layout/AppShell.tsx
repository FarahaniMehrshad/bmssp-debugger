import { BenchmarkScreen } from "../benchmark/BenchmarkScreen";
import { TraceScreen } from "../calltrace/TraceScreen";
import { ComparePlaybackBar } from "../compare/ComparePlaybackBar";
import { CompareScreen } from "../compare/CompareScreen";
import { DijkstraAside } from "../dijkstra/DijkstraAside";
import { PlaybackBar } from "../debugger/PlaybackBar";
import { DebuggerAside } from "../debugger/DebuggerAside";
import { GraphCanvas } from "../graph/GraphCanvas";
import { StudioAside } from "../studio/StudioAside";
import { useSession } from "../../hooks/useAppState";
import { useComparePlayback } from "../../hooks/useComparison";
import { usePlayback } from "../../hooks/usePlayback";
import { Header } from "./Header";
import styles from "./layout.module.css";

/**
 * Screens over one instance: the studio builds it, the debugger replays the
 * BMSSP trace of it, Dijkstra replays the binary-heap baseline on the same
 * graph, Trace lays either run out as a flame chart (a switch picks which),
 * Compare lines both up side by side, and Benchmark measures both across
 * graph sizes. Studio, debugger, and Dijkstra share one canvas — only the
 * decoration changes; Compare and Trace draw it twice.
 */
export function AppShell() {
  const { screen } = useSession();
  usePlayback();
  useComparePlayback();

  return (
    <div className={styles.shell}>
      <Header />
      <main className={styles.main}>
        {screen === "trace" ? (
          <TraceScreen />
        ) : screen === "compare" ? (
          <CompareScreen />
        ) : screen === "benchmark" ? (
          <BenchmarkScreen />
        ) : (
          <>
            <GraphCanvas />
            {screen === "studio" ? (
              <StudioAside />
            ) : screen === "dijkstra" ? (
              <DijkstraAside />
            ) : (
              <DebuggerAside />
            )}
          </>
        )}
      </main>
      {(screen === "debugger" || screen === "dijkstra") && <PlaybackBar />}
      {screen === "compare" && <ComparePlaybackBar />}
    </div>
  );
}
