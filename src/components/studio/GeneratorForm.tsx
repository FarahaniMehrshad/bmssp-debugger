import { useId } from "react";
import { resolveTopLevel, topLevelFor } from "../../core/algorithm/ExecutionContext";
import { useWorkspace, useWorkspaceDispatch } from "../../hooks/useAppState";
import { NumberField } from "../ui/NumberField";
import { Panel } from "../ui/Panel";
import ui from "../ui/ui.module.css";
import styles from "./studio.module.css";

/** Parameters of the random instance, plus the algorithm's k and t. */
export function GeneratorForm() {
  const { generation, algorithm, document } = useWorkspace();
  const dispatch = useWorkspaceDispatch();
  const sliderId = useId();
  const levelId = useId();
  const automaticLevel = algorithm.l == null;
  const computedLevel = topLevelFor(document.topology.order, algorithm.t);
  const level = resolveTopLevel(document.topology.order, algorithm);

  const patch = (key: keyof typeof generation) => (value: number) =>
    dispatch({ type: "generation/patch", patch: { [key]: value } });

  return (
    <Panel className={styles.card}>
      <h2 className={styles.cardTitle}>Generate</h2>

      <div className={styles.grid2}>
        <NumberField label="Vertices n" min={1} value={generation.order} onChange={patch("order")} />
        <NumberField label="Edges m" min={1} value={generation.size} onChange={patch("size")} />
        <NumberField label="Weight min" min={0} max={99} value={generation.weightMin} onChange={patch("weightMin")} />
        <NumberField label="Weight max" min={1} max={99} value={generation.weightMax} onChange={patch("weightMax")} />
      </div>

      <label className={styles.sliderField} htmlFor={sliderId}>
        <span>
          Sparsity / chain bias{" "}
          <span className={styles.sliderValue}>{generation.sparsity.toFixed(2)}</span>
        </span>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={100}
          value={Math.round(generation.sparsity * 100)}
          onChange={(event) =>
            dispatch({
              type: "generation/patch",
              patch: { sparsity: Number(event.target.value) / 100 },
            })
          }
        />
      </label>

      <div className={styles.grid3}>
        <NumberField label="Seed" min={1} max={99999} value={generation.seed} onChange={patch("seed")} />
        <NumberField
          label="k"
          min={1}
          max={8}
          value={algorithm.k}
          onChange={(k) => dispatch({ type: "algorithm/patch", patch: { k } })}
        />
        <NumberField
          label="t"
          min={1}
          max={6}
          value={algorithm.t}
          onChange={(t) => dispatch({ type: "algorithm/patch", patch: { t } })}
        />
      </div>

      <div className={styles.levelRow}>
        <NumberField
          label="L"
          min={1}
          max={16}
          value={level}
          disabled={automaticLevel}
          onChange={(l) => dispatch({ type: "algorithm/patch", patch: { l } })}
        />
        <label className={styles.check} htmlFor={levelId}>
          <input
            id={levelId}
            type="checkbox"
            checked={automaticLevel}
            onChange={(event) =>
              dispatch({
                type: "algorithm/patch",
                patch: { l: event.target.checked ? null : computedLevel },
              })
            }
          />
          <span>automatic ⌈log₂ n / t⌉</span>
        </label>
      </div>

      <div className={styles.buttonRow}>
        <button
          type="button"
          className={ui.action}
          style={{ flex: 1 }}
          onClick={() => dispatch({ type: "graph/regenerate" })}
        >
          Generate graph
        </button>
        <button
          type="button"
          className={[ui.action, ui.actionSecondary].join(" ")}
          onClick={() =>
            dispatch({ type: "graph/relayout", seed: Math.floor(Math.random() * 9999) + 1 })
          }
        >
          Re-layout
        </button>
      </div>
    </Panel>
  );
}
