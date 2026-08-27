import styles from "./ui.module.css";

export interface TabOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

interface TabBarProps<T extends string> {
  readonly options: readonly TabOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly label: string;
  readonly bare?: boolean;
}

/** Generic over the tab id so each caller keeps its own union type. */
export function TabBar<T extends string>({ options, value, onChange, label, bare }: TabBarProps<T>) {
  return (
    <div className={bare ? undefined : styles.tabBar} role="tablist" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          className={[styles.tab, option.value === value ? styles.tabActive : ""].join(" ")}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
