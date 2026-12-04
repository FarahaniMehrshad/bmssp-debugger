import { useId } from "react";
import { clamp } from "../../core/util/format";
import styles from "./ui.module.css";

interface NumberFieldProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max?: number;
  readonly onChange: (value: number) => void;
  readonly integer?: boolean;
  readonly disabled?: boolean;
}

/** Commits only values that parse; anything else leaves the current value alone. */
export function NumberField({ label, value, min, max, onChange, integer = true, disabled = false }: NumberFieldProps) {
  const id = useId();
  return (
    <label className={styles.field} htmlFor={id}>
      {label}
      <input
        id={id}
        className={styles.input}
        type="number"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const parsed = Number.parseFloat(event.target.value);
          if (!Number.isFinite(parsed)) return;
          const bounded = clamp(parsed, min, max ?? Number.POSITIVE_INFINITY);
          onChange(integer ? Math.round(bounded) : bounded);
        }}
      />
    </label>
  );
}
