import type { Edge } from "../core/graph/types";
import type { CodeToken, Listing } from "../core/listings/types";
import type { TraceStep } from "../core/trace/types";
import { resolveSymbol } from "./valueFormat";

export interface CodeTokenView {
  readonly text: string;
  readonly symbol: string | null;
  /** Tooltip text: `symbol = value`, or just the symbol when it has no value. */
  readonly title: string;
  /** Inline value chip, shown only on the line currently executing. */
  readonly chip: string | null;
}

export interface CodeLineView {
  readonly number: number;
  readonly indent: number;
  readonly active: boolean;
  readonly tokens: readonly CodeTokenView[];
}

/**
 * Decorates a static listing with the values in scope at `step`.
 *
 * `onCurrent` is false when the reader has tabbed to a listing that is not the
 * one executing; the code still renders, but with no values attached, because
 * the locals on screen would belong to a different procedure.
 */
export function buildCodeLines(
  listing: Listing,
  step: TraceStep | null,
  onCurrent: boolean,
  edges: readonly Edge[],
): CodeLineView[] {
  return listing.lines.map((line) => {
    const active = onCurrent && step !== null && line.number === step.line;
    return {
      number: line.number,
      indent: line.indent,
      active,
      tokens: line.tokens.map((token) => decorate(token, step, onCurrent, active, edges)),
    };
  });
}

function decorate(
  token: CodeToken,
  step: TraceStep | null,
  onCurrent: boolean,
  active: boolean,
  edges: readonly Edge[],
): CodeTokenView {
  if (!token.symbol) {
    return { text: token.text, symbol: null, title: "", chip: null };
  }
  const value = onCurrent && step ? resolveSymbol(token.symbol, step, edges) : null;
  const hasValue = value !== null && value !== undefined && value !== "";
  return {
    text: token.text,
    symbol: token.symbol,
    title: hasValue ? `${token.symbol} = ${value}` : token.symbol,
    chip: active && hasValue ? (value as string) : null,
  };
}
