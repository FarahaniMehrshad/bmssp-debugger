# BMSSP Tracer

Interactive graph studio and step debugger for the **bounded multi-source shortest path** algorithm of Duan, Mao, Mao, Shu and Yin — *Breaking the Sorting Barrier for Directed SSSP* ([arXiv:2504.17033](https://arxiv.org/abs/2504.17033)).

Build a directed graph, run BMSSP, and walk the paper’s Algorithms 1–3 line by line while the canvas, pseudocode, and data structures stay in sync. Then race it against binary-heap Dijkstra step by step, and measure both across graph sizes — in the browser, or with a native C++ engine up to tens of millions of vertices — to see where BMSSP’s asymptotic edge actually shows up.

![Graph studio](docs/screenshots/01-graph-studio.png)

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run build
npm run native:build   # optional: the C++ engine for 10M+ vertices (see native/README.md)
```

## Core features

### Graph studio

Generate a reachable digraph, then edit it by hand. The canvas and the edge-weight table stay linked; every edit recomputes the trace automatically.

- **Generate** — set `n`, `m`, weight range, sparsity / chain bias, and a seed
- **Algorithm knobs** — choose `k` and `t` for the BMSSP recursion
- **Edit tools** — Move, + Node, + Edge, Delete, Source
- **Edge weights** — tweak or remove individual edges from the side panel
- **Re-layout** — reshuffle vertex positions without changing the topology

### Step debugger

Open the Debugger screen (or click **Run trace**) to replay a frozen execution log of BMSSP / FindPivots / BaseCase.

![Debugger overview](docs/screenshots/02-debugger-overview.png)

- **Paper pseudocode** — tabs for BMSSP, FindPivots, and BaseCase
- **Live values on the current line** — symbols show concrete numbers and sets as the step runs
- **Playback** — restart, step back, play / pause, step, step into / over / out, jump to end
- **Scrubber** — drag to any of the (often thousands of) recorded steps
- **Granularity** — step by *Operations* or by *Lines*

![Stepping with live values](docs/screenshots/03-debugger-stepping.png)

### Live graph highlights

While you step, the shared canvas paints algorithm sets from the paper’s notation:

| Colour | Meaning |
|--------|---------|
| Green | complete set `U` |
| Amber | pivots `P` |
| Magenta | witnesses `W` |
| Cyan | frontier `S` |
| Hollow | vertices currently in structure `D` |

Distances `d̂[·]` appear on vertices; the edge being relaxed is called out. Zoom, pan, and reset view controls sit on the canvas.

### State inspector

Four tabs mirror the structures the paper defines:

**Variables** — locals of the active frame (`l`, `B`, `S`, `U₀`, `w_uv`, …).

**Heap H** — BaseCase’s binary heap in array order (min at the root).

![Heap H](docs/screenshots/04-heap-inspector.png)

**Structure D** — Lemma 3.3’s bounded batch queue, split into zone `D₀` (batch-prepended) and zone `D₁` (inserted blocks with upper bounds).

![Structure D](docs/screenshots/06-structure-d.png)

**Call stack** — the full recursion tree of BMSSP / FindPivots / BaseCase. Click a frame to jump to its first step.

![Call stack](docs/screenshots/05-call-stack.png)

### Dijkstra cross-check

Every regenerated instance is compared against a classical Dijkstra oracle. The status bar shows:

- **matches Dijkstra ✓** when distances agree
- **mismatch ✗** if they diverge
- **trace truncated** if the run was cut short

![Completed run](docs/screenshots/07-completed-run.png)

### Compare: Dijkstra vs BMSSP

The **Compare** screen animates binary-heap Dijkstra and BMSSP on the studio graph under one scrubber.

- **Two panes** — each with its own canvas (pan and zoom move together), the live listing of the running procedure, and op counters with a “±N vs the other” badge
- **Sync modes** — *By settled* holds both runs at the same number of settled vertices; *By progress* keeps them at the same fraction of their run; *Lockstep* advances both by one step
- **Shared playback** — play, step by operation or by line, scrub

### Benchmark

The **Benchmark** screen sweeps graph sizes in a Web Worker and charts where — or whether — BMSSP overtakes Dijkstra.

- **Sweep** — power-of-two size range, edges per vertex, graphs per size (seeds), warmup and timed repeats; BMSSP uses the paper’s k = ⌊log^{1/3} n⌋, t = ⌊log^{2/3} n⌋, optionally alongside the studio’s k and t
- **Charts** — total operations and wall-clock time per size, and BMSSP ÷ Dijkstra for each with a fitted log-log trend
- **Crossover callouts** — labelled *measured* when the data crosses parity, *extrapolated* when only the trend does
- **Where the work goes** — per-category op breakdown, plus a full results table
- **Results files** — export CSV or JSON; import JSON from an earlier run or from the native engine

Operations are counted in one shared model — relaxations tested and applied, key comparisons, structure inserts, extracts and decrease-keys, and other linear scans — charged inside the data structures so both algorithms pay in the same place. Op counts are exact and machine-independent; wall-clock times are medians of interleaved runs.

### Native engine (10M+ vertices)

`native/` is a C++20 port of the benchmark path: the graph generator, binary-heap Dijkstra, BMSSP and the op-count model. For the same parameters it builds the same graph and reproduces the TypeScript engine’s distances and **every op count exactly** — `native/test/parity.test.ts` checks this on each `npm test` once the binary is built. It is 8–30× faster and uses about a tenth of the memory. Its `sweep` command writes the same JSON the Benchmark screen imports. See [native/README.md](native/README.md).

### Correctness notes

- **Ties (Assumption 2.1).** Bounds, separators and structure order use path keys ⟨length, hops, vertex⟩, and relaxation compares ⟨length, hops, predecessor⟩. With plain numeric bounds, a Pull whose separator tied the pulled values dropped vertices; with integer weights that made most graphs above ~1k vertices come out wrong.
- **Structure D (Lemma 3.3).** `BlockQueue` keeps blocks unsorted, splits at the median by linear selection, finds blocks by binary search over their bounds, deletes in O(1) through a key index, and pulls by selection rather than sorting.

### Results so far

Random reachable digraphs with m = 3n and integer weights 1–24; BMSSP with the paper’s k and t. Full data: [docs/benchmarks/native-1m-33m.json](docs/benchmarks/native-1m-33m.json) (import it on the Benchmark screen) and [docs/plans/compare-benchmark.md](docs/plans/compare-benchmark.md).

| n | BMSSP ÷ Dijkstra, operations | BMSSP ÷ Dijkstra, wall clock |
|---|---|---|
| 1k (browser) | 2.34 | — |
| 131k (browser) | 1.15 | — |
| 1M | 0.94 | 1.61 |
| 4M | 0.96 | 1.51 |
| 8M | 0.82 | **0.97** |
| 16M | 0.79 | **1.00** |
| 33.5M | 0.86 | **0.88** |

- **Operations:** BMSSP does less total work than binary-heap Dijkstra from ≈ 703k vertices (measured in the browser sweep), and 14–21% less from 8M up.
- **Wall clock (native, 2 graphs × 3 interleaved runs per size):** the ratio crosses parity at ≈ 7.9M vertices; at 33.5M BMSSP is ≈ 12% faster. Per-graph ratios vary (0.78 and 0.98 at 33.5M), so this is a modest edge rather than a decisive one.
- These describe *this* implementation on *this* graph family — a different density or weight range moves the curves.

## Typical workflow

1. In **Graph studio**, generate (or hand-edit) an instance and set `k` / `t`.
2. Click **Run trace** / **Open debugger**.
3. Use **step into** to descend into FindPivots or BaseCase, or scrub to a step of interest.
4. Watch the canvas, the highlighted listing, and the inspector tabs together.
5. Click frames in **Call stack** to jump around the recursion.
6. Open **Compare** to watch Dijkstra and BMSSP side by side, then **Benchmark** to measure them across sizes.

## Project layout (for contributors)

```
src/
  core/          pure TypeScript — graph, structures, BMSSP, Dijkstra, trace, listings
    compare/     aligning two traces on one scrubber
    bench/       sweep generator, aggregation, crossover trend, import/export
    metrics/     the shared operation-count model
  view/          step → view-model builders (no JSX)
  state/         reducers and context
  hooks/         playback, canvas gestures, selectors
  components/    presentational UI
  workers/       the benchmark Web Worker
native/          C++ benchmark engine, parity test
docs/plans/      design notes and measured results for the compare/benchmark work
```

`core/` has no React dependency. Traces are immutable event logs; forward and backward stepping are the same index arithmetic over that log.
