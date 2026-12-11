import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parseGraphJson } from "../graph/io";
import { vertexLabel } from "../graph/labels";
import { runTrace } from "./runTrace";

it("multi-pivot.json: FindPivots keeps 4 of a batch of 8, and later keeps none", () => {
  const graph = parseGraphJson(readFileSync("graphs/multi-pivot.json", "utf8"));
  expect(graph.algorithm).toMatchObject({ k: 2, t: 3 });
  const trace = runTrace(graph.document.topology, { params: { k: 2, t: 3 } });
  expect(trace.correct).toBe(true);

  const completed = trace.frames.flatMap((f) =>
    f.algorithm === "FindPivots" && f.ret?.kind === "pivots" && !f.ret.early
      ? [{ sources: f.args.sources.length, pivots: f.ret.pivots.map(vertexLabel).sort() }]
      : [],
  );
  expect(completed).toEqual([
    { sources: 8, pivots: ["B", "S", "b", "c"] },
    { sources: 4, pivots: [] },
  ]);
});

it("witness-trees.json: dropped sources finish their own subtrees, settled through W without recursion", () => {
  const graph = parseGraphJson(readFileSync("graphs/witness-trees.json", "utf8"));
  expect(graph.algorithm).toMatchObject({ k: 3, t: 3 });
  const { topology } = graph.document;
  const trace = runTrace(topology, { params: { k: 3, t: 3 } });
  expect(trace.correct).toBe(true);
  const id = (label: string) => Array.from({ length: topology.order }, (_, v) => v).find((v) => vertexLabel(v) === label)!;

  const fp = trace.frames.find((f) => f.algorithm === "FindPivots" && f.args.sources.length === 8 && f.ret?.kind === "pivots" && !f.ret.early)!;
  expect(fp.ret?.kind === "pivots" && fp.ret.pivots.map(vertexLabel).sort()).toEqual(["N", "O", "Z"]);
  // U→M, m→n, a→V, W→G: each dropped source's child is reached by the k rounds and never recursed on.
  for (const label of ["M", "n", "V", "G"]) {
    const v = id(label);
    expect(fp.ret?.kind === "pivots" && fp.ret.witnesses).toContain(v);
    expect(trace.frames.some((f) => f.algorithm !== "FindPivots" && f.args.sources.includes(v))).toBe(false);
    const settledAt = trace.steps.find((s) => s.settled.includes(v))!;
    expect([settledAt.frameId, settledAt.line]).toEqual([fp.parent, 22]);
  }
});
