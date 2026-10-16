import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { solve, solveDijkstra } from "../../src/core/algorithm/runTrace";
import { DEFAULT_GENERATION_PARAMS, generateTopology } from "../../src/core/graph/generate";
import { createOpCounts } from "../../src/core/metrics/OpCounts";
import { paperParameters } from "../../src/core/bench/params";

/**
 * The native engine (native/, `npm run native:build`) is trusted only because
 * it reproduces this engine exactly: same generated graph, same distances and
 * the same count in every op category. Skipped when the binary is not built.
 */
const exe = ["bmssp-bench.exe", "bmssp-bench"]
  .map((name) => resolve(__dirname, "../build", name))
  .find((path) => existsSync(path));

interface NativeParity {
  readonly m: number;
  readonly dijkstra: { readonly ops: unknown; readonly dist: (number | null)[] };
  readonly bmssp: { readonly ops: unknown; readonly dist: (number | null)[] };
}

function compare(n: number, m: number, seed: number, k: number, t: number, weightMin: number, weightMax: number) {
  const topology = generateTopology({ ...DEFAULT_GENERATION_PARAMS, order: n, size: m, seed, weightMin, weightMax, source: 0 });
  const dijkstraOps = createOpCounts();
  const bmsspOps = createOpCounts();
  const dijkstra = solveDijkstra(topology, { ops: dijkstraOps });
  const bmssp = solve(topology, { params: { k, t }, ops: bmsspOps });
  const args = ["parity", "--n", n, "--m", m, "--seed", seed, "--k", k, "--t", t, "--weight-min", weightMin, "--weight-max", weightMax];
  const native = JSON.parse(
    execFileSync(exe as string, args.map(String), { encoding: "utf8", maxBuffer: 1 << 28 }),
  ) as NativeParity;
  const finite = (xs: readonly number[]) => xs.map((x) => (Number.isFinite(x) ? x : null));

  expect(native.m).toBe(topology.edges.length);
  expect(native.dijkstra.ops).toEqual(dijkstraOps);
  expect(native.bmssp.ops).toEqual(bmsspOps);
  expect(native.dijkstra.dist).toEqual(finite(dijkstra));
  expect(native.bmssp.dist).toEqual(finite(bmssp));
}

describe.skipIf(!exe)("native engine parity", () => {
  it("matches graphs, distances and every op count on small instances", () => {
    for (let seed = 1; seed <= 8; seed++) {
      for (const [k, t] of [[2, 1], [3, 2], [1, 1]]) {
        const n = 12 + seed * 9;
        compare(n, 3 * n, seed, k, t, seed % 4 === 0 ? 0 : 1, seed % 3 === 0 ? 2 : 24);
      }
    }
  });

  it("matches on a larger instance with paper parameters, where queue blocks split", () => {
    const n = 20_000;
    const { k, t } = paperParameters(n);
    compare(n, 3 * n, 7, k, t, 1, 24);
  });
});
