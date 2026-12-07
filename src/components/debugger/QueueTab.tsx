import { useCurrentStep } from "../../hooks/useCurrentStep";
import { QueueView } from "./StructureViews";
import styles from "./debugger.module.css";

/** The innermost D at the current step. */
export function QueueTab() {
  const { step } = useCurrentStep();
  const queue = step?.queue ?? null;
  if (!queue) return <p className={styles.empty}>no BMSSP level with a D on the stack</p>;
  return <QueueView queue={queue} />;
}
