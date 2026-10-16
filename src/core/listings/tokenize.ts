import type { CodeToken } from "./types";
import { VOCABULARY } from "./vocab";

// The combining circumflex of d̂ (U+0302) sits outside the class: inside one it
// would read as if it attached to the preceding character.
const WORD_CHARACTER = /^(?:[A-Za-z0-9′₀_[\]]|̂)$/;

const isWordCharacter = (c: string | undefined): boolean => !!c && WORD_CHARACTER.test(c);

/**
 * Brackets are word characters so that `d̂[u]` reads as one identifier, but an
 * opening bracket before a symbol (or a closing one after it) delimits it, as
 * in the interval `[B_i, B)`.
 */
const bindsBefore = (c: string | undefined): boolean => c !== "[" && isWordCharacter(c);
const bindsAfter = (c: string | undefined): boolean => c !== "]" && isWordCharacter(c);

/**
 * Splits a pseudocode line into plain text runs and vocabulary symbols.
 * Single-letter Latin symbols only match on a word boundary, so the `l` in
 * "while" is not mistaken for the level variable.
 */
export function tokenize(text: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  let buffer = "";
  let position = 0;

  while (position < text.length) {
    const symbol = matchSymbol(text, position);
    if (symbol) {
      if (buffer) {
        tokens.push({ text: buffer, symbol: null });
        buffer = "";
      }
      tokens.push({ text: symbol, symbol });
      position += symbol.length;
    } else {
      buffer += text[position];
      position++;
    }
  }
  if (buffer) tokens.push({ text: buffer, symbol: null });
  return tokens;
}

function matchSymbol(text: string, position: number): string | null {
  for (const candidate of VOCABULARY) {
    if (!text.startsWith(candidate, position)) continue;
    if (/[A-Za-z]/.test(candidate)) {
      const before = text[position - 1];
      const after = text[position + candidate.length];
      if (bindsBefore(before) || bindsAfter(after)) continue;
    }
    return candidate;
  }
  return null;
}
