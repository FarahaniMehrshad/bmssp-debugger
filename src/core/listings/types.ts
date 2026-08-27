import type { AlgorithmName } from "../trace/types";

export type LineTag = "sig" | "call" | "ret";

export interface CodeToken {
  readonly text: string;
  /** Vocabulary symbol this token names, if any — drives hover values. */
  readonly symbol: string | null;
}

export interface CodeLine {
  readonly number: number;
  readonly indent: number;
  readonly text: string;
  readonly tag: LineTag | null;
  readonly tokens: readonly CodeToken[];
}

export interface Listing {
  readonly algorithm: AlgorithmName;
  readonly title: string;
  readonly caption: string;
  readonly signature: string;
  readonly lines: readonly CodeLine[];
}
