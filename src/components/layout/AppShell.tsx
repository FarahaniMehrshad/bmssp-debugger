import { PlaybackBar } from "../debugger/PlaybackBar";
import { DebuggerAside } from "../debugger/DebuggerAside";
import { GraphCanvas } from "../graph/GraphCanvas";
import { StudioAside } from "../studio/StudioAside";
import { useSession } from "../../hooks/useAppState";
import { usePlayback } from "../../hooks/usePlayback";
import { Header } from "./Header";
import styles from "./layout.module.css";

/**
 * Two screens over one canvas: the studio builds an instance, the debugger
 * replays the trace of it. The canvas is shared because the graph is the same
 * object in both — only the decoration changes.
 */
export function AppShell() {
  const { screen } = useSession();
  usePlayback();

  return (
    <div className={styles.shell}>
      <Header />
      <main className={styles.main}>
        <GraphCanvas />
        {screen === "studio" ? <StudioAside /> : <DebuggerAside />}
      </main>
      {screen === "debugger" && <PlaybackBar />}
    </div>
  );
}
