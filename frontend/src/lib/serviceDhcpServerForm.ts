import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries, isFlagPresent } from './configTree'
import type { ConfigOp } from './vyosApi'

export const dhcpServerPath = () => ['service', 'dhcp-server']

export function parseDhcpServer(node: unknown): { enabled: boolean; disabled: boolean } {
  return { enabled: node !== undefined, disabled: isFlagPresent(node, 'disable') }
}

// --- networks

/** What devices are told, for a whole network or a subnet. */
export interface DhcpOptions {
  defaultRouter: string
  nameServers: string[]
  domainName: string
  domainSearch: string[]
  ntpServers: string[]
}

export interface DhcpNetworkValues extends DhcpOptions {
  authoritative: boolean
  /** Has no field, like the same in a subnet or reservation. */
  disabled: boolean
}

export interface DhcpNetwork extends DhcpNetworkValues {
  name: string
  subnets: DhcpSubnet[]
}

const BLANK_OPTIONS: DhcpOptions = {
  defaultRouter: '',
  nameServers: [],
  domainName: '',
  domainSearch: [],
  ntpServers: [],
}

const OPTION_PATHS: FieldPaths<DhcpOptions> = {
  defaultRouter: ['option', 'default-router'],
  nameServers: ['option', 'name-server'],
  domainName: ['option', 'domain-name'],
  domainSearch: ['option', 'domain-search'],
  ntpServers: ['option', 'ntp-server'],
}

export const BLANK_DHCP_NETWORK: DhcpNetworkValues = { ...BLANK_OPTIONS, authoritative: false, disabled: false }

const NETWORK_PATHS: FieldPaths<DhcpNetworkValues> = {
  ...OPTION_PATHS,
  authoritative: ['authoritative'],
  disabled: ['disable'],
}

export const dhcpNetworkPath = (name: string) => [...dhcpServerPath(), 'shared-network-name', name]

export function parseDhcpNetworks(server: unknown): DhcpNetwork[] {
  return childEntries(server, 'shared-network-name').map(([name, network]) => ({
    ...readFields(network, BLANK_DHCP_NETWORK, NETWORK_PATHS),
    name,
    subnets: childEntries(network, 'subnet').map(([cidr, subnet]) => parseSubnet(cidr, subnet)),
  }))
}

export function dhcpNetworkToOps(name: string, before: DhcpNetworkValues, after: DhcpNetworkValues): ConfigOp[] {
  return fieldOps(dhcpNetworkPath(name), before, after, NETWORK_PATHS)
}

// --- subnets

export interface DhcpRange {
  name: string
  start: string
  stop: string
}

/** A `static-mapping`: an address that is kept for one device. */
export interface DhcpReservation {
  /** A host name. */
  name: string
  mac: string
  duid: string
  /** Without one, the device gets any address from a range. */
  address: string
  disabled: boolean
}

export interface DhcpSubnetValues extends DhcpOptions {
  subnetId: string
  lease: string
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
  ...BLANK_OPTIONS,
  subnetId: '',
  lease: '',
  disabled: false,
  ranges: [],
  excludes: [],
  reservations: [],
}

const SUBNET_PATHS: FieldPaths<DhcpSubnetValues> = {
  ...OPTION_PATHS,
  subnetId: ['subnet-id'],
  lease: ['lease'],
  disabled: ['disable'],
  excludes: ['exclude'],
}

const RANGE = {
  id: 'name' as const,
  blank: { start: '', stop: '' },
  fields: { start: ['start'], stop: ['stop'] },
}

const RESERVATION = {
  id: 'name' as const,
  blank: { mac: '', duid: '', address: '', disabled: false },
  fields: { mac: ['mac'], duid: ['duid'], address: ['ip-address'], disabled: ['disable'] },
}

/** Its name is the next free number, which is unique also before a commit. */
export function blankDhcpRange(ranges: DhcpRange[]): DhcpRange {
  const numbers = ranges.map(({ name }) => Number(name)).filter(Number.isInteger)
  return { name: String(Math.max(-1, ...numbers) + 1), ...RANGE.blank }
}

export const blankDhcpReservation = (): DhcpReservation => ({ name: '', ...RESERVATION.blank })

export const dhcpSubnetPath = (network: string, subnet: string) => [...dhcpNetworkPath(network), 'subnet', subnet]

export const dhcpReservationPath = (network: string, subnet: string, name: string) => [
  ...dhcpSubnetPath(network, subnet),
  'static-mapping',
  name,
]

function parseSubnet(name: string, node: unknown): DhcpSubnet {
  return {
    ...readFields(node, BLANK_DHCP_SUBNET, SUBNET_PATHS),
    name,
    ranges: readEntries<DhcpRange, 'name'>(child(node, 'range'), RANGE),
    reservations: readEntries<DhcpReservation, 'name'>(child(node, 'static-mapping'), RESERVATION),
  }
}

/** `before` is undefined for a new subnet. */
export function dhcpSubnetToOps(
  network: string,
  subnet: string,
  before: DhcpSubnetValues | undefined,
  after: DhcpSubnetValues,
): ConfigOp[] {
  const path = dhcpSubnetPath(network, subnet)
  const old = before ?? BLANK_DHCP_SUBNET
  return [
    ...fieldOps(path, old, after, SUBNET_PATHS),
    ...entryOps<DhcpRange, 'name'>({ path: [...path, 'range'], before: old.ranges, after: after.ranges, ...RANGE }),
    ...dhcpReservationsToOps(network, subnet, old.reservations, after.reservations),
  ]
}

export function dhcpReservationsToOps(
  network: string,
  subnet: string,
  before: DhcpReservation[],
  after: DhcpReservation[],
): ConfigOp[] {
  return entryOps<DhcpReservation, 'name'>({
    path: [...dhcpSubnetPath(network, subnet), 'static-mapping'],
    before,
    after,
    ...RESERVATION,
  })
}
