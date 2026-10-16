import type { AlgorithmName } from "../trace/types";

/**
 * Lines that count as one "operation" when stepping coarsely. Everything else
 * is a condition test or bookkeeping the reader can skip past.
 */
const MAJOR_LINES: Record<AlgorithmName, ReadonlySet<number>> = {
  BMSSP: new Set([1, 3, 4, 6, 10, 11, 16, 18, 20, 21, 22]),
  FindPivots: new Set([1, 4, 8, 10, 14, 16, 17]),
  BaseCase: new Set([1, 5, 9, 11, 13, 15, 17]),
  Dijkstra: new Set([1, 5, 9, 11, 13, 14]),
};

export function isMajorLine(algorithm: AlgorithmName, line: number): boolean {
  return MAJOR_LINES[algorithm].has(line);
}
