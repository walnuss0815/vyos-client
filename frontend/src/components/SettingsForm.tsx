import { Button, Group, Paper, Text } from '@mantine/core'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useCheckedSubmit } from '../hooks/useCheckedSubmit'
import { useOps } from '../hooks/useOps'
import { useUnqueuedInput } from '../hooks/useUnqueuedInput'
import { firstField } from '../lib/firstField'
import type { FormState } from '../lib/formFields'
import type { ConfigOp } from '../lib/vyosApi'
import { queueChanges } from '../store/pendingChanges'
import QueuedBadge from './QueuedBadge'

interface SettingsFormProps<V> {
  /** What the settings are of, such as "mDNS repeater". */
  target: string
  /** The values as they will be after the commit. */
  saved: V
  /** The values as they are on the router. */
  committed: V
  /** What to queue to turn `before` into `after`. */
  toOps: (before: V, after: V) => ConfigOp[]
  /** For a form that switches something on: has to stop rendering it, after
   * Cancel and after its changes are queued. */
  onClose?: () => void
  /** Keeps the buttons in view, for a form that is longer than the screen. */
  long?: boolean
  /** The fields. `submitted` turns true with the first attempt to submit:
   * from then on, empty required fields should show their error too. */
  children: (form: FormState<V>) => ReactNode
}

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** A form for settings that is always open on its page. It shows what is
 * queued, and keeps the fields that were edited when the data is refreshed. */
export default function SettingsForm<V extends object>({
  target,
  saved,
  committed,
  toOps,
  onClose,
  long,
  children,
}: SettingsFormProps<V>) {
  // Only what was edited. All other fields follow the configuration.
  const [edits, setEdits] = useState<Partial<V>>({})
  const [resets, setResets] = useState(0)
  const form = useRef<HTMLFormElement>(null)

  const values = { ...saved, ...edits }
  const { ops, hasField } = useOps(
    () => toOps(saved, values),
    (clean) => {
      const cleaned = clean(values, saved)
      const kept = (Object.keys(edits) as (keyof V)[]).filter((key) => !isSame(cleaned[key], saved[key]))
      setEdits(Object.fromEntries(kept.map((key) => [key, cleaned[key]])) as Partial<V>)
    },
  )
  const edited = Object.keys(edits).length > 0
  useUnqueuedInput(edited)

  const { submitted, onSubmit, clearSubmitted } = useCheckedSubmit(() => {
    if (ops.length > 0) {
      queueChanges(ops, onClose ? { kind: 'new', text: target } : { kind: 'changed', text: `${target} settings` })
    }
    reset()
    onClose?.()
  })

  const [opensOnDemand] = useState(onClose !== undefined)
  useEffect(() => {
    if (!opensOnDemand) return
    const trigger = document.activeElement
    firstField(form.current)?.focus()
    return () => {
      if (trigger instanceof HTMLElement) trigger.focus()
    }
  }, [opensOnDemand])

  function update<K extends keyof V>(key: K, value: V[K]) {
    setEdits((edits) => {
      const next = { ...edits, [key]: value }
      if (isSame(value, saved[key])) delete next[key]
      return next
    })
  }

  function reset() {
    setEdits({})
    setResets((n) => n + 1)
    clearSubmitted()
  }

  const isQueued = toOps(committed, saved).length > 0
  const isPending = ops.length > 0 && !onClose
  // Unlike `disabled`, this keeps the focus on the button.
  const inactive = !edited && !onClose ? { 'data-disabled': true, 'aria-disabled': true } : {}

  return (
    <Paper withBorder p="md" className="max-w-form">
      <form ref={form} noValidate onSubmit={onSubmit} aria-label={`${target} settings`}>
        <Fragment key={resets}>{children({ values, update, submitted, hasField })}</Fragment>
        <Group
          justify="flex-end"
          gap="xs"
          mt="md"
          className={
            long
              ? 'sticky bottom-2 z-10 rounded-lg border border-surface-border bg-surface-900 p-2 shadow-lg'
              : undefined
          }
        >
          {(isQueued || isPending) && (
            <Group gap="xs" mr="auto" w={{ base: '100%', xs: 'auto' }}>
              {isQueued && <QueuedBadge kind="changed">Changes queued</QueuedBadge>}
              {isPending && (
                <Text size="xs" c="dimmed">
                  Your input is not queued yet.
                </Text>
              )}
            </Group>
          )}
          <Button variant="default" onClick={onClose ?? reset} {...inactive}>
            {onClose ? 'Cancel' : 'Reset'}
          </Button>
          <Button type="submit" {...inactive}>
            Queue changes
          </Button>
        </Group>
      </form>
    </Paper>
  )
}
