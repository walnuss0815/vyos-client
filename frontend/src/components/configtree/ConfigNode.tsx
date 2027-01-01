import { Button, Group, Text, UnstyledButton } from '@mantine/core'
import IconChevronDown from '@tabler/icons-react/icons/IconChevronDown'
import IconChevronRight from '@tabler/icons-react/icons/IconChevronRight'
import { memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRevealed } from '../../hooks/useRevealed'
import { asArray, isRecord } from '../../lib/configTree'
import { isMaskedPath, maskValue } from '../../lib/masking'
import { changesAt, get, startsWith, statusBetween, type QueuedStatus } from '../../lib/queuedRows'
import { queueChanges, toggleDeletion, usePendingChangesStore } from '../../store/pendingChanges'
import { useSessionStore } from '../../store/session'
import DeleteAction from '../DeleteAction'
import QueuedBadge from '../QueuedBadge'
import RevealDialog from '../RevealDialog'
import RowAction from '../RowAction'
import AddNodeDrawer from './AddNodeDrawer'
import EditValueDrawer from './EditValueDrawer'
import { TreeLocked } from './treeLocked'

// Every row has several buttons, so thousands at once would be slow.
const MAX_SHOWN = 200

interface ConfigNodesProps {
  path: string[]
  /** The node at `path` on the router, undefined if it is new. */
  before: unknown
  /** The node after the commit, undefined if it is queued for deletion. Can
   * contain queued secrets. */
  after: unknown
  /** What the queue does to the node at `path`. */
  within?: QueuedStatus
  /** Where a link leads, from here: what is on the way starts expanded. Empty
   * for the node itself. */
  target?: string[]
}

/** The nodes below `path`, with what the queue does to them. */
export function ConfigNodes({ path, before, after, within, target }: ConfigNodesProps) {
  const [limit, setLimit] = useState(MAX_SHOWN)
  const names = [
    ...new Set([...(isRecord(before) ? Object.keys(before) : []), ...(isRecord(after) ? Object.keys(after) : [])]),
  ]
  const isTarget = (name: string) => name === target?.[0]
  // Queued changes must not be hidden.
  const shown = names.filter((name, i) => i < limit || isTarget(name) || get(before, [name]) !== get(after, [name]))

  return (
    <NodeList path={path} hidden={names.length - shown.length} onShowAll={() => setLimit(Infinity)}>
      {(within === 'deleted' ? names.filter((name, i) => i < limit || isTarget(name)) : shown).map((name) => (
        <ConfigNode
          key={name}
          parent={path}
          name={name}
          before={get(before, [name])}
          after={get(after, [name])}
          within={within}
          target={isTarget(name) ? target?.slice(1) : undefined}
        />
      ))}
    </NodeList>
  )
}

interface NodeListProps {
  path: string[]
  hidden: number
  onShowAll: () => void
  children: ReactNode
}

function NodeList({ path, hidden, onShowAll, children }: NodeListProps) {
  return (
    // Safari ignores lists without bullets unless they have the role.
    <ul
      role="list"
      aria-label={path.join(' ') || 'Configuration'}
      className={path.length > 0 ? 'ml-2.5 border-l border-surface-border pl-2' : undefined}
    >
      {children}
      {hidden > 0 && (
        <li>
          <Button variant="subtle" size="compact-xs" onClick={onShowAll}>
            Show {hidden} more
          </Button>
        </li>
      )}
    </ul>
  )
}

interface ConfigNodeProps extends Omit<ConfigNodesProps, 'path'> {
  parent: string[]
  name: string
}

const ConfigNode = memo(function ConfigNode({ parent, name, ...states }: ConfigNodeProps) {
  const path = useMemo(() => [...parent, name], [parent, name])
  const { before, after } = states

  if (isRecord(after === undefined ? before : after)) return <Branch path={path} {...states} />
  if (Array.isArray(before) || Array.isArray(after)) return <ListLeaf path={path} {...states} />
  return <Leaf path={path} {...states} />
})

function Branch({ path, before, after, within, target }: ConfigNodesProps) {
  const [expanded, setExpanded] = useState(target !== undefined)
  const [adding, setAdding] = useState(false)
  const locked = useContext(TreeLocked)
  const status = statusBetween(before, after)
  const isEmpty = Object.keys({ ...(before as object), ...(after as object) }).length === 0

  return (
    <li>
      <Row
        path={path}
        status={status}
        within={within}
        expanded={isEmpty ? undefined : expanded}
        onToggle={() => setExpanded(!expanded)}
        isTarget={target?.length === 0}
        actions={
          status !== 'deleted' && (
            <RowAction kind="add" target={path.join(' ')} disabled={locked} onClick={() => setAdding(true)} />
          )
        }
      />
      {expanded && !isEmpty && <ConfigNodes path={path} before={before} after={after} within={status} target={target} />}
      {adding && (
        <AddNodeDrawer
          path={path}
          node={after}
          onAdded={() => setExpanded(true)}
          onClose={() => setAdding(false)}
        />
      )}
    </li>
  )
}

