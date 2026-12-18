import { describe, expect, it } from "vitest";
import { IDENTITY_VIEWPORT, initialSessionState, sessionReducer } from "./sessionSlice";

describe("sessionReducer", () => {
  it("stops playback when the screen changes", () => {
    const playing = sessionReducer(initialSessionState, { type: "playback/set", playing: true });
    const switched = sessionReducer(playing, { type: "screen/set", screen: "debugger" });
    expect(switched.playing).toBe(false);
    expect(switched.screen).toBe("debugger");
  });

  it("switches the trace screen's algorithm and starts that run from its first step", () => {
    const deep = { ...initialSessionState, screen: "trace" as const, stepIndex: 40 };
    const next = sessionReducer(deep, { type: "trace/algorithm", algorithm: "Dijkstra" });
    expect(next.traceAlgorithm).toBe("Dijkstra");
    expect(next.stepIndex).toBe(0);
    // Picking the algorithm already shown changes nothing.
    expect(sessionReducer(deep, { type: "trace/algorithm", algorithm: "BMSSP" })).toBe(deep);
  });

  it("clears a half-drawn edge when the tool changes", () => {
    const pending = sessionReducer(initialSessionState, { type: "edge/pendingFrom", id: 4 });
    expect(pending.pendingEdgeFrom).toBe(4);
    expect(sessionReducer(pending, { type: "tool/set", tool: "delete" }).pendingEdgeFrom).toBeNull();
  });

  it("unpins the listing when the reader navigates", () => {
    const pinned = sessionReducer(initialSessionState, { type: "listing/pin", algorithm: "BaseCase" });
    expect(sessionReducer(pinned, { type: "step/goto", index: 12 }).pinnedListing).toBeNull();
  });

  it("never moves the compare scrubber below zero", () => {
    expect(sessionReducer(initialSessionState, { type: "compare/goto", position: -3 }).comparePosition).toBe(0);
  });

  it("switches sync mode and re-anchors the compare scrubber in one action", () => {
    const moved = sessionReducer(initialSessionState, { type: "compare/goto", position: 40 });
    const synced = sessionReducer(moved, { type: "compare/sync", mode: "lockstep", position: 17 });
    expect(synced.syncMode).toBe("lockstep");
    expect(synced.comparePosition).toBe(17);
  });

  it("never goes below step zero", () => {
    expect(sessionReducer(initialSessionState, { type: "step/goto", index: -9 }).stepIndex).toBe(0);
  });

  it("clamps zoom to a usable range", () => {
    let state = initialSessionState;
    for (let i = 0; i < 40; i++) state = sessionReducer(state, { type: "viewport/zoom", factor: 2 });
    expect(state.viewport.scale).toBeLessThanOrEqual(6);
    for (let i = 0; i < 80; i++) state = sessionReducer(state, { type: "viewport/zoom", factor: 0.5 });
    expect(state.viewport.scale).toBeGreaterThanOrEqual(0.4);
  });

  it("zooms about the given point, keeping it fixed on screen", () => {
    const zoomed = sessionReducer(initialSessionState, {
      type: "viewport/zoom",
      factor: 2,
      cx: 100,
      cy: 50,
    });
    const screenX = zoomed.viewport.x + ((100 - initialSessionState.viewport.x) / initialSessionState.viewport.scale) * zoomed.viewport.scale;
    expect(screenX).toBeCloseTo(100, 6);
  });

  it("starts with path coloring off and switches its mode", () => {
    expect(initialSessionState.pathColoring).toBe("off");
    const full = sessionReducer(initialSessionState, { type: "paths/mode", mode: "full" });
    expect(full.pathColoring).toBe("full");
    expect(sessionReducer(full, { type: "paths/mode", mode: "completed" }).pathColoring).toBe("completed");
  });

  it("resets the viewport", () => {
    const panned = sessionReducer(initialSessionState, { type: "viewport/pan", x: 30, y: -10 });
    expect(panned.viewport).toEqual({ ...IDENTITY_VIEWPORT, x: 30, y: -10 });
    expect(sessionReducer(panned, { type: "viewport/reset" }).viewport).toEqual(IDENTITY_VIEWPORT);
  });
});
