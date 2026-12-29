import { entryOps, fieldOps, readFields, type FieldPaths } from './configOps'
import { child, entriesOf } from './configTree'
import { blankEapol, eapolOps, parseEapol, type EapolValues } from './eapol'
import { hostAddressError, newNameError, numberError } from './fieldChecks'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'
import type { VlanId, VlanType } from './interfaceParse'
import type { Queued } from './queuedRows'
import type { ConfigOp } from './vyosApi'

/** How to read an interface from the configuration and what to queue for it. */
export interface InterfaceFormat<V extends InterfaceOptions> {
  blank: V
  /** Reads the options from the interface's node. */
  parse: (node: unknown) => V
  /** `path` is the interface's node. `before` is undefined for a new one. */
  toOps: (path: string[], before: V | undefined, after: V) => ConfigOp[]
}

/** An interface or VLAN with only the common options. */
export const plainFormat: InterfaceFormat<InterfaceOptions> = {
  blank: blankInterfaceOptions,
  parse: parseInterfaceOptions,
  toOps: (path, before, after) =>
    withNode(path, before, interfaceOptionOps(path, before ?? blankInterfaceOptions, after)),
}

/** The format of a type with options of its own that are single fields. */
export const formatWith = <F extends object>(
  own: F,
  paths: FieldPaths<F>,
): InterfaceFormat<InterfaceOptions & F> => {
  const blank = { ...blankInterfaceOptions, ...own }
  return {
    blank,
    parse: (node) => ({ ...parseInterfaceOptions(node), ...readFields(node, own, paths) }),
    toOps: (path, before, after) =>
      withNode(path, before, [
        ...fieldOps<F>(path, before ?? blank, after, paths),
        ...interfaceOptionOps(path, before ?? blank, after),
      ]),
  }
}

