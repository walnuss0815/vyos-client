import { Stack } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { newNameError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import type { VpnFormProps } from '../../lib/vpnFields'
import type { ConfigOp } from '../../lib/vyosApi'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import TextField from '../TextField'

interface VpnEntryDrawerProps<T> {
  noun: string
  area?: string
  /** undefined = adding a new one. */
  entry?: T
  /** The values of a new one. */
  blank: T
  rows: Queued<{ name: string }>[]
  toOps: (before: T | undefined, after: T) => ConfigOp[]
  nameLabel?: string
  namePlaceholder?: string
  nameHint?: string
  /** What is wrong with the name of a new one. */
  checkName?: (name: string) => string | undefined
  onClose: () => void
  children: (form: VpnFormProps<T>) => ReactNode
}

const noSpaces = (name: string) => (/\s/.test(name) ? "Can't contain spaces." : undefined)

/** The drawer to add or edit an entry of a VpnList. */
export default function VpnEntryDrawer<T extends { name: string }>({
  noun,
  area,
  entry,
  blank,
  rows,
  toOps,
  nameLabel = 'Name',
  namePlaceholder,
  nameHint,
  checkName = noSpaces,
  onClose,
  children,
}: VpnEntryDrawerProps<T>) {
  const [initial] = useState(entry ?? blank)
  const [values, setValues] = useState(initial)

  const name = values.name.trim()
  const ops = toOps(entry, values)
  const update = <K extends keyof T>(key: K, value: T[K]) => setValues((v) => ({ ...v, [key]: value }))

  function nameError() {
    if (!name) return `Enter ${nameLabel === 'Address' ? 'an address' : 'a name'}.`
    return newNameError(name, rows) ?? checkName(name)
  }

  return (
    <FormDrawer
      title={entry ? `Edit ${noun} ${name}` : `Add ${noun}`}
      dirty={entry ? ops.length > 0 : JSON.stringify(values) !== JSON.stringify(initial)}
      onSubmit={() =>
        queueChanges(ops, {
          kind: entry ? 'changed' : 'new',
          text: [area, noun, name].filter(Boolean).join(' '),
        })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label={nameLabel}
            required={!entry}
            data-autofocus={entry ? undefined : true}
            disabled={!!entry}
            placeholder={namePlaceholder}
            value={values.name}
            onChange={(name) => setValues((v) => ({ ...v, name }))}
            error={!entry && (submitted || name) && nameError()}
            hint={nameHint}
          />
          {children({ values, update, submitted })}
        </Stack>
      )}
    </FormDrawer>
  )
}
