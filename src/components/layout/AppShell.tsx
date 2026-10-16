import { ComparePlaybackBar } from "../compare/ComparePlaybackBar";
import { CompareScreen } from "../compare/CompareScreen";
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
 * BMSSP trace of it, and Compare replays Dijkstra and BMSSP side by side. The
 * studio and debugger share one canvas because the graph is the same object —
 * only the decoration changes; Compare draws it twice.
 */
export function AppShell() {
  const { screen } = useSession();
  usePlayback();
  useComparePlayback();

  return (
    <div className={styles.shell}>
      <Header />
      <main className={styles.main}>
        {screen === "compare" ? (
          <CompareScreen />
        ) : (
          <>
            <GraphCanvas />
            {screen === "studio" ? <StudioAside /> : <DebuggerAside />}
          </>
        )}
      </main>
      {screen === "debugger" && <PlaybackBar />}
      {screen === "compare" && <ComparePlaybackBar />}
    </div>
  );
}
