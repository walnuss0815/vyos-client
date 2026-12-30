import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries, isFlagPresent } from './configTree'
import type { ConfigOp } from './vyosApi'

export const DHCPV6_LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug']

// --- settings

export interface Dhcpv6ServerValues {
  listenInterfaces: string[]
  nameServers: string[]
  preference: string
  logLevel: string
  disableRouteAutoinstall: boolean
}

export interface Dhcpv6ServerConfig extends Dhcpv6ServerValues {
  enabled: boolean
  disabled: boolean
}

const BLANK_SERVER: Dhcpv6ServerValues = {
  listenInterfaces: [],
  nameServers: [],
  preference: '',
  logLevel: '',
  disableRouteAutoinstall: false,
}

const SERVER_PATHS: FieldPaths<Dhcpv6ServerValues> = {
  listenInterfaces: ['listen-interface'],
  nameServers: ['global-parameters', 'name-server'],
  preference: ['preference'],
  logLevel: ['log-level'],
  disableRouteAutoinstall: ['disable-route-autoinstall'],
}

/** `base` is where the services are, of the router itself or of a VRF, see
 * VrfScope. */
export const dhcpv6ServerPath = (base: string[]) => [...base, 'dhcpv6-server']

export function parseDhcpv6Server(node: unknown): Dhcpv6ServerConfig {
  return {
    ...readFields(node, BLANK_SERVER, SERVER_PATHS),
    enabled: node !== undefined,
    disabled: isFlagPresent(node, 'disable'),
  }
}

export function dhcpv6ServerToOps(base: string[], before: Dhcpv6ServerValues, after: Dhcpv6ServerValues): ConfigOp[] {
  return fieldOps(dhcpv6ServerPath(base), before, after, SERVER_PATHS)
}

// --- networks

/** What devices are told, for a whole network or a subnet. */
export interface Dhcpv6Options {
  nameServers: string[]
  domainSearch: string[]
  sntpServers: string[]
  sipServers: string[]
  ciscoTftpServers: string[]
  capwapController: string
  captivePortal: string
  timeZone: string
  refreshTime: string
  nisServers: string[]
  nisDomain: string
  nisplusServers: string[]
  nisplusDomain: string
}

export interface Dhcpv6NetworkValues extends Dhcpv6Options {
  description: string
  interface: string
  disabled: boolean
}

export interface Dhcpv6Network extends Dhcpv6NetworkValues {
  name: string
  subnets: Dhcpv6Subnet[]
}

export const BLANK_DHCPV6_OPTIONS: Dhcpv6Options = {
  nameServers: [],
  domainSearch: [],
  sntpServers: [],
  sipServers: [],
  ciscoTftpServers: [],
  capwapController: '',
  captivePortal: '',
  timeZone: '',
  refreshTime: '',
  nisServers: [],
  nisDomain: '',
  nisplusServers: [],
  nisplusDomain: '',
}

const OPTION_PATHS: FieldPaths<Dhcpv6Options> = {
  nameServers: ['option', 'name-server'],
  domainSearch: ['option', 'domain-search'],
  sntpServers: ['option', 'sntp-server'],
  sipServers: ['option', 'sip-server'],
  ciscoTftpServers: ['option', 'vendor-option', 'cisco', 'tftp-server'],
  capwapController: ['option', 'capwap-controller'],
  captivePortal: ['option', 'captive-portal'],
  timeZone: ['option', 'time-zone'],
  refreshTime: ['option', 'info-refresh-time'],
  nisServers: ['option', 'nis-server'],
  nisDomain: ['option', 'nis-domain'],
  nisplusServers: ['option', 'nisplus-server'],
  nisplusDomain: ['option', 'nisplus-domain'],
}

/** VyOS rejects a subnet with an empty one. */
const OPTION_NODES = [['option', 'vendor-option']]

export const BLANK_DHCPV6_NETWORK: Dhcpv6NetworkValues = {
  ...BLANK_DHCPV6_OPTIONS,
  description: '',
  interface: '',
  disabled: false,
}

const NETWORK_PATHS: FieldPaths<Dhcpv6NetworkValues> = {
  ...OPTION_PATHS,
  description: ['description'],
  interface: ['interface'],
  disabled: ['disable'],
}

export const dhcpv6NetworkPath = (base: string[], name: string) => [
  ...dhcpv6ServerPath(base),
  'shared-network-name',
  name,
]

export function parseDhcpv6Networks(server: unknown): Dhcpv6Network[] {
  return childEntries(server, 'shared-network-name').map(([name, network]) => ({
    ...readFields(network, BLANK_DHCPV6_NETWORK, NETWORK_PATHS),
    name,
    subnets: childEntries(network, 'subnet').map(([cidr, subnet]) => parseSubnet(cidr, subnet)),
  }))
}

export function dhcpv6NetworkToOps(
  base: string[],
  name: string,
  before: Dhcpv6NetworkValues,
  after: Dhcpv6NetworkValues,
): ConfigOp[] {
  return fieldOps(dhcpv6NetworkPath(base, name), before, after, NETWORK_PATHS, OPTION_NODES)
}

// --- subnets

export interface Dhcpv6Range extends Dhcpv6Options {
  name: string
  start: string
  stop: string
  /** Instead of start and stop. */
  prefix: string
}

export interface Dhcpv6Reservation extends Dhcpv6Options {
  /** A host name. */
  name: string
  mac: string
  duid: string
  addresses: string[]
  prefixes: string[]
  disabled: boolean
}

export interface Dhcpv6Delegation {
  /** The address at the start of the prefix. */
  prefix: string
  prefixLength: string
  delegatedLength: string
  excludedPrefix: string
  excludedPrefixLength: string
}

