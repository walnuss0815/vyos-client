/** Says what to do with the queued changes when the configuration that they
 * were made for is replaced. `after` is what replaces it, such as "restoring". */
export default function QueuedChangesNote({ count, after }: { count: number; after: string }) {
  return (
    <span>
      {count} queued change{count === 1 ? ' was' : 's were'} made against the current configuration; review or discard{' '}
      {count === 1 ? 'it' : 'them'} after {after}.
    </span>
  )
}