function Leaf({ path, before, after, within }: ConfigNodesProps) {
  const [editing, setEditing] = useState(false)
  const locked = useContext(TreeLocked)
  const { revealed, setRevealed } = useRevealed(path)
  const [asking, setAsking] = useState(false)
  const status = statusBetween(before, after)
  const target = path.join(' ')
  const masked = isMaskedPath(path)
  // The backend only knows the value on the router.
  const canReveal = masked && (status === undefined || status === 'deleted')
  const current = canReveal ? revealed : undefined

  return (
    <li>
      <Row
        path={path}
        status={status}
        within={within}
        value={current ?? maskValue(path, String(after === undefined ? before : after))}
        actions={
          <>
            {canReveal &&
              (current === undefined ? (
                <RowAction kind="reveal" target={target} onClick={() => setAsking(true)} />
              ) : (
                <RowAction kind="hide" target={target} onClick={() => setRevealed(undefined)} />
              ))}
            {status === 'changed' && <UndoAction path={path} />}
            {status !== 'deleted' && (
              <RowAction kind="edit" target={target} disabled={locked} onClick={() => setEditing(true)} />
            )}
          </>
        }
      />
      {asking && <RevealDialog path={path} onRevealed={setRevealed} onClose={() => setAsking(false)} />}
      {editing && (
        <EditValueDrawer
          path={path}
          before={before}
          after={after}
          onClose={() => setEditing(false)}
        />
      )}
    </li>
  )
}

function ListLeaf({ path, before, after, within }: ConfigNodesProps) {
  const [adding, setAdding] = useState(false)
  const locked = useContext(TreeLocked)
  const [limit, setLimit] = useState(MAX_SHOWN)
  const status = statusBetween(before, after)
  const target = path.join(' ')
  const masked = isMaskedPath(path)
  const old = new Set(asArray(before))
  const now = new Set(asArray(after))
  // Several masked values look the same, so they must not become one.
  const values = [...asArray(before), ...asArray(after).filter((value) => !old.has(value))].map((value, i) => ({
    key: `${i} ${maskValue(path, value)}`,
    value,
    status: statusBetween(old.has(value) || undefined, now.has(value) || undefined),
  }))
  const shown = values.filter((value, i) => i < limit || (value.status && status !== 'deleted'))

  function toggle(value: string, valueStatus: QueuedStatus | undefined) {
    if (valueStatus) toggleDeletion(valueStatus, [...path, value], target)
    else queueChanges([{ op: 'delete', path, value }], { kind: 'deleted', text: `${target}: ${value}` })
  }

  return (
    <li>
      <Row
        path={path}
        status={status}
        within={within}
        isList
        actions={
          <>
            {status === 'changed' && <UndoAction path={path} />}
            {status !== 'deleted' && (
              <RowAction kind="add" target={target} disabled={locked} onClick={() => setAdding(true)} />
            )}
          </>
        }
      />
      <NodeList path={path} hidden={values.length - shown.length} onShowAll={() => setLimit(Infinity)}>
        {shown.map((item) => (
          <li key={item.key}>
            <RowFrame
              deleted={item.status === 'deleted'}
              badge={item.status !== status ? item.status : undefined}
              actions={
                // A masked value on the router can't be told apart from the
                // others, so only all of them together can be deleted.
                status !== 'deleted' &&
                (!masked || item.status === 'new') && (
                  <RowAction
                    kind={item.status === 'deleted' ? 'undo' : 'delete'}
                    target={`${target} ${maskValue(path, item.value)}`}
                    disabled={locked}
                    onClick={() => toggle(item.value, item.status)}
                  />
                )
              }
            >
              <Value indented masked={masked} deleted={item.status === 'deleted'}>
                {maskValue(path, item.value)}
              </Value>
            </RowFrame>
          </li>
        ))}
      </NodeList>
      {adding && <AddNodeDrawer path={path} node={after} onClose={() => setAdding(false)} />}
    </li>
  )
}

interface RowProps {
  path: string[]
  status: QueuedStatus | undefined
  within: QueuedStatus | undefined
  /** Undefined for a node that has nothing to expand. */
  expanded?: boolean
  onToggle?: () => void
  /** Already masked. */
  value?: string
  isList?: boolean
  /** Whether a link leads here. */
  isTarget?: boolean
  actions: ReactNode
}

