import { describe, expect, it } from "vitest";
import { runDijkstraTrace, runTrace } from "../core/algorithm/runTrace";
import { parseGraphJson } from "../core/graph/io";
import { TRACE_NOTE_DISTANCES, TRACE_NOTE_GRAPH } from "../core/testing/fixtures";
import type { GraphDocument } from "../core/graph/types";
import { buildCallTimeline } from "./callTraceView";
import { buildDijkstraTimeline } from "./dijkstraTimelineView";
import { exportFileName, exportTraceMarkdown, loggedSteps, type ExportDetail } from "./traceExport";

const document: GraphDocument = {
  topology: TRACE_NOTE_GRAPH,
  positions: Array.from({ length: 8 }, (_, i) => ({ x: i * 30, y: 100 })),
};
const generatedAt = new Date("2026-01-01T00:00:00Z");
const bmssp = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
const dijkstra = runDijkstraTrace(TRACE_NOTE_GRAPH);

const exportBmssp = (detail: ExportDetail) =>
  exportTraceMarkdown({
    algorithm: "BMSSP",
    trace: bmssp,
    timeline: buildCallTimeline(bmssp),
    document,
    detail,
    generatedAt,
  });

const exportDijkstra = (detail: ExportDetail) =>
  exportTraceMarkdown({
    algorithm: "Dijkstra",
    trace: dijkstra,
    timeline: buildDijkstraTimeline(dijkstra),
    document,
    detail,
    generatedAt,
  });

/** Lines inside the step log's code block. */
function logEntries(markdown: string): string[] {
  const start = markdown.indexOf("## Step log");
  if (start < 0) return [];
  const body = markdown.slice(markdown.indexOf("```text", start) + 7, markdown.indexOf("```\n", markdown.indexOf("```text", start) + 7));
  return body.split("\n").filter((line) => /^s\d+ /.test(line));
}

