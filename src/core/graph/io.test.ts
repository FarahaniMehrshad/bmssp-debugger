import { describe, expect, it } from "vitest";
import { createInitialWorkspace } from "../../state/workspaceSlice";
import { documentToJson, GRAPH_FORMAT, parseGraphJson } from "./io";
import type { GraphDocument } from "./types";

const tiny: GraphDocument = {
  topology: {
    order: 3,
    source: 0,
    edges: [
      { u: 0, v: 1, w: 4 },
      { u: 1, v: 2, w: 6 },
    ],
  },
  positions: [
    { x: 10, y: 20 },
    { x: 30, y: 40 },
    { x: 50, y: 60 },
  ],
};

describe("graph io", () => {
  it("round-trips through JSON with generation and algorithm metadata", () => {
    const workspace = createInitialWorkspace();
    const text = documentToJson(workspace.document, {
      generation: workspace.generation,
      algorithm: workspace.algorithm,
    });
    const imported = parseGraphJson(text);
    expect(imported.document.topology).toEqual(workspace.document.topology);
    expect(imported.document.positions).toEqual(workspace.document.positions);
    expect(imported.generation?.seed).toBe(workspace.generation.seed);
    expect(imported.algorithm).toEqual({ ...workspace.algorithm, l: null });
    expect(text).not.toContain('"l"');
  });

  it("round-trips a fixed top level and treats a missing l as automatic", () => {
    const workspace = createInitialWorkspace();
    const fixed = documentToJson(workspace.document, {
      generation: workspace.generation,
      algorithm: { ...workspace.algorithm, l: 2 },
    });
    expect(parseGraphJson(fixed).algorithm?.l).toBe(2);

    const automatic = documentToJson(workspace.document, {
      generation: workspace.generation,
      algorithm: { ...workspace.algorithm, l: null },
    });
    expect(parseGraphJson(automatic).algorithm?.l).toBeNull();
    expect(() =>
      parseGraphJson(automatic.replace('"t": 2', '"t": 2, "l": 0')),
    ).toThrow("bad algorithm.l");
  });

  it("re-layouts when positions are omitted from the file", () => {
    const text = JSON.stringify({
      format: GRAPH_FORMAT,
      topology: tiny.topology,
    });
    const imported = parseGraphJson(text);
    expect(imported.document.topology).toEqual(tiny.topology);
    expect(imported.document.positions).toHaveLength(3);
    expect(imported.document.positions).not.toEqual(tiny.positions);
  });

  it("rejects malformed files with a readable message", () => {
    expect(() => parseGraphJson("{")).toThrow("not a JSON file");
    expect(() =>
      parseGraphJson(
        documentToJson(tiny).replace("bmssp-tracer/graph@1", "bmssp-tracer/graph@0"),
      ),
    ).toThrow("unknown format");
    expect(() => parseGraphJson(JSON.stringify({ format: "bmssp-tracer/graph@1", topology: { order: 2, source: 2, edges: [] } }))).toThrow(
      "source must be",
    );
  });
});