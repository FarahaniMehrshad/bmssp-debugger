import { vertexLabel } from "../core/graph/labels";
import { formatKey } from "../core/graph/pathKey";
import type { BlockSnapshot } from "../core/structures/BoundedBatchQueue";
import type { HeapSnapshot } from "../core/structures/PriorityQueue";
import { formatNumber } from "../core/util/format";

export interface BlockView {
  readonly title: string;
  readonly items: readonly string[];
}

export function buildPrependedBlocks(queue: BlockSnapshot | null): BlockView[] {
  if (!queue) return [];
  return queue.prepended.map((block, index) => ({
    title: `block ${index}`,
    items: block.map((entry) => `${vertexLabel(entry.key)}:${formatNumber(entry.value)}`),
  }));
}

export function buildInsertedBlocks(queue: BlockSnapshot | null): BlockView[] {
  if (!queue) return [];
  return queue.inserted.map((block) => ({
    title: `≤ ${formatKey(block.bound)}`,
    items: block.items.map((entry) => `${vertexLabel(entry.key)}:${formatNumber(entry.value)}`),
  }));
}

export interface HeapCell {
  readonly key: string;
  readonly value: string;
  readonly isRoot: boolean;
}

/** Slices the heap array into rows of 1, 2, 4, 8 ... so it reads as a tree. */
export function buildHeapRows(heap: HeapSnapshot | null): HeapCell[][] {
  if (!heap || heap.length === 0) return [];
  const rows: HeapCell[][] = [];
  let start = 0;
  let width = 1;
  while (start < heap.length) {
    rows.push(
      heap.slice(start, start + width).map((entry, offset) => ({
        key: vertexLabel(entry.key),
        value: formatNumber(entry.value),
        isRoot: start + offset === 0,
      })),
    );
    start += width;
    width *= 2;
  }
  return rows;
}
