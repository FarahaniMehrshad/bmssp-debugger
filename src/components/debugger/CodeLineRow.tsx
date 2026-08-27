import { memo } from "react";
import type { CodeLineView } from "../../view/codeView";
import styles from "./debugger.module.css";

const INDENT_PX = 16;

export const CodeLineRow = memo(function CodeLineRow({ line }: { readonly line: CodeLineView }) {
  return (
    <div
      className={[styles.line, line.active ? styles.lineActive : ""].join(" ")}
      data-active={line.active || undefined}
      aria-current={line.active ? "step" : undefined}
    >
      <span className={styles.lineNumber}>{line.number}</span>
      <span className={styles.lineText} style={{ paddingLeft: line.indent * INDENT_PX }}>
        {line.tokens.map((token, index) =>
          token.symbol === null ? (
            <span key={index}>{token.text}</span>
          ) : (
            <span
              key={index}
              className={[styles.symbol, token.chip ? styles.symbolValued : ""].join(" ")}
              title={token.title}
            >
              {token.text}
              {token.chip !== null && <span className={styles.chip}>{token.chip}</span>}
            </span>
          ),
        )}
      </span>
    </div>
  );
});
