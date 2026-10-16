/**
 * Quickselect: the item of 0-based rank `k` under `compare`, in expected
 * linear time. The input is not reordered (a scratch copy is partitioned).
 *
 * Lemma 3.3 assumes linear-time selection; median-of-three pivoting keeps the
 * common cases linear without the large constant of median-of-medians, which
 * would otherwise dominate the comparison counts on small blocks.
 */
export function selectKth<T>(items: readonly T[], k: number, compare: (a: T, b: T) => number): T {
  if (k < 0 || k >= items.length) throw new RangeError(`selectKth: k=${k} out of range`);
  const a = items.slice();
  let lo = 0;
  let hi = a.length - 1;
  while (lo < hi) {
    const pivot = medianOfThree(a[lo], a[(lo + hi) >> 1], a[hi], compare);
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (compare(a[i], pivot) < 0) i++;
      while (compare(a[j], pivot) > 0) j--;
      if (i <= j) {
        const swap = a[i];
        a[i] = a[j];
        a[j] = swap;
        i++;
        j--;
      }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else break;
  }
  return a[k];
}

function medianOfThree<T>(x: T, y: T, z: T, compare: (a: T, b: T) => number): T {
  if (compare(x, y) < 0) {
    if (compare(y, z) < 0) return y;
    return compare(x, z) < 0 ? z : x;
  }
  if (compare(x, z) < 0) return x;
  return compare(y, z) < 0 ? z : y;
}
