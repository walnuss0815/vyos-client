import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, isRecord } from './configTree'
import { ipAddressError, numberError } from './fieldChecks'
import { compareNames } from './sortable'
import type { BgpNeighborState, ConfigOp } from './vyosApi'

export const bgpPath = (...rest: string[]) => ['protocols', 'bgp', ...rest]

const MAX_AS = 4294967294

// --- settings ---------------------------------------------------------------

export interface BgpSettings {
  systemAs: string
  routerId: string
}

export interface Bgp extends BgpSettings {
  enabled: boolean
}

const SETTINGS_PATHS: FieldPaths<BgpSettings> = { systemAs: ['system-as'], routerId: ['parameters', 'router-id'] }

export function parseBgp(protocols: unknown): Bgp {
  const bgp = child(protocols, 'bgp')
  return { ...readFields(bgp, { systemAs: '', routerId: '' }, SETTINGS_PATHS), enabled: bgp !== undefined }
}

export function bgpSettingsToOps(before: BgpSettings, after: BgpSettings): ConfigOp[] {
  return fieldOps(bgpPath(), before, after, SETTINGS_PATHS)
}

export const systemAsError = (input: string) => numberError(input, 1, MAX_AS)

export function remoteAsError(input: string): string | undefined {
  const value = input.trim()
  if (['', 'external', 'internal', 'auto'].includes(value) || !numberError(value, 1, MAX_AS)) return
  return `Enter a number from 1 to ${MAX_AS}, external, internal or auto.`
}

// --- neighbors and peer groups ----------------------------------------------

export type BgpPeerKind = 'neighbor' | 'peer-group'

export const BGP_FAMILIES = [
  { key: 'ipv4', label: 'IPv4', node: 'ipv4-unicast' },
  { key: 'ipv6', label: 'IPv6', node: 'ipv6-unicast' },
] as const

export type BgpFamily = (typeof BGP_FAMILIES)[number]['key']

/** The routes of one address family. Without its node, none are exchanged,
 * and with an empty one they are. */
export interface BgpPeerFamily {
  active: boolean
  nexthopSelf: boolean
  removePrivateAs: boolean
  softReconfiguration: boolean
  maximumPrefix: string
}

export interface BgpPeerValues {
  remoteAs: string
  /** Only neighbors can have one. */
  peerGroup: string
  description: string
  password: Secret
  shutdown: boolean
  passive: boolean
  ebgpMultihop: string
  updateSource: string
  ipv4: BgpPeerFamily
  ipv6: BgpPeerFamily
}

export interface BgpPeer extends BgpPeerValues {
  /** The address or interface of a neighbor, or the name of a group. */
  name: string
  hasPassword: boolean
  /** Where the remote AS and the peer group are, see linkPath. */
  link: string[]
}

type PeerFields = Omit<BgpPeerValues, 'remoteAs' | 'peerGroup' | BgpFamily>

const PEER_PATHS: FieldPaths<PeerFields> = {
  description: ['description'],
  password: ['password'],
  shutdown: ['shutdown'],
  passive: ['passive'],
  ebgpMultihop: ['ebgp-multihop'],
  updateSource: ['update-source'],
}

type LinkFields = Pick<BgpPeerValues, 'remoteAs' | 'peerGroup'>

const LINK_PATHS: FieldPaths<LinkFields> = { remoteAs: ['remote-as'], peerGroup: ['peer-group'] }

const FAMILY_PATHS: FieldPaths<BgpPeerFamily> = {
  active: [],
  nexthopSelf: ['nexthop-self'],
  removePrivateAs: ['remove-private-as'],
  softReconfiguration: ['soft-reconfiguration', 'inbound'],
  maximumPrefix: ['maximum-prefix'],
}

export const blankBgpPeerFamily = (): BgpPeerFamily => ({
  active: false,
  nexthopSelf: false,
  removePrivateAs: false,
  softReconfiguration: false,
  maximumPrefix: '',
})

export const blankBgpPeer = (): BgpPeerValues => ({
  remoteAs: '',
  peerGroup: '',
  description: '',
  password: undefined,
  shutdown: false,
  passive: false,
  ebgpMultihop: '',
  updateSource: '',
  ipv4: blankBgpPeerFamily(),
  ipv6: blankBgpPeerFamily(),
})

export const bgpPeerPath = (kind: BgpPeerKind, name: string) => bgpPath(kind, name)

