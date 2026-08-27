import type { CSSProperties, ReactNode } from "react";
import styles from "./ui.module.css";

interface PanelProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly style?: CSSProperties;
}

export function Panel({ children, className, style }: PanelProps) {
  return (
    <section className={[styles.panel, className].filter(Boolean).join(" ")} style={style}>
      {children}
    </section>
  );
}

export function PanelHeader({ children }: { readonly children: ReactNode }) {
  return <header className={styles.panelHeader}>{children}</header>;
}

export function PanelTitle({ children }: { readonly children: ReactNode }) {
  return <h2 className={styles.panelTitle}>{children}</h2>;
}

export function PanelBody({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <div className={[styles.panelBody, className].filter(Boolean).join(" ")}>{children}</div>;
}
