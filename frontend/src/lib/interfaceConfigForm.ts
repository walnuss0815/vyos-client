import { entryOps, fieldOps, readFields, type FieldPaths } from './configOps'
import { child, isRecord } from './configTree'
import { hostAddressError } from './fieldChecks'
import type { ConfigOp } from './vyosApi'

/** The options that all interfaces and their VLANs have. */
export interface InterfaceValues {
  description: string
  disabled: boolean
  /** Addresses with a prefix length, "dhcp" and "dhcpv6". */
  addresses: string[]
  vrf: string
  mtu: string
  mac: string
}

export const blankInterface: InterfaceValues = {
  description: '',
  disabled: false,
  addresses: [],
  vrf: '',
  mtu: '',
  mac: '',
}

export const INTERFACE_PATHS: FieldPaths<InterfaceValues> = {
  description: ['description'],
  disabled: ['disable'],
  addresses: ['address'],
  vrf: ['vrf'],
  mtu: ['mtu'],
  mac: ['mac'],
}

/** How to read an interface from the configuration and what to queue for it. */
export interface InterfaceFormat<V extends InterfaceValues> {
  blank: V
  /** Reads the options from the interface's node. */
  parse: (node: unknown) => V
  /** `path` is the interface's node. `before` is undefined for a new one. */
  toOps: (path: string[], before: V | undefined, after: V) => ConfigOp[]
}

/** An interface or VLAN with only the common options. */
export const plainFormat: InterfaceFormat<InterfaceValues> = {
  blank: blankInterface,
  parse: (node) => readFields(node, blankInterface, INTERFACE_PATHS),
  toOps: (path, before, after) =>
    withNode(path, before, fieldOps(path, before ?? blankInterface, after, INTERFACE_PATHS)),
}

/** A new interface without any options has to be created on its own. */
export function withNode(path: string[], before: unknown, ops: ConfigOp[]): ConfigOp[] {
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

// --- bonding ---------------------------------------------------------------

export const BOND_MODES = [
  '802.3ad',
  'active-backup',
  'broadcast',
  'round-robin',
  'transmit-load-balance',
  'adaptive-load-balance',
  'xor-hash',
]
export const BOND_HASH_POLICIES = ['layer2', 'layer2+3', 'layer3+4', 'encap2+3', 'encap3+4']

export interface BondValues extends InterfaceValues {
  members: string[]
  /** Empty for the default, 802.3ad. */
  mode: string
  primary: string
  hashPolicy: string
  lacpRate: string
  minLinks: string
}

const blankBond: BondValues = {
  ...blankInterface,
  members: [],
  mode: '',
  primary: '',
  hashPolicy: '',
  lacpRate: '',
  minLinks: '',
}

const BOND_PATHS: FieldPaths<BondValues> = {
  ...INTERFACE_PATHS,
  members: ['member', 'interface'],
  mode: ['mode'],
  primary: ['primary'],
  hashPolicy: ['hash-policy'],
  lacpRate: ['lacp-rate'],
  minLinks: ['min-links'],
}

export const bondFormat: InterfaceFormat<BondValues> = {
  blank: blankBond,
  parse: (node) => readFields(node, blankBond, BOND_PATHS),
  toOps: (path, before, after) => withNode(path, before, fieldOps(path, before ?? blankBond, after, BOND_PATHS)),
}

/** VyOS only accepts a primary member that is one, and only in some modes. */
export function primaryError({ primary, mode, members }: BondValues): string | undefined {
  if (!primary) return
  if (!['active-backup', 'transmit-load-balance', 'adaptive-load-balance'].includes(mode)) {
    return 'Only possible with active-backup, transmit-load-balance and adaptive-load-balance.'
  }
  if (!members.includes(primary)) return `${primary} is not a member.`
}

// --- bridge ----------------------------------------------------------------

export interface BridgeMember {
  name: string
  priority: string
  cost: string
}

export interface BridgeValues extends InterfaceValues {
  members: BridgeMember[]
  stp: boolean
  vlanAware: boolean
  vlanProtocol: string
}

const blankBridge: BridgeValues = {
  ...blankInterface,
  members: [],
  stp: false,
  vlanAware: false,
  vlanProtocol: '',
}

const BRIDGE_PATHS: FieldPaths<BridgeValues> = {
  ...INTERFACE_PATHS,
  stp: ['stp'],
  vlanAware: ['enable-vlan'],
  vlanProtocol: ['protocol'],
}

const blankMember = { priority: '', cost: '' }
const MEMBER_PATHS: FieldPaths<typeof blankMember> = { priority: ['priority'], cost: ['cost'] }

export const newBridgeMember = (): BridgeMember => ({ name: '', ...blankMember })

export const bridgeFormat: InterfaceFormat<BridgeValues> = {
  blank: blankBridge,
  parse: (node) => {
    const members = child(child(node, 'member'), 'interface')
    return {
      ...readFields(node, blankBridge, BRIDGE_PATHS),
      members: Object.entries(isRecord(members) ? members : {}).map(([name, options]) => ({
        name,
        ...readFields(options, blankMember, MEMBER_PATHS),
      })),
    }
  },
  toOps: (path, before, after) =>
    withNode(path, before, [
      ...fieldOps(path, before ?? blankBridge, after, BRIDGE_PATHS),
      ...entryOps<BridgeMember, 'name'>({
        path: [...path, 'member', 'interface'],
        id: 'name',
        before: before?.members ?? [],
        after: after.members,
        blank: blankMember,
        fields: MEMBER_PATHS,
      }),
    ]),
}

// --- checks ----------------------------------------------------------------

/** An address for a type of interface that can't use DHCP. */
export function staticAddressError(input: string): string | undefined {
  if (!input.includes('/')) return 'Enter an address with a prefix length like 192.0.2.1/24.'
  return hostAddressError(input)
}

export function interfaceAddressError(input: string): string | undefined {
  if (['dhcp', 'dhcpv6'].includes(input)) return
  if (!input.includes('/')) return 'Enter an address with a prefix length like 192.0.2.1/24, dhcp or dhcpv6.'
  return hostAddressError(input)
}

export function macError(input: string): string | undefined {
  const value = input.trim()
  if (value && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(value)) return 'Enter a MAC address like 00:53:00:12:34:56.'
}
