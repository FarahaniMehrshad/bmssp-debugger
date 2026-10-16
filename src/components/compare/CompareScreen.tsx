import { useComparison } from "../../hooks/useComparison";
import { palette } from "../../styles/palette";
import { ComparePane } from "./ComparePane";

/** Dijkstra and BMSSP on the same instance, held together by one scrubber. */
export function CompareScreen() {
  const { dijkstra, bmssp, dijkstraStep, bmsspStep } = useComparison();
  return (
    <>
      <ComparePane
        name="Dijkstra"
        accent={palette.baseline}
        trace={dijkstra}
        step={dijkstraStep}
        other={{ step: bmsspStep, name: "BMSSP" }}
      />
      <ComparePane
        name="BMSSP"
        accent={palette.frontier}
        trace={bmssp}
        step={bmsspStep}
        other={{ step: dijkstraStep, name: "Dijkstra" }}
      />
    </>
  );
}
