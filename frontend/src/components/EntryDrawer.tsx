import { Stack } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { useOps } from '../hooks/useOps'
import { newNameError } from '../lib/fieldChecks'
import { withoutHidden, type FormState } from '../lib/formFields'
import type { Queued } from '../lib/queuedRows'
import type { ConfigOp } from '../lib/vyosApi'
import { queueChanges } from '../store/pendingChanges'
import FormDrawer from './FormDrawer'
import SuggestField from './SuggestField'
import TextField from './TextField'

interface EntryDrawerProps<T> {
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
  /** Names of what exists elsewhere, such as interfaces. */
  nameSuggestions?: string[]
  /** What is wrong with the name of a new one. */
  checkName?: (name: string) => string | undefined
  /** See FormDrawer. The function gets what was entered. */
  warning?: ReactNode | ((values: T) => ReactNode)
  danger?: boolean
  onClose: () => void
  children: (form: FormState<T>) => ReactNode
}

const noSpaces = (name: string) => (/\s/.test(name) ? 'Leave out the spaces.' : undefined)

/** The drawer to add or edit an entry with a name. */
export default function EntryDrawer<T extends { name: string }>({
  noun,
  area,
  entry,
  blank,
  rows,
  toOps,
  nameLabel = 'Name',
  namePlaceholder,
  nameHint,
  nameSuggestions,
  checkName = noSpaces,
  warning,
  danger,
  onClose,
  children,
}: EntryDrawerProps<T>) {
  const { hasField: hasInBlank } = useOps(() => toOps(entry, entry ?? blank), () => {})
  const [initial, setInitial] = useState(() => entry ?? withoutHidden(blank, hasInBlank))
  const [values, setValues] = useState(initial)

  const name = values.name.trim()
  const { ops, hasField } = useOps(
    () => toOps(entry, values),
    (clean) => {
      setValues(clean(values, entry))
      if (!entry) setInitial(clean(initial))
    },
  )
  const update = <K extends keyof T>(key: K, value: T[K]) => setValues((v) => ({ ...v, [key]: value }))

  function nameError() {
    if (!name) return /^[AI]/.test(nameLabel) ? `Enter an ${nameLabel.toLowerCase()}.` : 'Enter a name.'
    return newNameError(name, rows) ?? checkName(name)
  }

  const nameField = (submitted: boolean) => ({
    label: nameLabel,
    required: !entry,
    'data-autofocus': entry ? undefined : true,
    locked: !!entry,
    placeholder: namePlaceholder,
    value: values.name,
    onChange: (name: string) => setValues((v) => ({ ...v, name })),
    error: !entry && (submitted || name) && nameError(),
    hint: nameHint,
  })

  return (
    <FormDrawer
      title={entry ? `Edit ${noun} ${name}` : `Add ${noun}`}
      warning={typeof warning === 'function' ? warning(values) : warning}
      danger={danger}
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
          {nameSuggestions ? (
            <SuggestField {...nameField(submitted)} suggestions={nameSuggestions} />
          ) : (
            <TextField {...nameField(submitted)} />
          )}
          {children({ values, update, submitted, hasField })}
        </Stack>
      )}
    </FormDrawer>
  )
}
