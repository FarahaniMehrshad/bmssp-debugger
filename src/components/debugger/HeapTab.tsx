import { useCurrentStep } from "../../hooks/useCurrentStep";
import { useSession } from "../../hooks/useAppState";
import { HeapView } from "./StructureViews";
import styles from "./debugger.module.css";

/** The innermost heap H at the current step. */
export function HeapTab() {
  const { screen } = useSession();
  const { step } = useCurrentStep();
  const heap = step?.heap ?? null;
  if (!heap) {
    return (
      <p className={styles.heapCaption}>
        {screen === "dijkstra" ? "heap not initialized yet" : "no BaseCase on the stack"}
      </p>
    );
  }
  return <HeapView heap={heap} />;
}
