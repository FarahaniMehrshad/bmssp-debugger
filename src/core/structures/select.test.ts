import { describe, expect, it } from "vitest";
import { mulberry32 } from "../util/random";
import { selectKth } from "./select";

const byNumber = (a: number, b: number) => a - b;

describe("selectKth", () => {
  it("finds every order statistic of random arrays without reordering the input", () => {
    const rng = mulberry32(7);
    for (let round = 0; round < 200; round++) {
      const length = 1 + Math.floor(rng() * 40);
      const values = Array.from({ length }, () => Math.floor(rng() * 25)); // plenty of duplicates
      const before = values.slice();
      const ordered = values.slice().sort(byNumber);
      for (let k = 0; k < length; k++) expect(selectKth(values, k, byNumber)).toBe(ordered[k]);
      expect(values).toEqual(before);
    }
  });

  it("handles sorted, reversed and constant inputs", () => {
    const up = Array.from({ length: 101 }, (_, i) => i);
    expect(selectKth(up, 50, byNumber)).toBe(50);
    expect(selectKth([...up].reverse(), 10, byNumber)).toBe(10);
    expect(selectKth(Array<number>(30).fill(4), 17, byNumber)).toBe(4);
  });

  it("stays near-linear in comparisons on typical input", () => {
    const rng = mulberry32(3);
    const values = Array.from({ length: 10_000 }, () => rng());
    let comparisons = 0;
    selectKth(values, 5_000, (a, b) => (comparisons++, a - b));
    expect(comparisons).toBeLessThan(10 * values.length);
  });

  it("rejects an out-of-range rank", () => {
    expect(() => selectKth([1, 2], 2, byNumber)).toThrow(RangeError);
  });
});
