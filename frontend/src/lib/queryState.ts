/** A query without data sets itself back to pending with each new try, so an
 * `isPending` or `isLoading` that locks a button would also close an open
 * question. Only the first try counts as loading. */
export const isFirstTry = ({ data, errorUpdateCount }: { data: unknown; errorUpdateCount: number }) =>
  data === undefined && errorUpdateCount === 0

/** Whether there is nothing to show because loading has failed. */
export const hasFailed = ({ data, errorUpdateCount }: { data: unknown; errorUpdateCount: number }) =>
  data === undefined && errorUpdateCount > 0
