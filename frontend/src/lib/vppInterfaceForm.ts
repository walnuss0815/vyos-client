import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child, isFlagPresent } from './configTree'
import { ipAddressError } from './fieldChecks'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'
import type { ConfigOp } from './vyosApi'

/** Lists and other values that aren't in the table of paths. */
interface Extra<E> {
  blank: E
  parse: (node: unknown) => E
  toOps: (path: string[], before: E, after: E) => ConfigOp[]
}

const NOTHING: Extra<object> = { blank: {}, parse: () => ({}), toOps: () => [] }

function formatOf<O extends object, E extends object>(
  own: O,
  paths: FieldPaths<O>,
  extra: Extra<E>,
): InterfaceFormat<InterfaceOptions & O & E> {
  const blank = { ...blankInterfaceOptions, ...own, ...extra.blank }
  return {
    blank,
    parse: (node) => ({ ...parseInterfaceOptions(node), ...readFields(node, own, paths), ...extra.parse(node) }),
    toOps: (path, before, after) =>
      withNode(path, before, [
        ...fieldOps<O>(path, before ?? blank, after, paths),
        ...interfaceOptionOps(path, before ?? blank, after),
        ...extra.toOps(path, before ?? blank, after),
      ]),
  }
}

// --- VLANs ---------------------------------------------------------------------

export interface VppVlan {
  id: string
  description: string
  addresses: string[]
  mtu: string
  disabled: boolean
}

interface WithVlans {
  vlans: VppVlan[]
}

const VLANS = {
  id: 'id' as const,
  blank: { description: '', addresses: [], mtu: '', disabled: false },
  fields: { description: ['description'], addresses: ['address'], mtu: ['mtu'], disabled: ['disable'] },
}

export const blankVlan = (): VppVlan => ({ id: '', ...VLANS.blank })

const withVlans: Extra<WithVlans> = {
  blank: { vlans: [] },
  parse: (node) => ({ vlans: readEntries<VppVlan, 'id'>(child(node, 'vif'), VLANS) }),
  toOps: (path, before, after) =>
    entryOps<VppVlan, 'id'>({ ...VLANS, path: [...path, 'vif'], before: before.vlans, after: after.vlans }),
}

// --- the types -----------------------------------------------------------------

interface BondFields {
  members: string[]
  mode: string
  hashPolicy: string
}

export type VppBond = InterfaceOptions & BondFields & WithVlans

export const VPP_BOND_MODES = ['802.3ad', 'active-backup', 'broadcast', 'round-robin', 'xor-hash']
export const VPP_HASH_POLICIES = ['layer2', 'layer2+3', 'layer3+4']

export const vppBondFormat = formatOf<BondFields, WithVlans>(
  { members: [], mode: '', hashPolicy: '' },
  { members: ['member', 'interface'], mode: ['mode'], hashPolicy: ['hash-policy'] },
  withVlans,
)

interface VppBridgeMember {
  name: string
  /** The loopback interface with the addresses of the router in the bridge. */
  bvi: boolean
}

interface BridgeFields {
  members: VppBridgeMember[]
}

export type VppBridge = InterfaceOptions & BridgeFields

const BRIDGE_MEMBERS = { id: 'name' as const, blank: { bvi: false }, fields: { bvi: ['bvi'] } }

export const vppBridgeFormat = formatOf<object, BridgeFields>({}, {}, {
  blank: { members: [] },
  parse: (node) => ({
    members: readEntries<VppBridgeMember, 'name'>(child(child(node, 'member'), 'interface'), BRIDGE_MEMBERS),
  }),
  toOps: (path, before, after) =>
    entryOps<VppBridgeMember, 'name'>({
      ...BRIDGE_MEMBERS,
      path: [...path, 'member', 'interface'],
      before: before.members,
      after: after.members,
    }),
})

interface TunnelFields {
  source: string
  remote: string
}

const TUNNEL_BLANK: TunnelFields = { source: '', remote: '' }
const TUNNEL_PATHS: FieldPaths<TunnelFields> = { source: ['source-address'], remote: ['remote'] }

export type VppTunnel = InterfaceOptions & TunnelFields

export const vppIpipFormat = formatOf<TunnelFields, object>(TUNNEL_BLANK, TUNNEL_PATHS, NOTHING)

interface GreFields extends TunnelFields {
  kind: string
  key: Secret
}

interface GreKey {
  isSet: { key: boolean }
}

export type VppGre = InterfaceOptions & GreFields & GreKey

export const GRE_KINDS = { l3: 'IP packets', teb: 'Ethernet, for bridges', erspan: 'ERSPAN, for copies of traffic' }

export const vppGreFormat = formatOf<GreFields, GreKey>(
  { ...TUNNEL_BLANK, kind: '', key: undefined },
  { ...TUNNEL_PATHS, kind: ['tunnel-type'], key: ['key'] },
  { blank: { isSet: { key: false } }, parse: (node) => ({ isSet: { key: isFlagPresent(node, 'key') } }), toOps: () => [] },
)

interface VxlanFields extends TunnelFields {
  vni: string
}

export type VppVxlan = InterfaceOptions & VxlanFields

export const vppVxlanFormat = formatOf<VxlanFields, object>(
  { ...TUNNEL_BLANK, vni: '' },
  { ...TUNNEL_PATHS, vni: ['vni'] },
  NOTHING,
)

export const vppLoopbackFormat = formatOf<object, WithVlans>({}, {}, withVlans)

interface CrossConnectFields {
  members: string[]
}

export type VppCrossConnect = InterfaceOptions & CrossConnectFields

export const vppCrossConnectFormat = formatOf<CrossConnectFields, object>(
  { members: [] },
  { members: ['member', 'interface'] },
  NOTHING,
)

// --- checks ----------------------------------------------------------------------

export function tunnelEndErrors({ source, remote }: TunnelFields, submitted: boolean) {
  const [from, to] = [source.trim(), remote.trim()]
  return {
    source: from ? ipAddressError(from) : submitted && 'Enter an address of this router.',
    remote: !to
      ? submitted && 'Enter the address of the other side.'
      : (ipAddressError(to) ??
        (from === to
          ? 'Has to be another one than the local address.'
          : from.includes(':') !== to.includes(':') && from
            ? 'Both addresses have to be IPv4 or IPv6.'
            : undefined)),
  }
}

/** Why `name` can't be a member of a group of this kind, apart from its use
 * elsewhere. */
export function memberError(kind: 'bond' | 'bridge' | 'cross-connect', name: string, cards: string[]): string | undefined {
  const isCard = cards.includes(name)
  if (kind === 'bond') return isCard ? undefined : `${name} is not a card of VPP.`
  if (name.startsWith('vpp')) {
    const isPossible = kind === 'bridge' ? /^vpp(bond|gre|lo|vxlan)\d/ : /^vpp(gre|ipip|vxlan)\d/
    return isPossible.test(name) ? undefined : `${name} can't be a member of a ${kind}.`
  }
  const card = name.split('.')[0]
  if (kind === 'bridge' && name !== card && cards.includes(card)) return 'A VLAN of a card is not possible here.'
  return cards.includes(card) ? undefined : `${name} doesn't belong to VPP.`
}
