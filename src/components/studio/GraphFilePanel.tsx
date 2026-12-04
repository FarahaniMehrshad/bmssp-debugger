import { useRef, useState } from "react";
import { documentToJson, parseGraphJson } from "../../core/graph/io";
import { useSessionDispatch, useWorkspace, useWorkspaceDispatch } from "../../hooks/useAppState";
import { downloadText } from "../benchmark/download";
import { Panel } from "../ui/Panel";
import ui from "../ui/ui.module.css";
import styles from "./studio.module.css";

/** Export the current instance to JSON, or replace it from a saved file. */
export function GraphFilePanel() {
  const workspace = useWorkspace();
  const dispatchWorkspace = useWorkspaceDispatch();
  const dispatchSession = useSessionDispatch();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const exportJson = () => {
    const { order, edges } = workspace.document.topology;
    const text = documentToJson(workspace.document, {
      generation: workspace.generation,
      algorithm: workspace.algorithm,
    });
    downloadText(`graph-n${order}-m${edges.length}.json`, "application/json", text);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const imported = parseGraphJson(await file.text());
      dispatchWorkspace({
        type: "graph/import",
        document: imported.document,
        generation: imported.generation,
        algorithm: imported.algorithm,
      });
      dispatchSession({ type: "step/goto", index: 0 });
      dispatchSession({ type: "playback/set", playing: false });
      dispatchSession({ type: "viewport/reset" });
      setImportError(null);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "invalid file");
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <Panel className={styles.card}>
      <h2 className={styles.cardTitle}>Graph file</h2>
      <p className={styles.hint}>
        Save the current vertices, edges, layout, generator parameters, and k, t, L as{" "}
        <code>bmssp-tracer/graph@1</code>, or load a file exported earlier.
      </p>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className={styles.fileInput}
        aria-label="Graph JSON file"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      <div className={styles.buttonRow}>
        <button type="button" className={ui.action} style={{ flex: 1 }} onClick={exportJson}>
          Export JSON…
        </button>
        <button
          type="button"
          className={[ui.action, ui.actionSecondary].join(" ")}
          style={{ flex: 1 }}
          onClick={() => fileRef.current?.click()}
        >
          Import JSON…
        </button>
      </div>
      {importError && (
        <p className={styles.importError} role="alert">
          Couldn’t import: {importError}
        </p>
      )}
    </Panel>
  );
}