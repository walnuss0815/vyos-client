import { afterAll } from 'vitest'
import type { ConfigOp } from '../../lib/vyosApi'

/** As JSON. */
const found = new Set<string>()
const add = (path: string[]) => found.add(JSON.stringify(path))

/** Logs a change. Its value can be a name, for an option with a node for each. */
function canSet(op: ConfigOp): ConfigOp {
  add(op.value ? [...op.path, op.value] : op.path)
  return op
}

/** What hook.ts adds calls of. */
const formFields = {
  found,
  canSet,
  change: (op: ConfigOp) => (op.op === 'set' ? canSet(op) : op),
  table(base: string[], paths: Record<string, string[]>) {
    for (const path of Object.values(paths)) add([...base, ...path])
  },
}

declare global {
  var __formFields: typeof formFields
}
declare module 'vitest' {
  interface TaskMeta {
    formFields?: string[]
  }
}

globalThis.__formFields = formFields

// Goes to the reporter in vitest.fields.config.ts, so only one process writes.
// oxlint-disable-next-line no-empty-pattern -- vitest needs a pattern here
afterAll(({}, file) => {
  file.meta.formFields = [...found]
})
