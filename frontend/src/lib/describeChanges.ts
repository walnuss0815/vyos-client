import type { PendingChange } from '../store/pendingChanges'
import { carriesSecret, MASK_PLACEHOLDER, maskValue } from './masking'
import { groupOf, type QueuedStatus } from './queuedRows'
import type { ConfigOp } from './vyosApi'

/** Splits changes into the entries of a list: one per user action. */
export function groupChanges(changes: PendingChange[]): PendingChange[][] {
  const entries = new Map<string, PendingChange[]>()
  for (const change of changes) {
    const entry = entries.get(groupOf(change))
    if (entry) entry.push(change)
    else entries.set(groupOf(change), [change])
  }
  return [...entries.values()]
}

/** The exact VyOS command, with secrets masked. */
export function commandOf({ op, path, value }: ConfigOp): string {
  return `${op} ${path.join(' ')}${value ? ` '${maskValue(path, value)}'` : ''}`
}

/** What one entry does, in words and with secrets masked: its summary, or
 * else the common part of its config paths and what is set below it. */
export function describeEntry(entry: PendingChange[]): { kind: QueuedStatus | 'set'; text: string } {
  const summary = entry.find((c) => c.summary)?.summary
  if (summary) return summary

  const ops = entry.map((c) => c.op).filter((op, i, all) => !isReplaced(op, all.slice(i + 1)))
  const deletesOnly = ops.every((op) => op.op === 'delete')
  const common = commonStart(ops.map((op) => op.path))
  const details = ops
    .map(({ op, path, value }) =>
      [
        op === 'delete' && !deletesOnly && 'remove',
        ...path.slice(common.length),
        value && maskValue(path, value),
      ]
        .filter(Boolean)
        .join(' '),
    )
    .filter(Boolean)
  return {
    kind: deletesOnly ? 'deleted' : 'set',
    text: [common.join(' '), details.join(', ')].filter(Boolean).join(': '),
  }
}

/** `text` without the secrets that `ops` contain. */
export function maskSecrets(text: string, ops: ConfigOp[]): string {
  return ops.filter(carriesSecret).reduce((masked, op) => masked.replaceAll(op.value as string, MASK_PLACEHOLDER), text)
}

/** Whether `op` only makes room for a value or a node that is set again. */
function isReplaced(op: ConfigOp, later: ConfigOp[]): boolean {
  return (
    op.op === 'delete' &&
    op.value === undefined &&
    later.some((next) => next.op === 'set' && op.path.every((key, i) => next.path[i] === key))
  )
}

function commonStart([first, ...others]: string[][]): string[] {
  const end = first.findIndex((key, i) => others.some((path) => path[i] !== key))
  return end === -1 ? first : first.slice(0, end)
}
