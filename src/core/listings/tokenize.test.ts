import { describe, expect, it } from "vitest";
import { LISTINGS } from "./code";
import { tokenize } from "./tokenize";

const symbols = (text: string) => tokenize(text).filter((t) => t.symbol).map((t) => t.symbol);

describe("tokenize", () => {
  it("round-trips the original text", () => {
    const text = "if d̂[u] + w_uv ∈ [B_i, B) then";
    expect(tokenize(text).map((t) => t.text).join("")).toBe(text);
  });

  it("prefers the longest matching symbol", () => {
    expect(symbols("B′_i vs B′ vs B")).toEqual(["B′_i", "B′", "B"]);
    expect(symbols("d̂[u] and d̂")).toEqual(["d̂[u]", "d̂"]);
  });

  it("does not match single letters inside words", () => {
    expect(symbols("while H is non-empty")).toEqual(["H"]);
    expect(symbols("function BMSSP(l, B, S)")).toEqual(["l", "B", "S"]);
  });

  it("matches symbols delimited by interval brackets", () => {
    expect(symbols("[B_i, B)")).toEqual(["B_i", "B"]);
    expect(symbols("[B′_i, B_i)")).toEqual(["B′_i", "B_i"]);
    expect(symbols("(x, B]")).toEqual(["x", "B"]);
    expect(symbols("if d̂[u] + w_uv ∈ [B_i, B) then")).toEqual(["d̂[u]", "w_uv", "B_i", "B"]);
    expect(symbols("d̂[x] ∈ [B′_i, B_i)})")).toEqual(["d̂[x]", "B′_i", "B_i"]);
  });

  it("still treats brackets as part of an indexed name", () => {
    expect(symbols("B[i]")).toEqual(["i"]);
    expect(symbols("x[i] ]B")).toEqual(["i"]);
  });

  it("finds the subscripted set names", () => {
    expect(symbols("W_i ← W_i ∪ {v}")).toEqual(["W_i", "W_i", "v"]);
    expect(symbols("U₀ ← S")).toEqual(["U₀", "S"]);
  });
});

describe("LISTINGS", () => {
  it("numbers every line consecutively from 1", () => {
    for (const listing of Object.values(LISTINGS)) {
      expect(listing.lines.map((l) => l.number)).toEqual(
        listing.lines.map((_, index) => index + 1),
      );
    }
  });

  it("pre-tokenizes every line", () => {
    for (const listing of Object.values(LISTINGS)) {
      for (const line of listing.lines) {
        expect(line.tokens.map((t) => t.text).join("")).toBe(line.text);
      }
    }
  });
});
