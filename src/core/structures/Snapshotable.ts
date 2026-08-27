/**
 * A structure that can hand the debugger a plain, frozen-in-time view of
 * itself. Splitting this out of the operational interfaces keeps the
 * algorithm free of any awareness that it is being observed (ISP): a
 * production run can use an implementation that does not snapshot at all.
 */
export interface Snapshotable<T> {
  snapshot(): T;
}

export interface KeyedValue<K> {
  readonly key: K;
  readonly value: number;
}
