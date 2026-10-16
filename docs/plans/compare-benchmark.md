# Plan: Dijkstra vs BMSSP — side-by-side comparison & benchmark

Goal: animate binary-heap Dijkstra and BMSSP side by side on the same graph, then
measure both across a sweep of graph sizes to see where (if anywhere) BMSSP pulls ahead.

## Decisions

| Topic | Decision |
|-------|----------|
| Baseline | Binary-heap Dijkstra (same `BinaryHeap` as BaseCase). The O(n²) `dijkstra.ts` stays as the independent correctness oracle. |
| Sync modes | Selectable: lockstep by step index · normalized progress · settled-vertex count |
| Metrics | Operation counts (primary) + wall-clock (median of repeated untraced runs) |
| No crossover in range | BMSSP/Dijkstra ratio chart with a log-log trend line and a clearly-labelled *projected* crossover |
| Graph families | Existing generator, sweep n geometrically at fixed m/n |
| k / t in sweeps | Paper-scaled (k = ⌊log^{1/3} n⌋, t = ⌊log^{2/3} n⌋) by default, optional overlay with the studio's fixed k/t |
| Op model | One shared `OpCounts` record both algorithms report into, with per-category breakdown + total |
| Runner | Web Worker inside the app |
| UI | New **Compare** and **Benchmark** screens in the header |
| Dijkstra view | Pseudocode listing + traced steps, matching the debugger |
| Live stats | Running op counters under each canvas with a "who's ahead" badge |
| Charts | Add a library — tentatively **uPlot** (small, fast, real log axes) |

## Operation model

Categories in `core/metrics/OpCounts.ts`:

