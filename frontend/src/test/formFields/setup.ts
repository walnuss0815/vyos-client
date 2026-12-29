import { afterAll } from 'vitest'
import type { ConfigOp } from '../../lib/vyosApi'
import { HIDDEN } from './hook'

/** As JSON. */
const found = new Set<string>()
const add = (path: string[]) => found.add(JSON.stringify(path))

const HIDDEN_PATHS = HIDDEN.map((entry) => ({ entry, words: `${entry.base} ${entry.path}`.split(' ') }))
const hiddenFound = new Set<(typeof HIDDEN)[number]>()

const hiddenEntry = (path: string[]) =>
  HIDDEN_PATHS.find(
    ({ words }) => words.length === path.length && words.every((word, i) => word === '*' || word === path[i]),
  )?.entry

/** Logs a change. Its value can be a name, for an option with a node for each. */
function canSet(op: ConfigOp): ConfigOp {
  // Tests can also set what the form hides.
  if (!hiddenEntry(op.path)) add(op.value ? [...op.path, op.value] : op.path)
  return op
}

/** What hook.ts adds calls of. */
const formFields = {
  found,
  hiddenFound,
  canSet,
  change: (op: ConfigOp) => (op.op === 'set' ? canSet(op) : op),
  table(base: string[], paths: Record<string, string[]>) {
    for (const own of Object.values(paths)) {
      const path = [...base, ...own]
      const hidden = hiddenEntry(path)
      if (hidden) hiddenFound.add(hidden)
      else add(path)
    }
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