/** Whether the neighbor is given by the interface it is connected to. */
export const isInterfaceNeighbor = (kind: BgpPeerKind, name: string) =>
  kind === 'neighbor' && name.trim() !== '' && !!ipAddressError(name.trim())

/** VyOS only accepts the remote AS and the group of a neighbor on an
 * interface below `interface`. */
function linkPath(kind: BgpPeerKind, name: string, node?: unknown): string[] {
  if (!isInterfaceNeighbor(kind, name)) return []
  const v6only = child(child(node, 'interface'), 'v6only')
  return Object.keys(isRecord(v6only) ? v6only : {}).length > 0 ? ['interface', 'v6only'] : ['interface']
}

export function parseBgpPeers(protocols: unknown, kind: BgpPeerKind): BgpPeer[] {
  const peers = child(child(protocols, 'bgp'), kind)
  return Object.entries(isRecord(peers) ? peers : {})
    .sort(([a], [b]) => compareNames(a, b))
    .map(([name, node]) => {
      const link = linkPath(kind, name, node)
      const family = (afi: string) =>
        readFields(child(child(node, 'address-family'), afi), blankBgpPeerFamily(), FAMILY_PATHS)
      return {
        ...blankBgpPeer(),
        ...readFields<PeerFields>(node, blankBgpPeer(), PEER_PATHS),
        ...readFields<LinkFields>(link.reduce(child, node), { remoteAs: '', peerGroup: '' }, LINK_PATHS),
        ipv4: family('ipv4-unicast'),
        ipv6: family('ipv6-unicast'),
        name,
        hasPassword: child(node, 'password') !== undefined,
        link,
      }
    })
}

export function bgpPeerToOps(
  kind: BgpPeerKind,
  name: string,
  before: BgpPeer | undefined,
  after: BgpPeerValues,
): ConfigOp[] {
  const base = bgpPeerPath(kind, name)
  const old = before ?? blankBgpPeer()
  const ops = [
    ...fieldOps<LinkFields>([...base, ...(before?.link ?? linkPath(kind, name))], old, after, LINK_PATHS),
    ...fieldOps<PeerFields>(base, old, after, PEER_PATHS),
    ...BGP_FAMILIES.flatMap(({ key, node }) =>
      fieldOps(
        [...base, 'address-family', node],
        old[key],
        after[key].active ? after[key] : blankBgpPeerFamily(),
        FAMILY_PATHS,
        [[]],
      ),
    ),
  ]
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}

/** The live prefixes of a neighbor: "IPv4: 3 received, 14 sent". */
export function describePrefixes({ families }: BgpNeighborState): string {
  return families
    .map(({ name, received, sent }) => {
      const label = { ipv4Unicast: 'IPv4', ipv6Unicast: 'IPv6' }[name] ?? name
      const count = (n: number, what: string) => `${n.toLocaleString('en')} ${what}`
      return `${label}: ${count(received, 'received')}${sent === undefined ? '' : `, ${count(sent, 'sent')}`}`
    })
    .join('; ')
}

// --- networks and redistribution ----------------------------------------------

export interface BgpNetwork {
  prefix: string
}

const familyOf = (prefix: string): BgpFamily => (prefix.includes(':') ? 'ipv6' : 'ipv4')

const familyNode = (family: BgpFamily) => BGP_FAMILIES.find(({ key }) => key === family)!.node

export const bgpNetworkPath = (prefix: string) =>
  bgpPath('address-family', familyNode(familyOf(prefix)), 'network', prefix)

export const bgpRedistributePath = (family: BgpFamily) => bgpPath('address-family', familyNode(family), 'redistribute')

export function parseBgpNetworks(protocols: unknown): BgpNetwork[] {
  return BGP_FAMILIES.flatMap(({ node }) => {
    const networks = ['bgp', 'address-family', node, 'network'].reduce(child, protocols)
    return Object.keys(isRecord(networks) ? networks : {})
      .sort(compareNames)
      .map((prefix) => ({ prefix }))
  })
}

export const BGP_REDISTRIBUTE_SOURCES: Record<BgpFamily, string[]> = {
  ipv4: ['babel', 'connected', 'isis', 'kernel', 'nhrp', 'ospf', 'rip', 'static'],
  ipv6: ['babel', 'connected', 'isis', 'kernel', 'nhrp', 'ospfv3', 'ripng', 'static'],
}
