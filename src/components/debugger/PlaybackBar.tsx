import { useActiveTrace, useSession } from "../../hooks/useAppState";
import { useCurrentStep } from "../../hooks/useCurrentStep";
import { useDebuggerControls } from "../../hooks/useDebuggerControls";
import type { Granularity } from "../../core/trace/navigation";
import { TabBar } from "../ui/TabBar";
import ui from "../ui/ui.module.css";
import styles from "./debugger.module.css";

const GRANULARITY_TABS = [
  { value: "operation", label: "Operations" },
  { value: "line", label: "Lines" },
] as const satisfies readonly { value: Granularity; label: string }[];

export function PlaybackBar() {
  const trace = useActiveTrace();
  const { playing, granularity } = useSession();
  const controls = useDebuggerControls();
  const { index, lastIndex } = useCurrentStep();

  const transport = [
    { title: "Restart", glyph: "⏮", action: controls.toStart },
    { title: "Step back", glyph: "◀", action: controls.backward },
    { title: playing ? "Pause" : "Play", glyph: playing ? "❚❚" : "▶▶", action: controls.togglePlay, primary: true },
    { title: "Step", glyph: "▶", action: controls.forward },
    { title: "Step into call", glyph: "↓", action: controls.into },
    { title: "Step over call", glyph: "↷", action: controls.over },
    { title: "Step out", glyph: "↑", action: controls.out },
    { title: "Jump to end", glyph: "⏭", action: controls.toEnd },
  ];

  return (
    <footer className={styles.playbackBar}>
      <div className={styles.transport}>
        {transport.map((button) => (
          <button
            key={button.title}
            type="button"
            title={button.title}
            aria-label={button.title}
            className={[ui.iconButton, button.primary ? ui.iconButtonPrimary : ""].join(" ")}
            onClick={button.action}
          >
            {button.glyph}
          </button>
        ))}
      </div>

      <TabBar
        options={GRANULARITY_TABS}
        value={granularity}
        onChange={controls.setGranularity}
        label="Step granularity"
      />

      <input
        className={styles.scrubber}
        type="range"
        min={0}
        max={lastIndex}
        value={index}
        aria-label="Step position"
        onChange={(event) => controls.gotoStep(Number.parseInt(event.target.value, 10) || 0)}
      />

      <span className={styles.counter}>
        {trace.steps.length === 0 ? "—" : `${index + 1} / ${trace.steps.length}`}
      </span>
    </footer>
  );
}
