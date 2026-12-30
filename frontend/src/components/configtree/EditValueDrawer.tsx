import { useState } from 'react'
import { asString } from '../../lib/configTree'
import { isMaskedPath, maskValue } from '../../lib/masking'
import { changesAt, changesBelow } from '../../lib/queuedRows'
import type { ConfigOp } from '../../lib/vyosApi'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import SecretField from '../SecretField'
import TextField from '../TextField'

interface EditValueDrawerProps {
  path: string[]
  /** The value on the router, undefined if it is new. */
  before: unknown
  /** The value after the commit. */
  after: unknown
  onQueued: () => void
  onClose: () => void
}

/** Replaces the value of a single node. */
export default function EditValueDrawer({ path, before, after, onQueued, onClose }: EditValueDrawerProps) {
  const masked = isMaskedPath(path)
  const saved = masked ? '' : String(after)
  const [value, setValue] = useState(saved)
  const target = path.join(' ')

  function submit() {
    if (value === saved) return
    const { changes, removeMany } = usePendingChangesStore.getState()
    const all = changesAt(changes, path)
    if (!masked && value === asString(before)) {
      removeMany(all)
      return
    }
    // The new value replaces a queued one, unless the parent is replaced too:
    // then the value has to be there when it is deleted.
    const own = changesBelow(changes, path)
    const replaces = own.length === all.length
    if (replaces) removeMany(own)
    // VyOS returns a list with one value like a single value, so a bare `set`
    // could add a second value instead of replacing it.
    const remove: ConfigOp[] = replaces && before === undefined ? [] : [{ op: 'delete', path }]
    queueChanges(
      [...remove, { op: 'set', path, value }],
      { kind: before === undefined ? 'new' : 'changed', text: `${target}: ${maskValue(path, value)}` },
      { anyPath: true },
    )
    onQueued()
  }

  return (
    <FormDrawer title={`Edit ${target}`} dirty={value !== saved} onSubmit={submit} onClose={onClose}>
      {(submitted) =>
        masked ? (
          <SecretField
            label="Value"
            required
            data-autofocus
            isSet
            path={path}
            value={value || undefined}
            onChange={(secret) => setValue(secret ?? '')}
          />
        ) : (
          <TextField
            label="Value"
            required
            data-autofocus
            value={value}
            onChange={setValue}
            error={submitted && !value && 'Enter a value.'}
          />
        )
      }
    </FormDrawer>
  )
}
