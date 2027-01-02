import type { PendingChange } from '../store/pendingChanges'
import { asArray, isRecord } from './configTree'
import { maskValue } from './masking'
import type { ConfigOp } from './vyosApi'

export type QueuedStatus = 'new' | 'changed' | 'deleted'

/** A list row and what the queued changes do to it, if anything. */
export type Queued<T> = T & { queued?: QueuedStatus }

/** A single node, such as a service, as it will be after the commit. */
export type QueuedNode<T> = Queued<T> & {
  /** The same as it is on the router now. */
  committed: T
}

interface QueuedConfigOptions {
  /** The path `tree` was fetched from, such as ['vrf']. */
  root: string[]
  /** The committed configuration below `root`. */
  tree: unknown
  changes: PendingChange[]
}

interface QueuedRowsOptions<T> extends QueuedConfigOptions {
  /** Reads the rows from a tree like `tree`. For a nested list, it also
   * finds the parent: a queued change can create that too. */
  parse: (tree: unknown) => Queued<T>[]
  /** The full config path of a row's own node. */
  path: (row: T) => string[]
}

/** The rows of a single list, see `rows` of queuedConfig. */
export function queuedRows<T>({ parse, path, ...options }: QueuedRowsOptions<T>): Queued<T>[] {
  return queuedConfig(options).rows(parse, path)
}

/** Applies the queued changes to a part of the configuration, to read lists
 * and single nodes from it. Queued secrets are masked like committed ones. */
export function queuedConfig({ root, tree, changes }: QueuedConfigOptions) {
  const ops = changes.map((c) => c.op).filter((op) => op.path[0] === root[0])
  const committed = root.reduceRight<unknown>((node, key) => ({ [key]: node }), tree)
  const after = applyOps(committed, ops)
  const masked = applyOps(
    committed,
    ops.map((op) => (op.value ? { ...op, value: maskValue(op.path, op.value) } : op)),
  )

  const statusOf = (path: string[]) => statusBetween(get(committed, path), get(after, path))

  function withStatus<T>(value: T, path: string[]): Queued<T> {
    const queued = statusOf(path)
    return queued ? { ...value, queued } : (value as Queued<T>)
  }

  return {
    /**
     * The rows of a list as they will be after the commit, in the order
     * `parse` returns them. Rows queued for deletion are still included, with
     * their committed values.
     */
    rows<T>(parse: QueuedRowsOptions<T>['parse'], path: QueuedRowsOptions<T>['path']): Queued<T>[] {
      let shown = masked
      const copies: Copies = new Set()
      for (const row of parse(tree)) {
        if (statusOf(path(row)) === 'deleted') shown = update(shown, path(row), () => get(committed, path(row)), copies)
      }
      return parse(get(shown, root)).map((row) => withStatus(row, path(row)))
    },

    /**
     * What `parse` reads from the tree after the commit, and the status of
     * the node at `path`. A node queued for deletion is read as missing.
     */
    node<T extends object>(parse: (tree: unknown) => T, path: string[]): QueuedNode<T> {
      return { ...withStatus(parse(get(masked, root)), path), committed: parse(tree) }
    },
  }
}

/** The whole configuration as it will be after the commit. Parts that no
 * change touches stay the same objects. Contains queued secrets: mask the
 * values before showing them. */
export function applyChanges(tree: unknown, changes: PendingChange[]): unknown {
  return applyOps(
    tree,
    changes.map((c) => c.op),
  )
}

/** What the queue does to a node. */
export function statusBetween(before: unknown, after: unknown): QueuedStatus | undefined {
  if (before === undefined) return after === undefined ? undefined : 'new'
  if (after === undefined) return 'deleted'
  return isSame(before, after) ? undefined : 'changed'
}

/** The queued changes to drop to take back the deletion of the row at
 * `path`, including what was queued together with it. Another row whose
 * deletion also deleted their common parent stays deleted. */
export function changesDeleting(changes: PendingChange[], path: string[]): string[] {
  const lastSet = changes.findLastIndex((c) => c.op.op === 'set' && startsWith(fullPath(c.op), path))
  const covering = changes.slice(lastSet + 1).filter((c) => c.op.op === 'delete' && startsWith(path, fullPath(c.op)))
  const own = covering.filter((c) => fullPath(c.op).length === path.length).map(groupOf)
  const groups = covering.map(groupOf)
  const isOther = ({ op }: PendingChange) =>
    op.op === 'delete' && !startsWith(path, fullPath(op)) && !startsWith(fullPath(op), path)
  return changes.filter((c) => groups.includes(groupOf(c)) && (own.includes(groupOf(c)) || !isOther(c))).map((c) => c.id)
}

