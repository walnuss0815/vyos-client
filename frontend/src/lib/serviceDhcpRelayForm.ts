import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, isFlagPresent } from './configTree'
import type { ConfigOp } from './vyosApi'

export const DHCP_RELAY_PACKET_MODES = ['append', 'replace', 'forward', 'discard']

export interface DhcpRelayValues {
  servers: string[]
  listenInterfaces: string[]
  upstreamInterfaces: string[]
  /** For both directions, replaced by the two above. */
  interfaces: string[]
  hopCount: string
  maxSize: string
  packetMode: string
}

export interface DhcpRelayConfig extends DhcpRelayValues {
  enabled: boolean
  disabled: boolean
}

const BLANK: DhcpRelayValues = {
  servers: [],
  listenInterfaces: [],
  upstreamInterfaces: [],
  interfaces: [],
  hopCount: '',
  maxSize: '',
  packetMode: '',
}

const PATHS: FieldPaths<DhcpRelayValues> = {
  servers: ['server'],
  listenInterfaces: ['listen-interface'],
  upstreamInterfaces: ['upstream-interface'],
  interfaces: ['interface'],
  hopCount: ['relay-options', 'hop-count'],
  maxSize: ['relay-options', 'max-size'],
  packetMode: ['relay-options', 'relay-agents-packets'],
}

export const dhcpRelayPath = () => ['service', 'dhcp-relay']

export function parseDhcpRelay(node: unknown): DhcpRelayConfig {
  return {
    ...readFields(node, BLANK, PATHS),
    enabled: node !== undefined,
    disabled: isFlagPresent(node, 'disable'),
  }
}

export function dhcpRelayToOps(before: DhcpRelayValues, after: DhcpRelayValues): ConfigOp[] {
  return fieldOps(dhcpRelayPath(), before, after, PATHS)
}

interface Dhcpv6ListenInterface {
  name: string
  address: string
}

interface Dhcpv6UpstreamInterface {
  name: string
  /** The servers behind it. */
  addresses: string[]
}

export interface Dhcpv6RelayValues {
  listenInterfaces: Dhcpv6ListenInterface[]
  upstreamInterfaces: Dhcpv6UpstreamInterface[]
  maxHopCount: string
  useInterfaceId: boolean
}

export interface Dhcpv6RelayConfig extends Dhcpv6RelayValues {
  enabled: boolean
  disabled: boolean
}

const BLANK_V6: Dhcpv6RelayValues = {
  listenInterfaces: [],
  upstreamInterfaces: [],
  maxHopCount: '',
  useInterfaceId: false,
}

const PATHS_V6: FieldPaths<Pick<Dhcpv6RelayValues, 'maxHopCount' | 'useInterfaceId'>> = {
  maxHopCount: ['max-hop-count'],
  useInterfaceId: ['use-interface-id-option'],
}

const LISTEN = { id: 'name' as const, blank: { address: '' }, fields: { address: ['address'] } }
const UPSTREAM = { id: 'name' as const, blank: { addresses: [] }, fields: { addresses: ['address'] } }

export const dhcpv6RelayPath = () => ['service', 'dhcpv6-relay']

export function parseDhcpv6Relay(node: unknown): Dhcpv6RelayConfig {
  return {
    ...BLANK_V6,
    ...readFields(node, { maxHopCount: '', useInterfaceId: false }, PATHS_V6),
    enabled: node !== undefined,
    disabled: isFlagPresent(node, 'disable'),
    listenInterfaces: readEntries<Dhcpv6ListenInterface, 'name'>(child(node, 'listen-interface'), LISTEN),
    upstreamInterfaces: readEntries<Dhcpv6UpstreamInterface, 'name'>(child(node, 'upstream-interface'), UPSTREAM),
  }
}

export function dhcpv6RelayToOps(before: Dhcpv6RelayValues, after: Dhcpv6RelayValues): ConfigOp[] {
  return [
    ...fieldOps(dhcpv6RelayPath(), before, after, PATHS_V6),
    ...entryOps<Dhcpv6ListenInterface, 'name'>({
      path: [...dhcpv6RelayPath(), 'listen-interface'],
      before: before.listenInterfaces,
      after: after.listenInterfaces,
      ...LISTEN,
    }),
    ...entryOps<Dhcpv6UpstreamInterface, 'name'>({
      path: [...dhcpv6RelayPath(), 'upstream-interface'],
      before: before.upstreamInterfaces,
      after: after.upstreamInterfaces,
      ...UPSTREAM,
    }),
  ]
}
