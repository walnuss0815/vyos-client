import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child, childEntries, isFlagPresent } from './configTree'
import { BLANK_DNS_UPDATE, DNS_UPDATE_PATHS, type DnsUpdateValues } from './dhcpDnsUpdateForm'
import {
  BLANK_DHCP_OPTIONS,
  DHCP_OPTION_PATHS,
  dhcpRouteOps,
  entryWithDhcpOptionsOps,
  readEntriesWithDhcpOptions,
  readWithDhcpOptions,
  type DhcpOptions,
} from './dhcpOptions'
import type { ConfigOp } from './vyosApi'

/** `base` is where the services are, of the router itself or of a VRF, see
 * VrfScope. */
export const dhcpServerPath = (base: string[]) => [...base, 'dhcp-server']

// --- settings

export const DHCP_LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug']
export const HA_MODES = ['active-active', 'active-passive']
export const HA_ROLES = ['primary', 'secondary']

export interface DhcpServerValues {
  listenInterfaces: string[]
  listenAddresses: string[]
  /** Adds the devices to the host names of the router. */
  hostNames: boolean
  logLevel: string

  haRole: string
  haAddress: string
  haPeerAddress: string
  haPeerName: string
  haMode: string
  haCertificate: string
  haCa: string
}

export interface DhcpServerConfig extends DhcpServerValues {
  enabled: boolean
  disabled: boolean
}

export const BLANK_DHCP_SERVER: DhcpServerValues = {
  listenInterfaces: [],
  listenAddresses: [],
  hostNames: false,
  logLevel: '',
  haRole: '',
  haAddress: '',
  haPeerAddress: '',
  haPeerName: '',
  haMode: '',
  haCertificate: '',
  haCa: '',
}

const SERVER_PATHS: FieldPaths<DhcpServerValues> = {
  listenInterfaces: ['listen-interface'],
  listenAddresses: ['listen-address'],
  hostNames: ['hostfile-update'],
  logLevel: ['log-level'],
  haRole: ['high-availability', 'status'],
  haAddress: ['high-availability', 'source-address'],
  haPeerAddress: ['high-availability', 'remote'],
  haPeerName: ['high-availability', 'name'],
  haMode: ['high-availability', 'mode'],
  haCertificate: ['high-availability', 'certificate'],
  haCa: ['high-availability', 'ca-certificate'],
}

export function parseDhcpServer(node: unknown): DhcpServerConfig {
  return {
    ...readFields(node, BLANK_DHCP_SERVER, SERVER_PATHS),
    enabled: node !== undefined,
    disabled: isFlagPresent(node, 'disable'),
  }
}

/** The servers for DHCP or DHCPv6 in the configuration of all VRFs. */
export const parseVrfDhcpServers = (tree: unknown, service: 'dhcp-server' | 'dhcpv6-server') =>
  childEntries(tree, 'name').flatMap(([vrf, node]) => {
    const server = child(child(node, 'service'), service)
    if (server === undefined) return []
    return [{ vrf, disabled: isFlagPresent(server, 'disable'), networks: childEntries(server, 'shared-network-name').length }]
  })

export function dhcpServerToOps(base: string[], before: DhcpServerValues, after: DhcpServerValues): ConfigOp[] {
  return fieldOps(dhcpServerPath(base), before, after, SERVER_PATHS, [['high-availability']])
}

// --- networks

export interface DhcpNetworkValues extends DhcpOptions, DnsUpdateValues {
  description: string
  authoritative: boolean
  pingCheck: boolean
  disabled: boolean
}

export interface DhcpNetwork extends DhcpNetworkValues {
  name: string
  subnets: DhcpSubnet[]
}

export const BLANK_DHCP_NETWORK: DhcpNetworkValues = {
  ...BLANK_DHCP_OPTIONS,
  ...BLANK_DNS_UPDATE,
  description: '',
  authoritative: false,
  pingCheck: false,
  disabled: false,
}

const NETWORK_PATHS: FieldPaths<DhcpNetworkValues> = {
  ...DHCP_OPTION_PATHS,
  ...DNS_UPDATE_PATHS,
  description: ['description'],
  authoritative: ['authoritative'],
  pingCheck: ['ping-check'],
  disabled: ['disable'],
}

export const dhcpNetworkPath = (base: string[], name: string) => [
  ...dhcpServerPath(base),
  'shared-network-name',
  name,
]

export function parseDhcpNetworks(server: unknown): DhcpNetwork[] {
  return childEntries(server, 'shared-network-name').map(([name, network]) => ({
    ...readWithDhcpOptions(network, BLANK_DHCP_NETWORK, NETWORK_PATHS),
    name,
    subnets: childEntries(network, 'subnet').map(([cidr, subnet]) => parseSubnet(cidr, subnet)),
  }))
}

export function dhcpNetworkToOps(
  base: string[],
  name: string,
  before: DhcpNetworkValues,
  after: DhcpNetworkValues,
): ConfigOp[] {
  const path = dhcpNetworkPath(base, name)
  return [...fieldOps(path, before, after, NETWORK_PATHS), ...dhcpRouteOps(path, before.routes, after.routes)]
}

