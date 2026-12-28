import type { PendingChange } from '../store/pendingChanges'

/** Stands for what replaced the whole configuration, such as an import. There
 * are no queued ops to record, but this marks the configuration as committed
 * and not saved. */
export function wholeConfigChange(label: string, text: string): PendingChange {
  return { id: crypto.randomUUID(), op: { op: 'comment', path: [label] }, label, summary: { kind: 'changed', text } }
}
