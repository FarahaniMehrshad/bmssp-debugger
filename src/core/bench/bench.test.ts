import { describe, expect, it } from "vitest";
import { summarize } from "./aggregate";
import { geometricSizes, paperParameters } from "./params";
import { DEFAULT_SWEEP_CONFIG, median, runSweep, type SweepConfig, type SweepEvent, type SweepPoint } from "./sweep";
import { fitTrend, trendAt } from "./trend";

/** A deterministic clock: every reading advances 1 ms. */
const tickingClock = () => {
  let now = 0;
  return () => now++;
};

const small: SweepConfig = {
  ...DEFAULT_SWEEP_CONFIG,
  sizes: [64, 128],
  seeds: 2,
  jitWarmup: 1,
  warmup: 0,
  repeats: 2,
  fixedParams: { k: 3, t: 2 },
};

const collect = (config: SweepConfig): SweepEvent[] => [...runSweep(config, tickingClock())];
const pointsOf = (events: SweepEvent[]): SweepPoint[] =>
  events.flatMap((e) => (e.type === "point" ? [e.point] : []));

describe("paperParameters", () => {
  it("follows k = ⌊log^{1/3} n⌋ and t = ⌊log^{2/3} n⌋", () => {
    expect(paperParameters(1000)).toEqual({ k: 2, t: 4 });
    expect(paperParameters(1 << 20)).toEqual({ k: 2, t: 7 });
    expect(paperParameters(2)).toEqual({ k: 1, t: 1 });
  });
});

describe("geometricSizes", () => {
  it("spaces sizes evenly on a log scale", () => {
    expect(geometricSizes(1024, 8192)).toEqual([1024, 2048, 4096, 8192]);
    expect(geometricSizes(1000, 4000, 2)).toEqual([1000, 1414, 2000, 2828, 4000]);
    expect(geometricSizes(10, 5)).toEqual([]);
  });
});

describe("runSweep", () => {
  const events = collect(small);
  const points = pointsOf(events);

  it("announces every instance in order, then finishes", () => {
    const instances = events.filter((e) => e.type === "instance");
    expect(instances.map((e) => e.type === "instance" && [e.n, e.seed, e.index, e.total])).toEqual([
      [64, 1, 0, 4],
      [64, 2, 1, 4],
      [128, 1, 2, 4],
      [128, 2, 3, 4],
    ]);
    expect(events.at(-1)?.type).toBe("done");
  });

  it("emits one point per series per instance, all correct", () => {
    expect(points).toHaveLength(4 * 3);
    expect(new Set(points.map((p) => p.series))).toEqual(new Set(["dijkstra", "bmssp", "bmssp-fixed"]));
    expect(points.every((p) => p.correct)).toBe(true);
  });

  it("uses paper parameters for BMSSP and the given ones for the overlay", () => {
    const at128 = points.filter((p) => p.n === 128);
    expect(at128.find((p) => p.series === "bmssp")?.params).toEqual(paperParameters(128));
    expect(at128.find((p) => p.series === "bmssp-fixed")?.params).toEqual({ k: 3, t: 2 });
    expect(at128.find((p) => p.series === "dijkstra")?.params).toBeNull();
  });

  it("keeps every timed sample and reports their median", () => {
    for (const p of points) {
      expect(p.samplesMs).toHaveLength(2);
      expect(p.timeMs).toBe(median(p.samplesMs));
    }
  });

  it("is deterministic in its op counts", () => {
    const again = pointsOf(collect(small));
    expect(again.map((p) => p.totalOps)).toEqual(points.map((p) => p.totalOps));
  });

  it("builds m from the density, never below a spanning tree", () => {
    expect(points.find((p) => p.n === 64)?.m).toBe(Math.round(64 * small.density));
    const sparse = pointsOf(collect({ ...small, sizes: [50], seeds: 1, density: 0.2 }));
    expect(sparse[0].m).toBeGreaterThanOrEqual(49);
  });
});

describe("summarize", () => {
  const { summaries, ratios } = summarize(pointsOf(collect(small)));

  it("collapses to one row per series and size", () => {
    expect(summaries).toHaveLength(2 * 3);
    expect(summaries.every((s) => s.instances === 2 && s.allCorrect)).toBe(true);
    expect(summaries.map((s) => s.n)).toEqual([64, 64, 64, 128, 128, 128]);
  });

  it("pairs each BMSSP run with Dijkstra on the same instance", () => {
    expect(ratios.map((r) => [r.series, r.n])).toEqual([
      ["bmssp", 64],
      ["bmssp-fixed", 64],
      ["bmssp", 128],
      ["bmssp-fixed", 128],
    ]);
    const handmade = summarize([
      point("dijkstra", 10, 1, 100),
      point("bmssp", 10, 1, 300),
      point("dijkstra", 10, 2, 1000),
      point("bmssp", 10, 2, 1000),
      point("dijkstra", 10, 3, 50),
      point("bmssp", 10, 3, 100),
    ]);
    // Per-instance ratios 3, 1, 2 → median 2 (a ratio of medians would give 300/100 = 3).
    expect(handmade.ratios[0].opsRatio).toBe(2);
  });
});

describe("fitTrend", () => {
  const along = (ratioAt: (n: number) => number) =>
    [1e3, 4e3, 16e3, 64e3].map((n) => ({ n, ratio: ratioAt(n) }));

  it("interpolates a crossover the data actually shows", () => {
    const trend = fitTrend([
      { n: 1000, ratio: 2 },
      { n: 10_000, ratio: 1.25 },
      { n: 100_000, ratio: 0.8 },
    ]);
    expect(trend.status).toBe("measured");
    // ln 1.25 → ln 0.8 is symmetric about 0, so the crossing is the log-midpoint.
    expect(trend.crossoverN).toBeCloseTo(Math.sqrt(10_000 * 100_000), 0);
  });

  it("projects a crossover from a falling power law, and recovers it", () => {
    // ratio = (n / 1e6)^-0.2 crosses 1 at exactly n = 1e6.
    const trend = fitTrend(along((n) => (n / 1e6) ** -0.2));
    expect(trend.status).toBe("projected");
    expect(trend.slope).toBeCloseTo(-0.2, 6);
    expect(trend.r2).toBeCloseTo(1, 6);
    expect(trend.crossoverN).toBeCloseTo(1e6, -2);
    expect(trendAt(trend, 1e6)).toBeCloseTo(1, 6);
  });

  it("reports a flat or rising trend as diverging", () => {
    expect(fitTrend(along((n) => 1.5 + n / 1e6)).status).toBe("diverging");
  });

  it("recognises BMSSP ahead from the start, and too little data", () => {
    expect(fitTrend(along(() => 0.9)).status).toBe("always-below");
    expect(fitTrend([{ n: 10, ratio: 2 }]).status).toBe("insufficient");
  });
});

function point(series: SweepPoint["series"], n: number, seed: number, totalOps: number): SweepPoint {
  const ops = { relax: totalOps, improve: 0, compare: 0, insert: 0, extract: 0, decreaseKey: 0, scan: 0 };
  return { series, n, m: 3 * n, seed, params: null, ops, totalOps, timeMs: totalOps, samplesMs: [totalOps], correct: true };
}
