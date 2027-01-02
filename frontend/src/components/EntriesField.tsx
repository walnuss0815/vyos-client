import { ActionIcon, Button, Input, Paper, Stack, Text, Tooltip } from '@mantine/core'
import IconPlus from '@tabler/icons-react/icons/IconPlus'
import IconX from '@tabler/icons-react/icons/IconX'
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { onEnter } from '../lib/onEnter'
import { randomHex } from '../lib/randomKeys'
import Fieldset from './Fieldset'

interface EntriesFieldProps<E> {
  legend: string
  /** See Fieldset. */
  help?: string
  /** What one entry is, such as "next hop". */
  entryName: string
  entries: E[]
  onChange: (entries: E[]) => void
  /** The values of an added entry, for example with the next free number. */
  blank: () => E
  /** What is wrong with the list as a whole, such as a missing entry. */
  error?: ReactNode
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
  /** The fields of one entry. The one with its name or number has to be
   * `locked` unless `isNew`: for VyOS, another name is another entry, and
   * the options that the form doesn't know would be lost. */
  children: (entry: E, update: (values: Partial<E>) => void, isNew: boolean) => ReactNode
}

/** A list in a form whose entries have a few fields each, such as the next
 * hops of a route. Enter in a text field adds an entry. */
export default function EntriesField<E extends object>({
  legend,
  help,
  entryName,
  entries,
  onChange,
  blank,
  error,
  hidden,
  children,
}: EntriesFieldProps<E>) {
  // Keeps the state of the fields with their entry when another is removed.
  const [rows, setRows] = useState(() => entries.map(() => newRow(false)))
  if (rows.length !== entries.length) setRows(entries.map(() => newRow(false)))

  const list = useRef<HTMLDivElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const errorId = useId()
  if (hidden) return null

  function add() {
    flushSync(() => {
      setRows([...rows, newRow(true)])
      onChange([...entries, blank()])
    })
    list.current?.lastElementChild?.querySelector<HTMLElement>('input, select, textarea')?.focus()
  }

  function remove(index: number) {
    setRows(rows.filter((_, i) => i !== index))
    onChange(entries.filter((_, i) => i !== index))
    addButton.current?.focus({ preventScroll: true })
  }

  function onKeyDown(e: KeyboardEvent) {
    const inTextField = e.target instanceof HTMLInputElement && e.target.type !== 'checkbox'
    if (inTextField && !e.defaultPrevented) onEnter(add)(e)
  }

  return (
    <Fieldset legend={legend} help={help}>
      <Stack gap="xs" align="stretch">
        {entries.length === 0 && (
          <Text size="xs" c="dimmed">
            None
          </Text>
        )}
        <Stack ref={list} gap="xs" onKeyDown={onKeyDown} className="empty:hidden">
          {entries.map((entry, index) => (
            <Paper
              key={rows[index]?.id ?? index}
              withBorder
              p="xs"
              role="group"
              aria-label={`${entryName} ${index + 1}`}
              className="flex items-start gap-2"
            >
              <div className="min-w-0 grow">
                {children(
                  entry,
                  (values) => onChange(entries.map((other, i) => (i === index ? { ...other, ...values } : other))),
                  rows[index]?.isNew ?? false,
                )}
              </div>
              <Tooltip label="Remove">
                <ActionIcon size="sm" aria-label={`Remove ${entryName} ${index + 1}`} onClick={() => remove(index)}>
                  <IconX aria-hidden size={14} stroke={1.75} />
                </ActionIcon>
              </Tooltip>
            </Paper>
          ))}
        </Stack>
        {error && (
          <Input.Error id={errorId} size="xs">
            {error}
          </Input.Error>
        )}
        <Button
          ref={addButton}
          variant="default"
          size="compact-xs"
          className="self-start"
          leftSection={<IconPlus aria-hidden size={12} />}
          // Marks the button as the place to focus for a failed submit.
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onClick={add}
        >
          Add {entryName}
        </Button>
      </Stack>
    </Fieldset>
  )
}

const newRow = (isNew: boolean) => ({ id: randomHex(16), isNew })