- `relax` — an edge relaxation was *tested* (`d[u] + w` vs `d[v]`)
- `improve` — a test succeeded and `d[v]` was written
- `compare` — a key/value comparison inside a data structure or a min/max reduction
- `insert` — an item entered a structure (heap insert, D.Insert, each BatchPrepend item)
- `extract` — an item left a structure (ExtractMin, each item returned by Pull)
- `decreaseKey` — an in-place key decrease
- `scan` — other linear work over elements/edges not captured above (e.g. FindPivots'
  tight-forest edge scan, BlockQueue's linear key search). This keeps the counts honest
  about *this implementation*, not just the paper's idealised bounds.

Comparisons are counted inside the structures, so both algorithms pay for them in the same place.

## Phases

1. **OpCounts + counted structures** — counters threaded through `ExecutionContext`,
   `LabelStore`, `BinaryHeap`, `BlockQueue`; per-step snapshot on `TraceStep`; totals on `Trace`;
   `solve()` accepts an `ops` sink. ✅
2. **Traced Dijkstra + listing** — `core/algorithm/heapDijkstra.ts`, `solveDijkstra()` /
   `runDijkstraTrace()`, `"Dijkstra"` in `AlgorithmName`, listing + major lines; tests against the oracle. ✅
3. **Alignment** — `core/compare/alignment.ts`: precomputed monotone index arrays for the
   three sync modes; `positionOf` maps a step on either side back to the scrubber.
   "Settled" is `step.settled` (what the canvas paints); settled mode is a merge walk that
   advances whichever side is behind, so every step of both runs is visited. ✅
4. **Compare screen** — two canvases (shared pan/zoom), two code viewers, shared playback
   with sync-mode selector, live op counters. ✅ `components/compare/`, `hooks/useComparison.ts`
   (alignment, controls, playback), `core/compare/navigation.ts` (operation-granularity
   stepping on the shared scrubber), `view/compareView.ts` (counter strip + "vs" badge).
   Debugger and Compare playback are gated to their own screens.
5. **Bench core + worker** — `core/bench/sweep.ts`, `core/bench/trend.ts`,
   `src/workers/bench.worker.ts`; streaming points, progress, cancel, distance checks. ✅
   - `params.ts`: paper k/t per n; geometric size grids.
   - `sweep.ts`: generator over (n, seed) — graph + adjacency built outside timing; warmup,
     then timed repeats with series interleaved; op counts from the timed runs (must agree
     across repeats); every BMSSP result checked against Dijkstra on the same instance.
   - `aggregate.ts`: medians per (series, n); ratios are *paired* (BMSSP ÷ Dijkstra on the
     same graph, then median), which cancels instance variance.
   - `trend.ts`: log-log least squares; crossover is `measured` (interpolated where the data
     crosses 1), `projected` (fitted line, labelled as extrapolation), `diverging`,
     `always-below` or `insufficient`.
   - Worker + `benchClient.ts`: a fresh worker per run; cancel terminates it immediately.
6. **Benchmark screen** — config form, progress, charts (ops vs n, time vs n, ratio + trend,
   per-category breakdown), CSV/JSON export. ✅ uPlot charts (log axes, direct end labels,
   parity line, measured/projected crossover marker), callouts that say "measured" or
   "extrapolated", a breakdown and a table view; `BenchmarkProvider` keeps a run alive across
   screens. Chart colours validated with the dataviz checker (dark surface, all pairs).
   The sweep now does a global JIT warmup before the first size.
7. **Native engine (C++)** — for n ≥ 10M: port generator, Dijkstra, BMSSP and the op model;
   prove parity with the TS engine on small n; emit the same JSON; import it in the
   Benchmark screen. Above a size threshold: 1 seed × 1 repeat. ✅ `native/` (CMake, C++20,
   WinLibs GCC 16.2, static .exe). Parity: identical graphs, distances and every op count vs
   the TS engine on 48 small instances and at 20k–262k with paper k/t;
   `native/test/parity.test.ts` runs in `npm test` when the binary exists. Benchmark screen
   imports its JSON. 8–30× faster than the JS engine, ~0.7 GB peak at 4M (JS: ~5.7 GB).

## Expectations

*Written before measuring:* with paper-scaled parameters k stays around 2–3 even at
n = 10⁶, so BMSSP was expected to trail on total work within feasible n. That held only
while `BlockQueue` was not the Lemma 3.3 structure — see the findings below: once it was,
the measured op-count crossover landed inside the feasible range (≈ 703k vertices).

## Findings from the phase-2 probe (m = 3n, paper-scaled k/t)

Four problems surfaced; the first three are **fixed**:

1. ✅ **Untraced runs paid for tracing.** `emit` focus arguments copied whole vertex sets even
   under `NullTracer` (headless Dijkstra was quadratic: 3.2 s at n = 16k). Focus now takes live
   collections that only `RecordingTracer` copies; costly locals (`K`, `F`, `treeSizes`) are thunks.
   Verified step-for-step identical traces on 91 instances.
2. ✅ **FindPivots scanned all of E per call** to build F. It now inspects only edges out of W.
3. ✅ **BMSSP returned wrong distances on most graphs above ~1k vertices (pre-existing).** With
   numeric bounds, a Pull whose next-smallest value tied the pulled ones returned separator
   B_i equal to them; the child settled nothing below B_i and line 21 re-queued only
   [B′_i, B_i) = ∅, so those vertices were silently lost. Smallest repro: n = 10, m = 12,
   seed 62, k = 2, t = 1. Fixed by implementing **Assumption 2.1** properly: every rank and
   bound is a `PathKey` ⟨length, hops, vertex⟩ (`core/graph/pathKey.ts`); relaxation compares
   ⟨length, hops, predecessor⟩. Hops make it safe with zero-weight edges. Golden traces
   re-captured; regression tests added (repro, n = 2000, zero/equal weights).
   Stress check: 0 / 4 800 small instances and 0 mismatches up to n = 64k.

### Op counts after the fixes (BMSSP now does the work it was skipping)

| n | Dijkstra ops | BMSSP ops | ratio |
|---|---|---|---|
| 1 000 | 21k | 97k | 4.6× |
| 4 000 | 101k | 887k | 8.8× |
| 16 000 | 468k | 18.1M | 38.7× |
| 64 000 | 2.1M | 278M | 131× |
| 256 000 | 9.5M | 3.19B | 335× |

At n = 16k, **99% of BMSSP's operations are inside `BlockQueue`**: 9.5M comparisons (every
`insert` re-sorts its block, O(M log M)) and 8.3M scans (`removeKey` is a linear search over D).
BMSSP's own work — relaxations plus its scans — is ≈ 0.23M, *below* Dijkstra's 0.47M total.

4. ✅ **`BlockQueue` is now the Lemma 3.3 structure.** Unsorted blocks with median splits
   (quickselect, `core/structures/select.ts`), binary search over D1 bounds, a key → (block,
   slot) index for O(1) deletes, recursive median chunking for large batch prepends, and a
   linear-selection `pull` whose separator comes from the unchosen candidates and the first
   untouched block of each zone. Pull no longer sorts its output, so S_i iteration order
   changed: on 90 instances every frame's arguments and results are identical as sets
   (17 differ only in step count, from relaxation order); golden digests re-captured.
   Verified against a sorted-array model under random operations.

   | per call (n = 16k) | before | after |
   |---|---|---|
   | `insert` | ~752 ops | ~10 ops |
   | `pull` | ~4,535 ops | ~264 ops |

### Op counts after the Lemma 3.3 queue (m = 3n, paper-scaled k/t, seed 1)

| n | Dijkstra ops | BMSSP ops | ratio | wall clock (D / B) |
|---|---|---|---|---|
| 1 000 | 21k | 52k | 2.5× | 7 / 21 ms |
| 4 000 | 101k | 199k | 2.0× | 16 / 50 ms |
| 16 000 | 468k | 720k | 1.5× | 41 / 126 ms |
| 64 000 | 2.13M | 2.94M | 1.4× | 226 / 498 ms |
| 256 000 | 9.55M | 9.89M | 1.04× | 1.4 / 1.9 s |
| 1 048 576 | 43.4M | **40.6M** | **0.94×** | 8.5 / 9.5 s |

