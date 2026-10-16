import type { SyncMode } from "../../core/compare/alignment";
import type { Granularity } from "../../core/trace/navigation";
import { useSession } from "../../hooks/useAppState";
import { useCompareControls, useComparison } from "../../hooks/useComparison";
import debuggerStyles from "../debugger/debugger.module.css";
import { TabBar } from "../ui/TabBar";
import ui from "../ui/ui.module.css";

const SYNC_TABS = [
  { value: "settled", label: "By settled" },
  { value: "progress", label: "By progress" },
  { value: "lockstep", label: "Lockstep" },
] as const satisfies readonly { value: SyncMode; label: string }[];

const GRANULARITY_TABS = [
  { value: "operation", label: "Operations" },
  { value: "line", label: "Lines" },
] as const satisfies readonly { value: Granularity; label: string }[];

export function ComparePlaybackBar() {
  const { playing, granularity, syncMode } = useSession();
  const controls = useCompareControls();
  const { position, lastPosition, alignment } = useComparison();

  const transport = [
    { title: "Restart", glyph: "⏮", action: controls.toStart },
    { title: "Step back", glyph: "◀", action: controls.backward },
    { title: playing ? "Pause" : "Play", glyph: playing ? "❚❚" : "▶▶", action: controls.togglePlay, primary: true },
    { title: "Step", glyph: "▶", action: controls.forward },
    { title: "Jump to end", glyph: "⏭", action: controls.toEnd },
  ];

  return (
    <footer className={debuggerStyles.playbackBar}>
      <div className={debuggerStyles.transport}>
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

      <TabBar options={SYNC_TABS} value={syncMode} onChange={controls.setSyncMode} label="Sync mode" />
      <TabBar
        options={GRANULARITY_TABS}
        value={granularity}
        onChange={controls.setGranularity}
        label="Step granularity"
      />

      <input
        className={debuggerStyles.scrubber}
        type="range"
        min={0}
        max={lastPosition}
        value={position}
        aria-label="Comparison position"
        onChange={(event) => controls.gotoPosition(Number.parseInt(event.target.value, 10) || 0)}
      />

      <span className={debuggerStyles.counter}>
        {alignment.length === 0 ? "—" : `${position + 1} / ${alignment.length}`}
      </span>
    </footer>
  );
}