/** The queued changes to drop to get rid of the new row at `path`. Leaves
 * what was queued together with it, which can be the row's parent. */
export function changesBelow(changes: PendingChange[], path: string[]): string[] {
  return changes.filter((c) => startsWith(fullPath(c.op), path)).map((c) => c.id)
}

/** The queued changes to drop so that the node at `path` stays as it is on
 * the router: everything below it, and deletions of a parent with what was
 * queued together with them. */
export function changesAt(changes: PendingChange[], path: string[]): string[] {
  const groups = changes
    .filter((c) => c.op.op === 'delete' && startsWith(path, fullPath(c.op)))
    .map(groupOf)
  return changes.filter((c) => startsWith(fullPath(c.op), path) || groups.includes(groupOf(c))).map((c) => c.id)
}

/** Changes with the same result were queued by one user action. */
export function groupOf(change: PendingChange): string {
  return change.group ?? change.id
}

export function fullPath({ path, value }: ConfigOp): string[] {
  return value === undefined ? path : [...path, value]
}

export function startsWith(path: string[], prefix: string[]): boolean {
  return prefix.every((key, i) => path[i] === key)
}

/** The objects that a pass has made itself, and so may change. Copying a list
 * of rules again for each change of them takes seconds. */
type Copies = Set<unknown>

/** A copy of `tree` with the changes of `ops`. What they don't touch stays the
 * same objects. */
export function applyOps(tree: unknown, ops: ConfigOp[]): unknown {
  const copies: Copies = new Set()
  return ops.reduce((node, op) => applyTo(node, op, copies), tree)
}

export const applyOp = (tree: unknown, op: ConfigOp) => applyOps(tree, [op])

function applyTo(tree: unknown, { op, path, value, additive }: ConfigOp, copies: Copies): unknown {
  if (op === 'comment') return tree
  if (op === 'set') {
    return update(
      tree,
      path,
      (node) => {
        if (value === undefined) return node ?? {}
        // A name given as the value: `set vrf name red`.
        if (isRecord(node)) return update(node, [value], (named) => named ?? {}, copies)
        if (!additive && !Array.isArray(node)) return value
        const values = asArray(node)
        return values.includes(value) ? node : [...values, value]
      },
      copies,
    )
  }
  if (get(tree, path) === undefined) return tree
  return update(
    tree,
    path,
    (node) => {
      if (value === undefined) return undefined
      if (isRecord(node)) return update(node, [value], () => undefined, copies)
      const values = asArray(node).filter((v) => v !== value)
      return values.length > 0 ? values : undefined
    },
    copies,
  )
}

// Names are chosen by the user, so `constructor` must not find Object's.
export function get(tree: unknown, path: string[]): unknown {
  let node = tree
  for (const key of path) {
    if (!isRecord(node) || !Object.hasOwn(node, key)) return undefined
    node = node[key]
  }
  return node
}

/** `tree` with another node at `path`, or none for undefined. Changes the nodes
 * in `copies`, and copies the others on the way there. */
function update(tree: unknown, path: string[], change: (node: unknown) => unknown, copies: Copies): unknown {
  if (path.length === 0) return change(tree)
  const [key, ...rest] = path
  const parent = copies.has(tree) ? (tree as Record<string, unknown>) : { ...(isRecord(tree) ? tree : {}) }
  copies.add(parent)
  const node = update(get(parent, [key]), rest, change, copies)
  if (node === undefined) delete parent[key]
  // Not `parent[key] = node`, which does something else for `__proto__`.
  else Object.defineProperty(parent, key, { value: node, writable: true, enumerable: true, configurable: true })
  return parent
}

// VyOS returns a list with one value like a single value.
function isSame(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!isRecord(a) || !isRecord(b)) {
    return !isRecord(a) && !isRecord(b) && JSON.stringify(asArray(a)) === JSON.stringify(asArray(b))
  }
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && isSame(a[key], b[key]))
}