// --- subnets

export interface DhcpRange extends DhcpOptions {
  name: string
  start: string
  stop: string
  /** Only devices of this client class get an address from the range. */
  clientClass: string
}

/** A `static-mapping`: an address that is kept for one device. */
export interface DhcpReservation extends DhcpOptions {
  /** A host name. */
  name: string
  description: string
  mac: string
  duid: string
  /** Without one, the device gets any address from a range. */
  address: string
  disabled: boolean
}

export interface DhcpSubnetValues extends DhcpOptions, DnsUpdateValues {
  description: string
  subnetId: string
  lease: string
  /** Only devices of this client class get an address from the subnet. */
  clientClass: string
  pingCheck: boolean
  ignoreClientId: boolean
  disabled: boolean
  ranges: DhcpRange[]
  excludes: string[]
  reservations: DhcpReservation[]
}

export interface DhcpSubnet extends DhcpSubnetValues {
  /** Such as 192.0.2.0/24. */
  name: string
}

export const BLANK_DHCP_SUBNET: DhcpSubnetValues = {
  ...BLANK_DHCP_OPTIONS,
  ...BLANK_DNS_UPDATE,
  description: '',
  subnetId: '',
  lease: '',
  clientClass: '',
  pingCheck: false,
  ignoreClientId: false,
  disabled: false,
  ranges: [],
  excludes: [],
  reservations: [],
}

const SUBNET_PATHS: FieldPaths<DhcpSubnetValues> = {
  ...DHCP_OPTION_PATHS,
  ...DNS_UPDATE_PATHS,
  description: ['description'],
  subnetId: ['subnet-id'],
  lease: ['lease'],
  clientClass: ['client-class'],
  pingCheck: ['ping-check'],
  ignoreClientId: ['ignore-client-id'],
  disabled: ['disable'],
  excludes: ['exclude'],
}

const RANGE = {
  id: 'name' as const,
  blank: { ...BLANK_DHCP_OPTIONS, start: '', stop: '', clientClass: '' },
  fields: { ...DHCP_OPTION_PATHS, start: ['start'], stop: ['stop'], clientClass: ['client-class'] },
}

const RESERVATION = {
  id: 'name' as const,
  blank: { ...BLANK_DHCP_OPTIONS, description: '', mac: '', duid: '', address: '', disabled: false },
  fields: {
    ...DHCP_OPTION_PATHS,
    description: ['description'],
    mac: ['mac'],
    duid: ['duid'],
    address: ['ip-address'],
    disabled: ['disable'],
  },
}

/** Its name is the next free number, which is unique also before a commit. */
export function blankDhcpRange(ranges: DhcpRange[]): DhcpRange {
  const numbers = ranges.map(({ name }) => Number(name)).filter(Number.isInteger)
  return { name: String(Math.max(-1, ...numbers) + 1), ...RANGE.blank }
}

export const blankDhcpReservation = (): DhcpReservation => ({ name: '', ...RESERVATION.blank })

export const dhcpSubnetPath = (base: string[], network: string, subnet: string) => [
  ...dhcpNetworkPath(base, network),
  'subnet',
  subnet,
]

export const dhcpReservationPath = (base: string[], network: string, subnet: string, name: string) => [
  ...dhcpSubnetPath(base, network, subnet),
  'static-mapping',
  name,
]

function parseSubnet(name: string, node: unknown): DhcpSubnet {
  return {
    ...readWithDhcpOptions(node, BLANK_DHCP_SUBNET, SUBNET_PATHS),
    name,
    ranges: readEntriesWithDhcpOptions<DhcpRange>(child(node, 'range'), RANGE),
    reservations: readEntriesWithDhcpOptions<DhcpReservation>(child(node, 'static-mapping'), RESERVATION),
  }
}

/** `before` is undefined for a new subnet. */
export function dhcpSubnetToOps(
  base: string[],
  network: string,
  subnet: string,
  before: DhcpSubnetValues | undefined,
  after: DhcpSubnetValues,
): ConfigOp[] {
  const path = dhcpSubnetPath(base, network, subnet)
  const old = before ?? BLANK_DHCP_SUBNET
  return [
    ...fieldOps(path, old, after, SUBNET_PATHS),
    ...dhcpRouteOps(path, old.routes, after.routes),
    ...entryWithDhcpOptionsOps<DhcpRange>({
      path: [...path, 'range'],
      before: old.ranges,
      after: after.ranges,
      ...RANGE,
    }),
    ...dhcpReservationsToOps(base, network, subnet, old.reservations, after.reservations),
  ]
}

export function dhcpReservationsToOps(
  base: string[],
  network: string,
  subnet: string,
  before: DhcpReservation[],
  after: DhcpReservation[],
): ConfigOp[] {
  return entryWithDhcpOptionsOps<DhcpReservation>({
    path: [...dhcpSubnetPath(base, network, subnet), 'static-mapping'],
    before,
    after,
    ...RESERVATION,
  })
}