describe("exportTraceMarkdown (BMSSP)", () => {
  const full = exportBmssp("full");

  it("has every section, in order", () => {
    const headings = full.split("\n").filter((l) => l.startsWith("## "));
    expect(headings).toEqual([
      "## How to read this file",
      "## Run summary",
      "## Graph",
      "## Final result",
      "## Pseudocode",
      "## Timeline",
      "## Step log",
      "## Reproduce",
    ]);
    expect(full).toContain("bmssp-tracer/trace-export@1");
    expect(full).toContain("generated 2026-01-01T00:00:00.000Z");
    expect(full).toContain("k = 2, t = 1, top level L = 3");
  });

  it("lists the graph and the final distances against the reference", () => {
    expect(full).toContain("A (source): →B 2 [e0], →C 5 [e1]");
    TRACE_NOTE_DISTANCES.forEach((d, v) => {
      const label = "ABCDEFGH"[v] ?? "?";
      expect(full).toMatch(new RegExp(`\\| ${label} \\| ${d} \\| ${d} \\| ✓ \\|`));
    });
  });

  it("includes the listings of every procedure that ran", () => {
    expect(full).toContain("### BMSSP — Algorithm 3");
    expect(full).toContain("### FindPivots — Algorithm 1");
    expect(full).toContain("### BaseCase — Algorithm 2");
    expect(full).toContain("22    return B′ ← min{B′_i, B}");
  });

  it("writes one timeline entry per bar, with inputs, outputs and changes", () => {
    const timeline = buildCallTimeline(bmssp);
    for (const call of timeline.calls) expect(full).toContain(`- [b${call.id}] s${call.firstStep}–s${call.lastStep} · `);
    expect(full).toMatch(/S=\{A\} · B′=∞ · U=\{[A-H, ]+\} · d̂ improved: B ∞→2/);
    expect(full).toMatch(/P=\{[A-H, ]*\} · W=\{[A-H, ]+\}/);
  });

  it("logs every step at full detail, each with its pseudocode line and changes", () => {
    const entries = logEntries(full);
    expect(entries).toHaveLength(bmssp.steps.length);
    expect(entries[0]).toBe("s0 [b1] BMSSP#0 L1: function BMSSP(l, B, S) — BMSSP(l=3, B=∞, |S|=1)");
    expect(full).toContain("    vars l=3, B=∞, S={A}");
    expect(full).toMatch(/ {4}Δd̂ B ∞→2 \(via A\)/);
    expect(full).toMatch(/ {4}edge A→B \(w=2, e0\)/);
    expect(full).toMatch(/ {4}D\(frame #\d+\) size \d+, block cap M=\d+/);
    expect(full).toMatch(/ {4}H\(frame #\d+\) \[/);
    expect(full).toMatch(/ {4}settled\+ \{/);
  });

  it("explains settled versus returned, and flags what a partial BaseCase kept back", () => {
    expect(full).toContain("**Settled is not the same as returned.**");
    expect(full).toContain("| first returned in U |");
    expect(full).toMatch(/kept back \{[A-H, ]+\}: final but not returned in U/);
    expect(full).toMatch(/ {4}kept back \{[A-H, ]+\} — popped \(so d̂ is final\)/);
    expect(full).toMatch(/\| \[b\d+\] (BaseCase|BMSSP) at s\d+ \|/);
  });

  it("gives a BMSSP call's own steps their own bars", () => {
    expect(full).toMatch(/own steps: pull \d+/);
    expect(full).toMatch(/- \[b\d+\] s\d+–s\d+ · pull 1: D\.Pull\(\) → S_i=\{A\}/);
    expect(full).toMatch(/· return: U ← U ∪ \{x ∈ W : d̂\[x\] < B′\} → successful execution/);
  });

  it("logs only operations at that detail, and nothing in the outline", () => {
    const operations = exportBmssp("operations");
    expect(logEntries(operations)).toHaveLength(loggedSteps(bmssp, "operations").length);
    // The loop test and i ← i + 1 stay in, so every Pull is preceded by them.
    expect(operations).toMatch(/BMSSP#0 L8: while/);
    expect(operations).toMatch(/BMSSP#0 L9: i ← i \+ 1/);
    expect(loggedSteps(bmssp, "operations").length).toBeLessThan(bmssp.steps.length);
    const outline = exportBmssp("outline");
    expect(outline).not.toContain("## Step log");
    expect(outline).toContain("no step log");
    expect(outline.length).toBeLessThan(full.length);
  });

  it("ends with a graph file the app can import", () => {
    const json = full.slice(full.indexOf("```json") + 7, full.lastIndexOf("```"));
    expect(parseGraphJson(json).document.topology).toEqual(TRACE_NOTE_GRAPH);
  });

  it("is deterministic for a fixed timestamp", () => {
    expect(exportBmssp("full")).toBe(full);
  });
});

describe("exportTraceMarkdown (Dijkstra)", () => {
  const full = exportDijkstra("full");

  it("explains the heap and logs every step with heap contents", () => {
    expect(full).toContain("# Dijkstra trace export");
    expect(full).toContain("**H** is the binary heap");
    expect(full).toContain("### Dijkstra — Baseline");
    expect(full).not.toContain("### FindPivots");
    expect(full).not.toContain("k = 2");
    expect(logEntries(full)).toHaveLength(dijkstra.steps.length);
    expect(full).toMatch(/ {4}H\(frame #0\) \[A:0\]/);
    expect(full).toContain("[b2] s");
    expect(full).toMatch(/#1 ExtractMin → ⟨A, 0⟩ → 2 edges, 2 improved/);
  });
});

describe("exportFileName", () => {
  it("names the algorithm, size and detail", () => {
    expect(exportFileName({ algorithm: "BMSSP", document, detail: "operations" })).toBe(
      "bmssp-trace-n8-m9-operations.md",
    );
  });
});
