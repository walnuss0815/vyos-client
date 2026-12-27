import { Alert, Anchor, Button, Group, Text, Title } from '@mantine/core'
import IconArrowLeft from '@tabler/icons-react/icons/IconArrowLeft'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Queued } from '../lib/queuedRows'
import { toggleDeletion } from '../store/pendingChanges'
import DeleteDialog from './DeleteDialog'
import QueuedBadge from './QueuedBadge'

interface EntryPageProps<T> {
  /** The page with the list. */
  back: { to: string; label: string }
  /** The name in the address, as useParams returns it. */
  name: string
  /** What the entry is, such as "container". */
  kind: string
  /** The entry's row from queuedRows, undefined if there is none. */
  row: Queued<T> | undefined
  /** The full config path of the entry's own node, unless VyOS always has it. */
  path?: string[]
  /** What stops working without it. Asks before deleting. */
  warning?: string
  /** Also asks before a new entry is dropped, if others in the queue need it. */
  warnNew?: boolean
  /** Shown next to the name, such as a "Disabled" badge. */
  badges?: ReactNode
  /** Buttons for the whole entry. */
  actions?: ReactNode
  /** Sections and SettingsForms. They can't be used while the entry is
   * queued for deletion. */
  children: (row: Queued<T>) => ReactNode
}

/** The page of one entry of a list, for entries with lists of their own.
 * Render it inside LoadState. */
export default function EntryPage<T>({
  back,
  name,
  kind,
  row,
  path,
  warning,
  warnNew,
  badges,
  actions,
  children,
}: EntryPageProps<T>) {
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const target = `${kind} ${name}`
  const deleted = row?.queued === 'deleted'
  const asksFirst = warning && !deleted && (warnNew || row?.queued !== 'new')

  function onDelete() {
    if (!path) return
    setAsking(false)
    toggleDeletion(row?.queued, path, target)
    // The list offers to restore it, and a new entry has no page anymore.
    if (!deleted) navigate(back.to)
  }

  return (
    <>
      <Anchor component={Link} to={back.to} size="xs" className="inline-flex items-center gap-1">
        <IconArrowLeft aria-hidden size={14} />
        {back.label}
      </Anchor>

      {row ? (
        <>
          <Group justify="space-between" mt={4} mb="md" mih={30}>
            <Group gap="xs">
              <Title order={2} size="h4" ff="monospace" style={{ overflowWrap: 'anywhere' }}>
                {name}
              </Title>
              {badges}
              {row.queued && <QueuedBadge kind={row.queued} />}
            </Group>
            <Group gap="xs">
              {!deleted && actions}
              {path && (
                <Button
                  variant={deleted ? 'default' : 'subtle'}
                  color={deleted ? undefined : 'red'}
                  aria-label={`${deleted ? 'Restore' : 'Delete'} ${target}`}
                  onClick={asksFirst ? () => setAsking(true) : onDelete}
                >
                  {deleted ? 'Restore' : 'Delete'}
                </Button>
              )}
            </Group>
          </Group>
          {deleted && (
            <Alert color="red" mb="md" py="xs">
              This {kind} will be deleted with the next commit. Restore it to change it.
            </Alert>
          )}
          {asking && warning && (
            <DeleteDialog target={target} warning={warning} onDelete={onDelete} onClose={() => setAsking(false)} />
          )}
          <fieldset disabled={deleted} className="min-w-0">
            {children(row)}
          </fieldset>
        </>
      ) : (
        <Text c="dimmed" mt="md">
          There is no {target}.
        </Text>
      )}
    </>
  )
}