export interface Dhcpv6SubnetValues extends Dhcpv6Options {
  subnetId: string
  interface: string
  leaseDefault: string
  leaseMinimum: string
  leaseMaximum: string
  ranges: Dhcpv6Range[]
  reservations: Dhcpv6Reservation[]
  delegations: Dhcpv6Delegation[]
}

export interface Dhcpv6Subnet extends Dhcpv6SubnetValues {
  /** Such as 2001:db8::/64. */
  name: string
}

export const BLANK_DHCPV6_SUBNET: Dhcpv6SubnetValues = {
  ...BLANK_DHCPV6_OPTIONS,
  subnetId: '',
  interface: '',
  leaseDefault: '',
  leaseMinimum: '',
  leaseMaximum: '',
  ranges: [],
  reservations: [],
  delegations: [],
}

const SUBNET_PATHS: FieldPaths<Dhcpv6SubnetValues> = {
  ...OPTION_PATHS,
  subnetId: ['subnet-id'],
  interface: ['interface'],
  leaseDefault: ['lease-time', 'default'],
  leaseMinimum: ['lease-time', 'minimum'],
  leaseMaximum: ['lease-time', 'maximum'],
}

const RANGE = {
  id: 'name' as const,
  blank: { ...BLANK_DHCPV6_OPTIONS, start: '', stop: '', prefix: '' },
  fields: { ...OPTION_PATHS, start: ['start'], stop: ['stop'], prefix: ['prefix'] },
  nodes: OPTION_NODES,
}

const RESERVATION = {
  id: 'name' as const,
  blank: { ...BLANK_DHCPV6_OPTIONS, mac: '', duid: '', addresses: [], prefixes: [], disabled: false },
  fields: {
    ...OPTION_PATHS,
    mac: ['mac'],
    duid: ['duid'],
    addresses: ['ipv6-address'],
    prefixes: ['ipv6-prefix'],
    disabled: ['disable'],
  },
  nodes: OPTION_NODES,
}

const DELEGATION = {
  id: 'prefix' as const,
  blank: { prefixLength: '', delegatedLength: '', excludedPrefix: '', excludedPrefixLength: '' },
  fields: {
    prefixLength: ['prefix-length'],
    delegatedLength: ['delegated-length'],
    excludedPrefix: ['excluded-prefix'],
    excludedPrefixLength: ['excluded-prefix-length'],
  },
}

/** Its name is the next free number, which is unique also before a commit. */
export function blankDhcpv6Range(ranges: Dhcpv6Range[]): Dhcpv6Range {
  const numbers = ranges.map(({ name }) => Number(name)).filter(Number.isInteger)
  return { name: String(Math.max(0, ...numbers) + 1), ...RANGE.blank }
}

export const blankDhcpv6Reservation = (): Dhcpv6Reservation => ({ name: '', ...RESERVATION.blank })
export const blankDhcpv6Delegation = (): Dhcpv6Delegation => ({ prefix: '', ...DELEGATION.blank })

export const dhcpv6SubnetPath = (base: string[], network: string, subnet: string) => [
  ...dhcpv6NetworkPath(base, network),
  'subnet',
  subnet,
]

export const dhcpv6ReservationPath = (base: string[], network: string, subnet: string, name: string) => [
  ...dhcpv6SubnetPath(base, network, subnet),
  'static-mapping',
  name,
]

function parseSubnet(name: string, node: unknown): Dhcpv6Subnet {
  return {
    ...readFields(node, BLANK_DHCPV6_SUBNET, SUBNET_PATHS),
    name,
    ranges: readEntries<Dhcpv6Range, 'name'>(child(node, 'range'), RANGE),
    reservations: readEntries<Dhcpv6Reservation, 'name'>(child(node, 'static-mapping'), RESERVATION),
    delegations: readEntries<Dhcpv6Delegation, 'prefix'>(child(child(node, 'prefix-delegation'), 'prefix'), DELEGATION),
  }
}

/** `before` is undefined for a new subnet. */
export function dhcpv6SubnetToOps(
  base: string[],
  network: string,
  subnet: string,
  before: Dhcpv6SubnetValues | undefined,
  after: Dhcpv6SubnetValues,
): ConfigOp[] {
  const path = dhcpv6SubnetPath(base, network, subnet)
  const old = before ?? BLANK_DHCPV6_SUBNET
  // VyOS rejects an empty `prefix-delegation` node.
  const delegationOps: ConfigOp[] =
    old.delegations.length > 0 && after.delegations.length === 0
      ? [{ op: 'delete', path: [...path, 'prefix-delegation'] }]
      : entryOps<Dhcpv6Delegation, 'prefix'>({
          path: [...path, 'prefix-delegation', 'prefix'],
          before: old.delegations,
          after: after.delegations,
          ...DELEGATION,
        })
  return [
    ...fieldOps(path, old, after, SUBNET_PATHS, OPTION_NODES),
    ...entryOps<Dhcpv6Range, 'name'>({ path: [...path, 'range'], before: old.ranges, after: after.ranges, ...RANGE }),
    ...dhcpv6ReservationsToOps(base, network, subnet, old.reservations, after.reservations),
    ...delegationOps,
  ]
}

export function dhcpv6ReservationsToOps(
  base: string[],
  network: string,
  subnet: string,
  before: Dhcpv6Reservation[],
  after: Dhcpv6Reservation[],
): ConfigOp[] {
  return entryOps<Dhcpv6Reservation, 'name'>({
    path: [...dhcpv6SubnetPath(base, network, subnet), 'static-mapping'],
    before,
    after,
    ...RESERVATION,
  })
}
