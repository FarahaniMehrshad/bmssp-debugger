import { describe, expect, it } from "vitest";
import { DEFAULT_GENERATION_PARAMS, generateTopology } from "../graph/generate";
import { TRACE_NOTE_GRAPH } from "../testing/fixtures";
import { runTrace } from "./runTrace";

/**
 * Golden values locking in the *exact* trace this engine emits.
 *
 * They were captured after verifying step-for-step equality with the original
 * single-file implementation across 60 randomised configurations — same step
 * count, same lines, same notes, same D and H contents, same call tree. Their
 * job is to make any future behavioural change (notably the planned parallel
 * executor) show up as a deliberate decision rather than a silent drift.
 *
 * If one of these fails, the algorithm's observable behaviour changed. Confirm
 * that was intended, then re-capture.
 *
 * Re-captured once, deliberately, when bounds became Assumption 2.1 path keys
 * ⟨length, hops, vertex⟩: with plain numeric bounds a Pull whose separator
 * tied the pulled values silently dropped vertices (see the BlockQueue and
 * runTrace regression tests).
 *
 * Re-captured again when BlockQueue became the Lemma 3.3 structure: Pull no
 * longer sorts what it returns, so S_i is iterated in a different order. Every
 * frame's arguments and results are unchanged as sets; only digests moved.
 *
 * Re-captured a third time when line 22's note changed from "(+n from W)",
 * which counted every witness below B′, to "(+n new from W)", which counts
 * only the witnesses that line actually adds to U. Checked before
 * re-capturing: with that parenthetical masked, every step's line, note,
 * distances and settled set hash identically before and after.
 */
function digest(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) hash = ((hash * 33) ^ input.charCodeAt(i)) >>> 0;
  return hash.toString(16).padStart(8, "0");
}

const traceDigest = (steps: readonly { algorithm: string; line: number; note: string }[]): string =>
  digest(steps.map((s) => `${s.algorithm}:${s.line}:${s.note}`).join("|"));

describe("trace characterization", () => {
  it("matches the golden trace for the 8-vertex note graph (k=2, t=1)", () => {
    const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
    expect({
      steps: trace.steps.length,
      frames: trace.frames.length,
      digest: traceDigest(trace.steps),
    }).toEqual({ steps: 409, frames: 18, digest: "7f656246" });
  });

  it("matches the golden trace for the default instance (n=24, k=3, t=2)", () => {
    const trace = runTrace(generateTopology(DEFAULT_GENERATION_PARAMS), { params: { k: 3, t: 2 } });
    expect({
      steps: trace.steps.length,
      frames: trace.frames.length,
      digest: traceDigest(trace.steps),
    }).toEqual({ steps: 1117, frames: 36, digest: "3e775d64" });
  });

  it("matches the golden trace for a deep, sparse instance (k=1, t=1)", () => {
    const trace = runTrace(
      generateTopology({ ...DEFAULT_GENERATION_PARAMS, order: 18, size: 12, seed: 12, sparsity: 0.2 }),
      { params: { k: 1, t: 1 } },
    );
    expect({
      steps: trace.steps.length,
      frames: trace.frames.length,
      digest: traceDigest(trace.steps),
    }).toEqual({ steps: 1551, frames: 76, digest: "fd482ed2" });
  });

  it("generates the same topology for a given seed", () => {
    const a = generateTopology({ ...DEFAULT_GENERATION_PARAMS, seed: 7 });
    const b = generateTopology({ ...DEFAULT_GENERATION_PARAMS, seed: 7 });
    expect(a.edges).toEqual(b.edges);
    expect(a.edges.slice(0, 3)).toEqual([
      { u: 0, v: 7, w: 4 },
      { u: 7, v: 5, w: 7 },
      { u: 7, v: 23, w: 19 },
    ]);
  });
});
