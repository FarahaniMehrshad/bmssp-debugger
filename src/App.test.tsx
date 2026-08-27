import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import App from "./App";
import { AppShell } from "./components/layout/AppShell";
import { AppProvider } from "./state/AppProvider";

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
