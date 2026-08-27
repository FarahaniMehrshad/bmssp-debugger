import { useEffect, type RefObject } from "react";

/**
 * Keeps the executing line centred in its scroll container. Runs after paint so
 * the row it is looking for is already in the DOM.
 */
export function useScrollIntoView(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  dependency: unknown,
): void {
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const target = container.querySelector(selector);
    if (!(target instanceof HTMLElement)) return;

    const targetBox = target.getBoundingClientRect();
    const containerBox = container.getBoundingClientRect();
    const delta =
      targetBox.top - containerBox.top - container.clientHeight / 2 + targetBox.height / 2;
    const desired = Math.max(
      0,
      Math.min(container.scrollHeight - container.clientHeight, container.scrollTop + delta),
    );
    if (Math.abs(container.scrollTop - desired) > 4) container.scrollTop = desired;
  }, [containerRef, selector, dependency]);
}
