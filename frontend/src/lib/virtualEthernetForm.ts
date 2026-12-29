import { child, childEntries } from './configTree'
import { fieldOps, readFields, type FieldPaths } from './configOps'
import { formatWith, type InterfaceFormat } from './interfaceConfigForm'
import type { InterfaceOptions } from './interfaceOptions'
import { interfacePath } from './interfaceParse'
import type { ConfigOp } from './vyosApi'

/** One end of a virtual cable. */
export type VirtualEthernetValues = InterfaceOptions & {
  /** The other end. */
  peer: string
  namespace: string
}

const single = formatWith({ peer: '', namespace: '' }, { peer: ['peer-name'], namespace: ['netns'] })

export const virtualEthernetFormat: InterfaceFormat<VirtualEthernetValues> = {
  ...single,
  toOps(path, before, after) {
    const peer = after.peer.trim()
    // The two ends have to name each other. This also adds the other one.
    const other: ConfigOp[] =
      peer && peer !== before?.peer
        ? [{ op: 'set', path: [...interfacePath('virtual-ethernet', peer), 'peer-name'], value: path.at(-1)! }]
        : []
    return [...single.toOps(path, before, after), ...other]
  },
}

type End = VirtualEthernetValues & { name: string }

/** What is wrong with the other end of `name`. `others` are the other ends. */
export function peerError(peer: string, name: string, others: End[]): string | undefined {
  if (!peer.trim()) return
  if (!/^veth\d+$/.test(peer.trim())) return 'Use "veth" and a number, like veth1.'
  if (peer.trim() === name) return 'Enter another name than for this end.'
  const taken = others.find((other) => other.name === peer.trim())?.peer
  if (taken && taken !== name) return `${peer.trim()} is already connected to ${taken}.`
}

/** What keeps VyOS from accepting the cables. */
export function cableProblems(ends: End[]): string[] {
  return ends.flatMap(({ name, peer }) => {
    if (!peer) return [`${name} needs another end.`]
    const other = ends.find((other) => other.name === peer)
    if (!other) return [`${name} is still connected to ${peer}. Delete ${name} too, or add ${peer} again.`]
    return other.peer === name ? [] : [`${name} is connected to ${peer}, but ${peer} to ${other.peer || 'nothing'}.`]
  })
}

// --- network namespaces -----------------------------------------------------------

export interface Namespace {
  name: string
  description: string
}

export const blankNamespace: Namespace = { name: '', description: '' }
export const namespacePath = (name: string) => ['netns', 'name', name]

const NAMESPACE_PATHS: FieldPaths<Omit<Namespace, 'name'>> = { description: ['description'] }

export const parseNamespaces = (netns: unknown): Namespace[] =>
  childEntries(netns, 'name').map(([name, node]) => ({ ...readFields<Omit<Namespace, 'name'>>(node, blankNamespace, NAMESPACE_PATHS), name }))

export function namespaceToOps(before: Namespace | undefined, after: Namespace): ConfigOp[] {
  const path = namespacePath(after.name.trim())
  const ops = fieldOps<Omit<Namespace, 'name'>>(path, before ?? blankNamespace, after, NAMESPACE_PATHS)
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

/** The interfaces in a namespace. `interfaces` is the configuration of all. */
export const namespaceUsers = (namespace: string, interfaces: unknown): string[] =>
  ['virtual-ethernet', 'dummy'].flatMap((type) =>
    childEntries(interfaces, type)
      .filter(([, node]) => child(node, 'netns') === namespace)
      .map(([name]) => name),
  )

export const namespaceNameError = (name: string) =>
  /^[\w-]{1,100}$/.test(name) ? undefined : 'Use only letters, digits, - and _.'