**First measured crossover in total operations between n = 256k and 1M** for this family;
wall clock has not crossed yet at 1M (1.12×). Both verified correct at 256k and 1M. These
are single-seed probes — phase 5's sweep (multiple seeds, medians) is what should be trusted.

### First full sweep (phase 5 core, Node, 2026-10-16)

m = 3n, weights 1–24, paper-scaled k/t, 3 seeds per size, 1 warmup + 3 timed repeats,
paired medians. All 99 BMSSP runs correct. 407 s total.

| n | ops ratio | time ratio |
|---|---|---|
| 1 024 | 2.34 | 7.89* |
| 2 048 | 2.11 | 3.56 |
| 4 096 | 2.02 | 3.24 |
| 8 192 | 1.83 | 2.65 |
| 16 384 | 1.51 | 2.25 |
| 32 768 | 1.62 | 2.21 |
| 65 536 | 1.36 | 1.89 |
| 131 072 | 1.15 | 1.50 |
| 262 144 | 1.05 | 1.33 |
| 524 288 | 1.05 | 1.50 |
| 1 048 576 | **0.94** | 1.28 |

\* The first size runs while the JIT is still cold; one warmup is not enough there.

- **Operations: measured crossover ≈ 703k vertices** (interpolated between 524k and 1M).
  Fit slope −0.136 per ln n, r² = 0.975.
- **Wall clock: projected crossover ≈ 1.46M vertices** — an extrapolation just past the
  measured range (slope −0.217, r² = 0.86, noisier).

### Native engine, single runs at large n (m = 3n, seed 1, 1 timed run each)

| n | Dijkstra ops | BMSSP ops | ops ratio | Dijkstra time | BMSSP time | time ratio |
|---|---|---|---|---|---|---|
| 1 048 576 | 43.4M | 40.6M | 0.94 | 1.0 s | 1.4 s | 1.43 |
| 4 194 304 | 190M | 181M | 0.95 | 5.7 s | 7.5 s | 1.32 |
| 8 388 608 | 397M | 328M | **0.82** | 13.2 s | 16.1 s | 1.22 |
| 16 777 216 | 828M | 653M | **0.79** | 34.7 / 60.4 s | 66.6 / 67.5 s | 1.92 / 1.12 |
| 33 554 432 | 1.72B | 1.48B | **0.86** | 126.9 s | 155.4 s | 1.22 |

- **Operations:** BMSSP does 14–21% less work than binary-heap Dijkstra from 8M up. All runs
  verified correct (identical distances).
- **Wall clock:** BMSSP stays slower natively (1.1–1.4× at most sizes). The 0.80× "win" the JS
  engine showed at 4M was garbage collection slowing Dijkstra, not the algorithm.
- **Timing noise at this scale is large:** the two 16M runs (same graph, identical op counts)
  differ by 1.7× for Dijkstra — the first overlapped other heavy jobs. Single-run times at
  10M+ need repeats before any conclusion; op counts are exact.

### Native sweep with repeats (2 graphs × 3 interleaved timed runs per size, quiet machine)

`docs/benchmarks/native-1m-33m.json` — import it on the Benchmark screen. All runs correct.

| n | Dijkstra (median) | BMSSP (median) | ops ratio | time ratio (per graph) |
|---|---|---|---|---|
| 1 048 576 | 1.1 s | 1.8 s | 0.938 | 1.61 (1.80, 1.42) |
| 2 097 152 | 2.5 s | 3.0 s | 0.894 | 1.19 (1.15, 1.23) |
| 4 194 304 | 5.8 s | 8.7 s | 0.955 | 1.51 (1.30, 1.72) |
| 8 388 608 | 14.5 s | 13.9 s | 0.821 | 0.97 (0.94, 0.99) |
| 16 777 216 | 23.4 s | 23.9 s | 0.791 | 1.00 (0.90, 1.09) |
| 33 554 432 | 49.1 s | 42.6 s | 0.856 | 0.88 (0.78, 0.98) |

- **Wall clock: measured crossover ≈ 7.9M vertices** (fit slope −0.165 per ln n, r² = 0.74).
  BMSSP is at parity or ahead from 8M up, ≈ 12% faster at 33.5M.
- **Operations:** below Dijkstra at every size here (always-below); the browser sweep measured
  the op crossover at ≈ 703k.
- The earlier single runs at 16M (BMSSP 66 s) were slowed ~2–4× by overlapping jobs; on a
  quiet machine both algorithms run about twice as fast and the ratio is near 1. Interleaving
  the two algorithms within each repeat keeps the *ratio* usable even when absolute times
  drift (16M graph 2 ran ~1.7× slower than graph 1 for both).
