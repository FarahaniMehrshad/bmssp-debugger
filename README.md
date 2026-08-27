# BMSSP Tracer

Interactive graph studio and step debugger for the **bounded multi-source shortest path** algorithm of Duan, Mao, Mao, Shu and Yin — *Breaking the Sorting Barrier for Directed SSSP* ([arXiv:2504.17033](https://arxiv.org/abs/2504.17033)).

Build a directed graph, run BMSSP, and walk the paper’s Algorithms 1–3 line by line while the canvas, pseudocode, and data structures stay in sync.

![Graph studio](docs/screenshots/01-graph-studio.png)

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run build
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

## Typical workflow

1. In **Graph studio**, generate (or hand-edit) an instance and set `k` / `t`.
2. Click **Run trace** / **Open debugger**.
3. Use **step into** to descend into FindPivots or BaseCase, or scrub to a step of interest.
4. Watch the canvas, the highlighted listing, and the inspector tabs together.
5. Click frames in **Call stack** to jump around the recursion.

## Project layout (for contributors)

```
src/
  core/          pure TypeScript — graph, structures, BMSSP, trace, listings
  view/          step → view-model builders (no JSX)
  state/         reducers and context
  hooks/         playback, canvas gestures, selectors
  components/    presentational UI
```

`core/` has no React dependency. Traces are immutable event logs; forward and backward stepping are the same index arithmetic over that log.
