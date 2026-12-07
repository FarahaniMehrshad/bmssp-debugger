import { useId, useMemo, useState } from "react";
import type { Trace } from "../../core/trace/types";
import { useWorkspace } from "../../hooks/useAppState";
import type { CallTimeline } from "../../view/callTraceView";
import {
  EXPORT_DETAILS,
  exportFileName,
  exportTraceMarkdown,
  loggedSteps,
  type ExportDetail,
  type TracedAlgorithm,
} from "../../view/traceExport";
import { downloadText } from "../benchmark/download";
import ui from "../ui/ui.module.css";
import styles from "./calltrace.module.css";

interface TraceExportControlsProps {
  readonly algorithm: TracedAlgorithm;
  readonly trace: Trace;
  readonly timeline: CallTimeline;
}

/** Rough token count for English-and-symbols Markdown: about four characters a token. */
const approxTokens = (chars: number) => Math.round(chars / 4);

function formatSize(chars: number): string {
  const tokens = approxTokens(chars);
  const kb = chars / 1024;
  const size = kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`;
  const tokenText = tokens >= 1000 ? `${Math.round(tokens / 1000)}k` : String(tokens);
  return `${size} · ~${tokenText} tokens`;
}

/** Saves the trace as Markdown written for a later reader — a person or an LLM. */
export function TraceExportControls({ algorithm, trace, timeline }: TraceExportControlsProps) {
  const { document } = useWorkspace();
  const id = useId();
  const [detail, setDetail] = useState<ExportDetail>("operations");
  const [saved, setSaved] = useState<{ trace: Trace; text: string } | null>(null);

  const counts = useMemo(
    () => Object.fromEntries(EXPORT_DETAILS.map((d) => [d.value, loggedSteps(trace, d.value).length])),
    [trace],
  );

  const save = () => {
    const input = { algorithm, trace, timeline, document, detail };
    const text = exportTraceMarkdown(input);
    const name = exportFileName(input);
    downloadText(name, "text/markdown", text);
    setSaved({ trace, text: `Saved ${name} (${formatSize(text.length)})` });
  };

  return (
    <span className={styles.exportControls}>
      <label className={styles.exportLabel} htmlFor={id}>
        Export
      </label>
      <select
        id={id}
        className={[ui.input, styles.exportSelect].join(" ")}
        value={detail}
        onChange={(e) => setDetail(e.target.value as ExportDetail)}
        title="How much of the run to write out"
      >
        {EXPORT_DETAILS.map((d) => (
          <option key={d.value} value={d.value} title={d.title}>
            {d.value === "outline" ? d.label : `${d.label} (${counts[d.value] ?? 0} steps)`}
          </option>
        ))}
      </select>
      <button
        type="button"
        className={[ui.action, ui.actionSecondary, styles.fit].join(" ")}
        onClick={save}
        title="Download this trace as Markdown with a reading guide, the graph, the call tree and a step log, ready to hand to an LLM"
      >
        Export for LLM
      </button>
      {saved && saved.trace === trace && <span className={styles.exportNote}>{saved.text}</span>}
    </span>
  );
}
