import { useSession, useSessionDispatch } from "../../hooks/useAppState";
import type { Screen } from "../../state/sessionSlice";
import { TabBar } from "../ui/TabBar";
import ui from "../ui/ui.module.css";
import { StatusBar } from "./StatusBar";
import styles from "./layout.module.css";

const SCREENS = [
  { value: "studio", label: "Graph studio" },
  { value: "debugger", label: "Debugger" },
  { value: "trace", label: "Trace" },
  { value: "dijkstra", label: "Dijkstra" },
  { value: "compare", label: "Compare" },
  { value: "benchmark", label: "Benchmark" },
] as const satisfies readonly { value: Screen; label: string }[];

export function Header() {
  const { screen } = useSession();
  const dispatch = useSessionDispatch();

  return (
    <header className={styles.header}>
      <div>
        <h1 className={styles.brand}>BMSSP Tracer</h1>
        <div className={styles.subtitle}>
          Breaking the Sorting Barrier · arXiv 2504.17033
        </div>
      </div>

      <TabBar
        options={SCREENS}
        value={screen}
        onChange={(next) => dispatch({ type: "screen/set", screen: next })}
        label="Screen"
      />

      <div className={styles.spacer} />

      {screen === "studio" && (
        <button
          type="button"
          className={[ui.action, ui.actionRun].join(" ")}
          onClick={() => dispatch({ type: "screen/set", screen: "debugger" })}
        >
          Run trace
        </button>
      )}

      <StatusBar />
    </header>
  );
}