/** The row of a node: name, value, marker and buttons. */
function Row({ path, status, within, expanded, onToggle, value, isList, isTarget, actions }: RowProps) {
  const user = useSessionStore((s) => s.user)
  const locked = useContext(TreeLocked)
  const target = path.join(' ')
  const name = path[path.length - 1]
  const deleted = status === 'deleted'
  const Chevron = expanded ? IconChevronDown : IconChevronRight

  function remove() {
    // Its values can also have been deleted one by one.
    if (isList && deleted) return <UndoAction path={path} />
    // The values of a list of secrets can't be told apart.
    if (isList && status !== 'new' && isMaskedPath(path)) {
      return (
        <Button
          variant="subtle"
          color="gray"
          size="compact-xs"
          aria-label={`Clear all values of ${target}`}
          disabled={locked}
          onClick={() => toggleDeletion(status, path, target)}
        >
          Clear all values
        </Button>
      )
    }
    return (
      <DeleteAction
        row={{ queued: status }}
        path={path}
        target={target}
        warning={lockoutWarning(path, user)}
        disabled={locked}
      />
    )
  }

  return (
    <RowFrame
      deleted={deleted}
      isTarget={isTarget}
      // Below a new or deleted node, everything is new or deleted.
      badge={status === 'changed' || status !== within ? status : undefined}
      actions={
        <>
          {actions}
          {within !== 'deleted' && remove()}
        </>
      }
    >
      {expanded === undefined ? (
        <Text span inherit c="dimmed" td={deleted ? 'line-through' : undefined} pl={18}>
          {name}
        </Text>
      ) : (
        <UnstyledButton
          onClick={onToggle}
          aria-expanded={expanded}
          ff="monospace"
          fz="inherit"
          td={deleted ? 'line-through' : undefined}
          className="inline-flex items-center gap-1 text-left wrap-anywhere"
        >
          <Chevron aria-hidden size={14} className="shrink-0" />
          {name}
        </UnstyledButton>
      )}
      {value !== undefined && (
        <Value deleted={deleted}>
          {value}
        </Value>
      )}
    </RowFrame>
  )
}

interface RowFrameProps {
  deleted: boolean
  isTarget?: boolean
  badge: QueuedStatus | undefined
  actions: ReactNode
  children: ReactNode
}

function RowFrame({ deleted, isTarget, badge, actions, children }: RowFrameProps) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (isTarget) row.current?.scrollIntoView({ block: 'center' })
  }, [isTarget])

  return (
    <Group
      ref={row}
      aria-current={isTarget || undefined}
      justify="space-between"
      wrap="nowrap"
      gap="xs"
      mih={30}
      px={4}
      className={`rounded ${isTarget ? 'bg-accent-600/15' : 'hover:bg-surface-800'}`}
      c={deleted ? 'dimmed' : undefined}
    >
      <Group gap="xs" ff="monospace" fz="xs" className="min-w-0" style={{ overflowWrap: 'anywhere' }}>
        {children}
        {badge && <QueuedBadge kind={badge} />}
      </Group>
      <Group gap={2} wrap="nowrap" className="shrink-0">
        {actions}
      </Group>
    </Group>
  )
}

interface ValueProps {
  deleted: boolean
  masked?: boolean
  indented?: boolean
  children: string
}

function Value({ deleted, masked, indented, children }: ValueProps) {
  return (
    <Text
      span
      inherit
      c={masked ? 'dimmed' : undefined}
      pl={indented ? 18 : undefined}
      td={deleted ? 'line-through' : undefined}
      className="min-w-0 whitespace-pre-wrap"
    >
      {children}
    </Text>
  )
}

/** Drops all queued changes of a value or a list. */
function UndoAction({ path }: { path: string[] }) {
  const locked = useContext(TreeLocked)
  return (
    <RowAction
      kind="undo"
      target={path.join(' ')}
      disabled={locked}
      onClick={() => {
        const { changes, removeMany } = usePendingChangesStore.getState()
        removeMany(changesAt(changes, path))
      }}
    />
  )
}

const API = ['service', 'https', 'api']

/** What stops working without the node at `path`, if it is needed to use
 * this app. */
function lockoutWarning(path: string[], user: string | null): string | undefined {
  const contains = (needed: string[]) => startsWith(needed, path)
  if (contains([...API, 'rest']) || contains([...API, 'keys']) || startsWith(path, [...API, 'keys'])) {
    return 'This app needs the HTTPS API of VyOS and its key. If you delete them, you lose access to this app after the commit.'
  }
  if (user && contains(['system', 'login', 'user', user, 'authentication', 'encrypted-password'])) {
    return `This includes the password of ${user}, your own user. After the commit, you can't sign in with it any more.`
  }
}
