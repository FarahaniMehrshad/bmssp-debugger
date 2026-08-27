import { useMemo } from "react";
import { useCurrentStep } from "../../hooks/useCurrentStep";
import { buildVariableRows } from "../../view/valueFormat";
import styles from "./debugger.module.css";

export function VariablesTab() {
  const { step } = useCurrentStep();
  const rows = useMemo(() => buildVariableRows(step), [step]);

  if (rows.length === 0) return <p className={styles.empty}>no locals in scope</p>;

  return (
    <dl style={{ margin: 0 }}>
      {rows.map((row) => (
        <div className={styles.variableRow} key={row.name}>
          <dt className={styles.variableName}>{row.name}</dt>
          <dd className={styles.variableValue} style={{ margin: 0 }}>
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