/** A new interface without any options has to be created on its own. */
export function withNode(path: string[], before: unknown, ops: ConfigOp[]): ConfigOp[] {
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

// --- VLANs -----------------------------------------------------------------

export interface VlanValues extends InterfaceOptions {
  /** Priorities as "from:to" pairs, such as "0:1 1:6". */
  ingressQos: string
  egressQos: string
  type: VlanType
  /** The number of the outer VLAN, for a new one inside it. */
  outer: string
  /** The kind of tag of an outer VLAN, empty for the default, 802.1ad. */
  protocol: string
}

type VlanFields = Pick<VlanValues, 'ingressQos' | 'egressQos' | 'protocol'>

const blankVlan: VlanValues = {
  ...blankInterfaceOptions,
  ingressQos: '',
  egressQos: '',
  type: 'vif',
  outer: '',
  protocol: '',
}
const VLAN_PATHS: FieldPaths<VlanFields> = {
  ingressQos: ['ingress-qos'],
  egressQos: ['egress-qos'],
  protocol: ['protocol'],
}

export const vlanFormat: InterfaceFormat<VlanValues> = {
  blank: blankVlan,
  parse: (node) => ({
    ...blankVlan,
    ...readFields<VlanFields>(node, blankVlan, VLAN_PATHS),
    ...parseInterfaceOptions(node),
  }),
  toOps(path, before, after) {
    // What was entered before another type was chosen.
    const { ingressQos, egressQos, protocol } = after
    const own = {
      ...(after.type === 'vif' ? { ingressQos, egressQos } : { ingressQos: '', egressQos: '' }),
      protocol: after.type === 'vif-s' ? protocol : '',
    }
    return withNode(path, before, [
      ...interfaceOptionOps(path, before ?? blankVlan, after),
      ...fieldOps<VlanFields>(path, before ?? blankVlan, own, VLAN_PATHS),
    ])
  },
}

/** The full number of a new VLAN, such as 100.200 for one in VLAN 100. */
export const newVlanId = (id: string, { type, outer }: VlanValues) => (type === 'vif-c' ? `${outer.trim()}.${id}` : id)

const isVlanNumber = (id: string) => id !== '' && !/^0\d/.test(id) && !numberError(id, 0, 4094)

/** What is wrong with the number of a new VLAN. `vlans` are the others of the
 * `parent`. */
export function vlanIdError(id: string, values: VlanValues, parent: string, vlans: Queued<VlanId>[]): string | undefined {
  if (!isVlanNumber(id)) return 'Enter a number from 0 to 4094.'
  const name = `${parent}.${newVlanId(id, values)}`
  if (name.length > 15) return `Linux allows 15 characters, and ${name} is longer.`
  return newNameError(
    `VLAN ${newVlanId(id, values)}`,
    vlans.map((vlan) => ({ name: `VLAN ${vlan.id}`, queued: vlan.queued })),
  )
}

/** What is wrong with the outer VLAN of a new one. `normal` are the numbers of
 * the normal VLANs: an interface can't have both with the same number. */
export function outerVlanError(input: string, normal: string[]): string | undefined {
  const outer = input.trim()
  if (!isVlanNumber(outer)) return 'Enter the number of the outer VLAN, from 0 to 4094.'
  if (normal.includes(outer)) return `VLAN ${outer} is a normal one, without others inside.`
}

/** VyOS accepts more, and then fails when it creates the VLAN. */
export function qosMapError(input: string): string | undefined {
  if (input.trim() && !/^[0-7]+:[0-7]+( +[0-7]+:[0-7]+)*$/.test(input.trim())) {
    return 'Enter pairs like 0:1 1:6, with numbers from 0 to 7.'
  }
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

export interface BondValues extends InterfaceOptions {
  members: string[]
  /** Empty for the default, 802.3ad. */
  mode: string
  primary: string
  hashPolicy: string
  lacpRate: string
  minLinks: string
  systemMac: string
  /** In milliseconds, 0 for never. */
  linkInterval: string
  arpInterval: string
  arpTargets: string[]
  evpnUplink: boolean
  evpnSegment: string
  evpnSystemMac: string
  evpnPreference: string
  eapol: EapolValues
}

const blankBond: BondValues = {
  ...blankInterfaceOptions,
  members: [],
  mode: '',
  primary: '',
  hashPolicy: '',
  lacpRate: '',
  minLinks: '',
  systemMac: '',
  linkInterval: '',
  arpInterval: '',
  arpTargets: [],
  evpnUplink: false,
  evpnSegment: '',
  evpnSystemMac: '',
  evpnPreference: '',
  eapol: blankEapol,
}

type BondFields = Omit<BondValues, keyof InterfaceOptions | 'eapol'>

const BOND_PATHS: FieldPaths<BondFields> = {
  members: ['member', 'interface'],
  mode: ['mode'],
  primary: ['primary'],
  hashPolicy: ['hash-policy'],
  lacpRate: ['lacp-rate'],
  minLinks: ['min-links'],
  systemMac: ['system-mac'],
  linkInterval: ['mii-mon-interval'],
  arpInterval: ['arp-monitor', 'interval'],
  arpTargets: ['arp-monitor', 'target'],
  evpnUplink: ['evpn', 'uplink'],
  evpnSegment: ['evpn', 'es-id'],
  evpnSystemMac: ['evpn', 'es-sys-mac'],
  evpnPreference: ['evpn', 'es-df-pref'],
}

export const bondFormat: InterfaceFormat<BondValues> = {
  blank: blankBond,
  parse: (node) => ({
    ...readFields<BondFields>(node, blankBond, BOND_PATHS),
    ...parseInterfaceOptions(node),
    eapol: parseEapol(node),
  }),
  toOps: (path, before, after) =>
    withNode(path, before, [
      ...interfaceOptionOps(path, before ?? blankBond, after),
      ...fieldOps<BondFields>(path, before ?? blankBond, after, BOND_PATHS),
      ...eapolOps(path, before?.eapol ?? blankEapol, after.eapol),
    ]),
}

export const isLacp = ({ mode }: BondValues) => ['', '802.3ad'].includes(mode)

/** Whether the bond can ask other devices with ARP if a member works. */
export const canMonitorArp = ({ mode }: BondValues) =>
  ['active-backup', 'broadcast', 'round-robin', 'xor-hash'].includes(mode)

/** With both checks, the next commit that changes the bond stops the one with
 * ARP. */
export const arpStops = ({ arpInterval, linkInterval }: BondValues) =>
  Number(arpInterval) > 0 && (linkInterval.trim() === '' || Number(linkInterval) > 0)

export function systemMacError(bond: BondValues): string | undefined {
  if (!bond.systemMac.trim()) return
  if (!isLacp(bond)) return 'Only possible with the mode 802.3ad.'
  if (macError(bond.systemMac)) return macError(bond.systemMac)
  if (parseInt(bond.systemMac.trim().slice(0, 2), 16) % 2 === 1) return "Can't be a multicast address: make the first pair an even number."
}

export function evpnSegmentError(input: string): string | undefined {
  if (numberError(input, 1, 65535) && !/^([\da-f]{2}:){9}[\da-f]{2}$/i.test(input.trim())) {
    return 'Enter a number from 1 to 65535, or 10 bytes like 00:11:22:33:44:55:66:77:88:99.'
  }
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
  /** The VLAN of packets without a VLAN number. */
  untagged: string
  /** Numbers and ranges. */
  tagged: string[]
  isolated: boolean
  bpduGuard: boolean
  rootGuard: boolean
  noLearning: boolean
}

export interface BridgeValues extends InterfaceOptions {
  members: BridgeMember[]
  stp: boolean
  vlanAware: boolean
  vlanProtocol: string
  priority: string
  helloTime: string
  forwardingDelay: string
  maxAge: string
  aging: string
  snooping: boolean
  querier: boolean
}

const blankBridge: BridgeValues = {
  ...blankInterfaceOptions,
  members: [],
  stp: false,
  vlanAware: false,
  vlanProtocol: '',
  priority: '',
  helloTime: '',
  forwardingDelay: '',
  maxAge: '',
  aging: '',
  snooping: false,
  querier: false,
}

type BridgeFields = Omit<BridgeValues, keyof InterfaceOptions>

const BRIDGE_PATHS: FieldPaths<BridgeFields> = {
  stp: ['stp'],
  vlanAware: ['enable-vlan'],
  vlanProtocol: ['protocol'],
  priority: ['priority'],
  helloTime: ['hello-time'],
  forwardingDelay: ['forwarding-delay'],
  maxAge: ['max-age'],
  aging: ['aging'],
  snooping: ['igmp', 'snooping'],
  querier: ['igmp', 'querier'],
}

const blankMember: Omit<BridgeMember, 'name'> = {
  priority: '',
  cost: '',
  untagged: '',
  tagged: [],
  isolated: false,
  bpduGuard: false,
  rootGuard: false,
  noLearning: false,
}
const MEMBER_PATHS: FieldPaths<typeof blankMember> = {
  priority: ['priority'],
  cost: ['cost'],
  untagged: ['native-vlan'],
  tagged: ['allowed-vlan'],
  isolated: ['isolated'],
  bpduGuard: ['bpdu-guard'],
  rootGuard: ['root-guard'],
  noLearning: ['disable-learning'],
}

/** The VLAN that the bridge itself is in, with the addresses that it has. */
export const BRIDGE_VLAN = '1'

/** On a VLAN-aware bridge, a member without any VLAN carries nothing. So it
 * starts in the VLAN of the bridge, as the ports of a switch do. */
export const newBridgeMember = (vlanAware: boolean): BridgeMember => ({
  name: '',
  ...blankMember,
  untagged: vlanAware ? BRIDGE_VLAN : '',
})

export function withVlanAware({ members }: BridgeValues, vlanAware: boolean): Partial<BridgeValues> {
  return {
    vlanAware,
    members: members.map((member) =>
      vlanAware && portType(member) === undefined ? { ...member, untagged: BRIDGE_VLAN } : member,
    ),
  }
}

/** What a switch calls such a port, or undefined for one without any VLAN. */
export function portType({ untagged, tagged }: BridgeMember): 'Access port' | 'Trunk' | undefined {
  if (tagged.some((vlan) => vlan !== untagged.trim())) return 'Trunk'
  return untagged.trim() || tagged.length > 0 ? 'Access port' : undefined
}

/** The options of a member that aren't about VLANs. */
export function memberOptions({ priority, cost, isolated, bpduGuard, rootGuard, noLearning }: BridgeMember): string {
  return [
    isolated && 'isolated',
    priority && `priority ${priority}`,
    cost && `cost ${cost}`,
    bpduGuard && 'BPDU guard',
    rootGuard && 'root guard',
    noLearning && 'no learning',
  ]
    .filter(Boolean)
    .join(', ')
}

function carries({ untagged, tagged }: BridgeMember, vlan: string): boolean {
  return [untagged.trim(), ...tagged].some((entry) => {
    const [from, to = from] = entry.split('-').map(Number)
    return entry !== '' && Number(vlan) >= from && Number(vlan) <= to
  })
}

/** Why nobody can reach the bridge itself, or its VLANs with the numbers
 * `vlans`. */
export function bridgeVlanProblem({ vlanAware, members, addresses }: BridgeValues, vlans: string[]): string | undefined {
  if (!vlanAware || members.length === 0) return
  const isMissing = (vlan: string) => !members.some((member) => carries(member, vlan))
  const missing = vlans.filter(isMissing)
  return (
    [
      addresses.length > 0 &&
        isMissing(BRIDGE_VLAN) &&
        "The addresses of the bridge itself are in VLAN 1. No member carries it, so they can't be reached. Add VLAN 1 to a member, or give the addresses to a VLAN of the bridge.",
      missing.length > 0 &&
        `No member carries VLAN ${new Intl.ListFormat('en').format(missing)}, so ${missing.length > 1 ? "their addresses can't" : "its addresses can't"} be reached.`,
    ]
      .filter(Boolean)
      .join(' ') || undefined
  )
}

export function taggedVlanError(input: string): string | undefined {
  const [from, to, ...rest] = input.trim().split('-')
  const isId = (id: string) => id !== '' && !numberError(id, 1, 4094)
  if (rest.length > 0 || !isId(from) || (to !== undefined && (!isId(to) || Number(from) >= Number(to)))) {
    return 'Enter a number from 1 to 4094, or a range like 10-20.'
  }
}

/** Without STP, VyOS accepts delays that fail once it is switched on. */
export function forwardingDelayError({ stp, forwardingDelay }: BridgeValues): string | undefined {
  return stp ? numberError(forwardingDelay, 2, 30) : numberError(forwardingDelay, 0, 200)
}

export const bridgeFormat: InterfaceFormat<BridgeValues> = {
  blank: blankBridge,
  parse: (node) => {
    const members = child(child(node, 'member'), 'interface')
    return {
      ...readFields<BridgeFields>(node, blankBridge, BRIDGE_PATHS),
      ...parseInterfaceOptions(node),
      members: entriesOf(members).map(([name, options]) => ({
        name,
        ...readFields(options, blankMember, MEMBER_PATHS),
      })),
    }
  },
  toOps: (path, before, after) =>
    withNode(path, before, [
      ...interfaceOptionOps(path, before ?? blankBridge, after),
      ...fieldOps<BridgeFields>(path, before ?? blankBridge, after, BRIDGE_PATHS),
      ...entryOps<BridgeMember, 'name'>({
        path: [...path, 'member', 'interface'],
        id: 'name',
        before: before?.members ?? [],
        // VyOS rejects them without VLANs.
        after: after.vlanAware ? after.members : after.members.map((member) => ({ ...member, untagged: '', tagged: [] })),
        blank: blankMember,
        fields: MEMBER_PATHS,
      }),
    ]),
}

// --- checks ----------------------------------------------------------------

export const TUNNEL_ADDRESS_HINT =
  'Addresses of this router in the tunnel, with the prefix length of the whole tunnel network.'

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
