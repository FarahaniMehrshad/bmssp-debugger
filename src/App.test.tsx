import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import App from "./App";
import { StructurePanel } from "./components/calltrace/StructurePanel";
import { AppShell } from "./components/layout/AppShell";
import { runTrace } from "./core/algorithm/runTrace";
import { DEFAULT_SWEEP_CONFIG, runSweep, type SweepPoint } from "./core/bench/sweep";
import { TRACE_NOTE_GRAPH } from "./core/testing/fixtures";
import { AppProvider } from "./state/AppProvider";
import { initialBenchmarkState } from "./state/benchmarkSlice";
import { buildCallTimeline } from "./view/callTraceView";
import { structurePairs } from "./view/structureSnapshots";

/**
 * Smoke tests over the whole tree. These catch the wiring mistakes a refactor
 * of this size can plausibly introduce — a missing provider, a context read
 * from the wrong side, a view-model that throws on the initial step.
 */
/** Strips tags so assertions read against visible text, not markup structure. */
const visibleText = (markup: string): string =>
  markup
    .replace(/<[^>]*>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

describe("<App />", () => {
  const markup = renderToStaticMarkup(<App />);

  it("renders the studio screen by default", () => {
    expect(markup).toContain("BMSSP Tracer");
    expect(markup).toContain("Graph studio");
    expect(markup).toContain("Generate");
    expect(markup).toContain("Graph file");
    expect(markup).toContain("Export JSON");
    expect(markup).toContain("Edge weights");
  });

  it("draws the generated instance", () => {
    expect(markup).toContain("<svg");
    expect(markup).toContain("arrow-active");
    // One halo plus one body circle per vertex, 24 vertices by default.
    expect(markup.match(/<circle/g)?.length ?? 0).toBeGreaterThanOrEqual(48);
  });

  it("reports the Dijkstra cross-check in the status bar", () => {
    expect(markup).toContain("matches Dijkstra");
  });

  it("keeps debugger chrome off the studio screen", () => {
    expect(markup).not.toContain("Structure D");
    expect(markup).not.toContain("Step into call");
  });
});

describe("<AppShell /> on the debugger screen", () => {
  const markup = renderToStaticMarkup(
    <AppProvider initialSession={{ screen: "debugger" }}>
      <AppShell />
    </AppProvider>,
  );

  it("renders the listing for the executing procedure", () => {
    const text = visibleText(markup);
    expect(text).toContain("Algorithm 3 · Bounded Multi-Source Shortest Path");
    expect(text).toContain("D.BatchPrepend");
    // The executing line carries inline value chips: l=3, B=∞, S={A}.
    expect(text).toContain("function BMSSP(l3, B∞, S{A})");
    // Lines that are not executing stay bare.
    expect(text).toContain("if l = 0 then");
  });

  it("renders the inspector and the transport controls", () => {
    expect(markup).toContain("Variables");
    expect(markup).toContain("Structure D");
    expect(markup).toContain("Call stack");
    expect(markup).toContain("Step into call");
  });

  it("highlights exactly one line as executing", () => {
    expect(markup.match(/aria-current="step"/g)).toHaveLength(1);
  });

  it("shows the step counter and the explanatory note", () => {
    expect(markup).toContain("1 / ");
    expect(markup).toContain("BMSSP(l=");
  });
});

describe("session overrides", () => {
  it("opens the inspector on the tab it was given", () => {
    const text = visibleText(
      renderToStaticMarkup(
        <AppProvider initialSession={{ screen: "debugger", inspectorTab: "stack" }}>
          <AppShell />
        </AppProvider>,
      ),
    );
    expect(text).toContain("BMSSP(l=2");
    expect(text).toContain("FindPivots(B=");
    expect(text).toContain("B′=");
  });

  it("honours a pinned listing over the executing one", () => {
    const text = visibleText(
      renderToStaticMarkup(
        <AppProvider initialSession={{ screen: "debugger", pinnedListing: "BaseCase" }}>
          <AppShell />
        </AppProvider>,
      ),
    );
    expect(text).toContain("mini-Dijkstra from the singleton x");
    expect(text).toContain("not on stack");
  });
});

describe("<AppShell /> on the Dijkstra screen", () => {
  const markup = renderToStaticMarkup(
    <AppProvider initialSession={{ screen: "dijkstra" }}>
      <AppShell />
    </AppProvider>,
  );
  const text = visibleText(markup);

  it("renders the Dijkstra listing and heap inspector", () => {
    expect(text).toContain("Baseline · binary-heap Dijkstra");
    expect(text).toContain("function Dijkstra(s");
    expect(text).toContain("Heap H");
    expect(text).not.toContain("Structure D");
    expect(text).not.toContain("FindPivots");
  });

  it("uses the same transport as the BMSSP debugger", () => {
    expect(markup).toContain("Step into call");
    expect(markup).toContain('aria-label="Step position"');
    expect(markup.match(/aria-current="step"/g)).toHaveLength(1);
  });
});

describe("<AppShell /> on the trace screen, showing BMSSP", () => {
  const markup = renderToStaticMarkup(
    <AppProvider initialSession={{ screen: "trace" }}>
      <AppShell />
    </AppProvider>,
  );
  const text = visibleText(markup);

  it("draws the flame chart rows, legend and the top-level bar", () => {
    expect(text).toContain("Call timeline");
    for (const label of ["l=3", "l=0", "base", "all"]) expect(text).toContain(label);
    for (const label of ["BMSSP", "FindPivots", "BaseCase", "while loop", "partial"]) {
      expect(text).toContain(label);
    }
    expect(text).toMatch(/BMSSP\(l=\d+, B=∞, \|S\|=1\) → B′=/);
    expect(markup).toContain('role="treeitem"');
  });

  it("adds a settle track that compares the settle order with Dijkstra's", () => {
    expect(text).toContain("settle");
    expect(text).toMatch(/settle order: first \d+ as Dijkstra · \d+ out of order/);
    expect(text).toContain("▲ settled ahead of a closer vertex");
    expect(markup).toMatch(/data-step="\d+"/);
  });

  it("offers the LLM export with its detail levels", () => {
    expect(text).toContain("Export for LLM");
    expect(text).toMatch(/Operations \(\d+ steps\)/);
    expect(text).toMatch(/Every line \(\d+ steps\)/);
  });

  it("shows the selected call's graph and data structures before and after", () => {
    expect(text).toContain("Before call");
    expect(text).toContain("After return");
    expect(text).toContain("Data structures");
    // Step 0 is the root's first line: no D exists yet.
    expect(text).toContain("no D or heap in scope for this bar");
  });

  it("lists a BaseCase's enclosing D and its own heap, each before and after", () => {
    const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
    const call = buildCallTimeline(trace).calls.find(
      (c) => c.kind === "frame" && trace.frames[c.frameId]?.algorithm === "BaseCase",
    );
    const panel = visibleText(renderToStaticMarkup(<StructurePanel pairs={structurePairs(trace, call ?? null)} />));
    // An l=0 call keeps no D, so the D in scope is its l=1 ancestor's.
    expect(panel).toMatch(/D of BMSSP#\d+ \(l=1\)enclosing/);
    expect(panel).toMatch(/H of BaseCase#\d+this call's own/);
    expect(panel.match(/Befores\d+ · /g)).toHaveLength(2);
    expect(panel.match(/Afters\d+ · \w+ L\d+\+\d+ −\d+/g)).toHaveLength(2);
    expect(text).toContain("Open in debugger");
    expect(markup.match(/<svg/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });

  it("keeps the playback bar off the screen", () => {
    expect(text).not.toContain("Step into call");
  });

  it("is one header tab, with a BMSSP / Dijkstra switch set to BMSSP", () => {
    expect(markup).toMatch(/aria-selected="true"[^>]*>Trace</);
    expect(markup).not.toContain(">Call trace<");
    expect(markup).not.toContain(">Dijkstra trace<");
    expect(markup).toContain('aria-label="Traced algorithm"');
    expect(markup).toMatch(/aria-selected="true"[^>]*>BMSSP</);
    expect(markup).toMatch(/aria-selected="false"[^>]*>Dijkstra</);
  });
});

describe("<AppShell /> on the trace screen, switched to Dijkstra", () => {
  const markup = renderToStaticMarkup(
    <AppProvider initialSession={{ screen: "trace", traceAlgorithm: "Dijkstra" }}>
      <AppShell />
    </AppProvider>,
  );
  const text = visibleText(markup);

  it("draws the run, iteration and edge rows with their legend", () => {
    expect(markup).toMatch(/aria-selected="true"[^>]*>Dijkstra</);
    expect(text).not.toContain("Call timeline");
    expect(text).toContain("Dijkstra timeline");
    for (const label of ["run", "iter", "edge", "ExtractMin iteration", "edge → DecreaseKey"]) {
      expect(text).toContain(label);
    }
    expect(text).toMatch(/Dijkstra\(s=A\) → \d+ settled/);
    expect(text).toContain("Before");
    expect(text).toContain("Open in debugger");
    expect(text).not.toContain("Step into call");
  });
});

describe("<AppShell /> on the compare screen", () => {
  const render = (session: Parameters<typeof AppProvider>[0]["initialSession"]) =>
    renderToStaticMarkup(
      <AppProvider initialSession={{ screen: "compare", ...session }}>
        <AppShell />
      </AppProvider>,
    );
  const markup = render({});
  const text = visibleText(markup);

  it("draws the instance once per algorithm with both listings", () => {
    expect(markup.match(/<svg/g)?.length).toBe(2);
    expect(text).toContain("Baseline · binary-heap Dijkstra");
    expect(text).toContain("Algorithm 3 · Bounded Multi-Source Shortest Path");
  });

  it("starts both runs at their first step with zeroed counters", () => {
    expect(text).toContain("function Dijkstra(sA)");
    expect(text).toContain("function BMSSP(l3, B∞, S{A})");
    expect(text.match(/settled 1\/24/g)?.length).toBe(2);
    expect(text).toContain("even with BMSSP");
  });

  it("offers the sync modes and its own transport, not the debugger's", () => {
    expect(text).toContain("By settled");
    expect(text).toContain("Lockstep");
    expect(markup).toContain('aria-label="Comparison position"');
    expect(markup).not.toContain("Step into call");
    expect(markup).not.toContain("Structure D");
  });

  it("clamps a stale scrubber position to the end of both runs", () => {
    const end = visibleText(render({ comparePosition: 1e9 }));
    expect(end).toContain("done · 24 vertices settled");
    expect(end).toContain("successful execution");
    expect(end.match(/settled 24\/24/g)?.length).toBe(2);
  });
});

describe("<AppShell /> on the benchmark screen", () => {
  it("explains the sweep and offers the run controls before anything has run", () => {
    const text = visibleText(
      renderToStaticMarkup(
        <AppProvider initialSession={{ screen: "benchmark" }}>
          <AppShell />
        </AppProvider>,
      ),
    );
    expect(text).toContain("Where does BMSSP overtake Dijkstra?");
    expect(text).toContain("Run benchmark");
    expect(text).toMatch(/8 sizes \(1\.0k → 131k\)/);
    expect(text).not.toContain("Step into call");
  });

  it("renders callouts, chart frames, the breakdown and the table from results", () => {
    let tick = 0;
    const config = { ...DEFAULT_SWEEP_CONFIG, sizes: [64, 128], seeds: 1, jitWarmup: 0, warmup: 0, repeats: 1 };
    const points: SweepPoint[] = [...runSweep(config, () => tick++)].flatMap((e) => (e.type === "point" ? [e.point] : []));
    const markup = renderToStaticMarkup(
      <AppProvider
        initialSession={{ screen: "benchmark" }}
        initialBenchmark={{ ...initialBenchmarkState, status: "done", runConfig: config, points, progress: { completed: 2, total: 2, current: null }, elapsedMs: 10 }}
      >
        <AppShell />
      </AppProvider>,
    );
    const text = visibleText(markup);
    expect(text).toContain("Finished");
    expect(text).toContain("Work: BMSSP ÷ Dijkstra");
    expect(text).toContain("Below 1 means BMSSP does less work.");
    expect(text).toContain("Where the work goes");
    expect(text).toContain("Dijkstra (binary heap)");
    // One table row per size, each marked correct (the header's own ✓ excluded).
    const table = markup.slice(markup.lastIndexOf("<table"));
    expect(table.match(/✓/g)?.length).toBe(2);
  });
});
