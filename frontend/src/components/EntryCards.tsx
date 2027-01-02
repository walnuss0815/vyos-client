import { Button, Group, Paper, Stack, Text, Title, UnstyledButton } from '@mantine/core'
import IconChevronRight from '@tabler/icons-react/icons/IconChevronRight'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import type { Queued } from '../lib/queuedRows'
import EmptyState from './EmptyState'
import QueuedBadge from './QueuedBadge'

/** With more rows than this in all tables together, the cards start folded. */
const MAX_OPEN_ROWS = 50

interface EntryCardsProps<T> {
  /** Makes the address `#<anchor>-<name>` open and scroll to the card, as links of the search do. */
  anchor?: string
  /** Rows from queuedRows. */
  entries: Queued<T>[]
  /** The entry's unique name. */
  name: (entry: T) => string
  /** What an entry is, such as "route map". */
  kind: string
  /** Shown next to the name, such as a "Disabled" badge. */
  badges?: (entry: T) => ReactNode
  /** A line below the name, such as the description. */
  details?: (entry: T) => ReactNode
  /** What a row of the table is, such as "rule". */
  rowName: string
  rowCount: (entry: T) => number
  /** Opens the form for a new row. */
  onAddRow: (entry: T) => void
  /** Whether no row can be added now. Tell the user why. */
  isLocked?: (entry: T) => boolean
  /** RowActions for the entry itself. */
  actions?: (entry: Queued<T>) => ReactNode
  /** Leaves out an empty table, if many entries never have any rows. */
  hideEmpty?: boolean | ((entry: T) => boolean)
  /** An `embedded` DataTable. Only called for open cards. */
  table: (entry: T) => ReactNode
  /** Shown instead of cards, such as "No route maps yet." */
  empty: string
  /** The button that adds an entry, shown below `empty`. */
  emptyAction?: ReactNode
}

/** A card with a small table for each entry, for entries to compare. They can
 * be folded, so that many or long tables stay usable. */
export default function EntryCards<T>({ entries, empty, emptyAction, ...props }: EntryCardsProps<T>) {
  const rows = entries.reduce((sum, entry) => sum + props.rowCount(entry), 0)

  if (entries.length === 0) return <EmptyState action={emptyAction}>{empty}</EmptyState>
  return (
    <Stack gap="xs">
      {entries.map((entry) => (
        <EntryCard
          key={props.name(entry)}
          entry={entry}
          startOpen={rows <= MAX_OPEN_ROWS || entry.queued === 'new'}
          {...props}
        />
      ))}
    </Stack>
  )
}

interface EntryCardProps<T> extends Omit<EntryCardsProps<T>, 'entries' | 'empty' | 'emptyAction'> {
  entry: Queued<T>
  startOpen: boolean
}

function EntryCard<T>({
  entry,
  startOpen,
  anchor,
  name,
  kind,
  badges,
  details,
  rowName,
  rowCount,
  onAddRow,
  isLocked,
  actions,
  hideEmpty,
  table,
}: EntryCardProps<T>) {
  const card = useRef<HTMLDivElement>(null)
  const { hash } = useLocation()
  const isTarget = !!anchor && hash === `#${encodeURIComponent(`${anchor}-${name(entry)}`)}`
  const [open, setOpen] = useState(startOpen || isTarget)
  useEffect(() => {
    if (isTarget) card.current?.scrollIntoView()
  }, [isTarget])
  const deleted = entry.queued === 'deleted'
  const count = rowCount(entry)
  const hides = typeof hideEmpty === 'function' ? hideEmpty(entry) : hideEmpty
  const hasTable = !deleted && !(hides && count === 0)
  const title = name(entry)
  const detail = details?.(entry)

  return (
    <Paper ref={card} withBorder role="group" aria-label={`${kind} ${title}`} className="overflow-hidden">
      <Group justify="space-between" wrap="nowrap" gap="xs" px="sm" py={6}>
        <div className="min-w-0">
          <Group gap={6}>
            <Title order={3} size="sm" ff="monospace" td={deleted ? 'line-through' : undefined}>
              {!hasTable ? (
                title
              ) : (
                <UnstyledButton
                  ff="inherit"
                  fz="inherit"
                  fw="inherit"
                  aria-expanded={open}
                  onClick={() => setOpen(!open)}
                  className="flex items-center gap-1"
                  style={{ overflowWrap: 'anywhere' }}
                >
                  <IconChevronRight aria-hidden size={14} className={`shrink-0 ${open ? 'rotate-90' : ''}`} />
                  {title}
                </UnstyledButton>
              )}
            </Title>
            <Text size="xs" c="dimmed">
              {count} {count === 1 ? rowName : `${rowName}s`}
            </Text>
            {badges?.(entry)}
            {entry.queued && <QueuedBadge kind={entry.queued} />}
          </Group>
          {detail && (
            <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
              {detail}
            </Text>
          )}
        </div>
        <Group gap={2} wrap="nowrap" className="shrink-0">
          {!deleted && (
            <Button
              variant="subtle"
              size="compact-xs"
              aria-label={`Add ${rowName} to ${title}`}
              disabled={isLocked?.(entry)}
              onClick={() => {
                setOpen(true)
                onAddRow(entry)
              }}
            >
              Add {rowName}
            </Button>
          )}
          {actions?.(entry)}
        </Group>
      </Group>
      {open && hasTable && <div className="border-t border-surface-border">{table(entry)}</div>}
    </Paper>
  )
}
