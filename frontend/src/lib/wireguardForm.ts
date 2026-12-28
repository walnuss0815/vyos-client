import { entryOps, fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, childEntries } from './configTree'
import { ipAddressError } from './fieldChecks'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'
import { interfacePath } from './interfaceParse'
import type { ConfigOp } from './vyosApi'

export const wireguardPath = (name: string, ...rest: string[]) => [...interfacePath('wireguard', name), ...rest]

// --- interface ---------------------------------------------------------------

export interface WireguardValues extends InterfaceOptions {
  port: string
  privateKey: Secret
  fwmark: string
  maxDnsRetry: string
  perClientThread: boolean
  isSet: { privateKey: boolean }
}

const blankWireguard: WireguardValues = {
  ...blankInterfaceOptions,
  port: '',
  privateKey: undefined,
  fwmark: '',
  maxDnsRetry: '',
  perClientThread: false,
  isSet: { privateKey: false },
}

type OwnFields = Omit<WireguardValues, keyof InterfaceOptions>

const WIREGUARD_PATHS: FieldPaths<OwnFields> = {
  port: ['port'],
  privateKey: ['private-key'],
  fwmark: ['fwmark'],
  maxDnsRetry: ['max-dns-retry'],
  perClientThread: ['per-client-thread'],
}

export const wireguardFormat: InterfaceFormat<WireguardValues> = {
  blank: blankWireguard,
  parse: (node) => ({
    ...readFields<OwnFields>(node, blankWireguard, WIREGUARD_PATHS),
    ...parseInterfaceOptions(node),
    isSet: { privateKey: child(node, 'private-key') !== undefined },
  }),
  toOps: (path, before, after) =>
    withNode(path, before, [
      ...interfaceOptionOps(path, before ?? blankWireguard, after),
      ...fieldOps<OwnFields>(path, before ?? blankWireguard, after, WIREGUARD_PATHS),
    ]),
}

/** The usual port of WireGuard, or the next one that no other interface has. */
export function nextPort(interfaces: { port: string }[]): string {
  let port = 51820
  while (interfaces.some((other) => other.port === String(port))) port++
  return String(port)
}

// --- peer ----------------------------------------------------------------------

export interface WireguardPeer {
  name: string
  description: string
  disabled: boolean
  publicKey: string
  presharedKey: Secret
  allowedIps: string[]
  /** An address or a host name, which VyOS has in two different places. */
  endpoint: string
  port: string
  keepalive: string
  isSet: { presharedKey: boolean }
}

export const blankWireguardPeer: WireguardPeer = {
  name: '',
  description: '',
  disabled: false,
  publicKey: '',
  presharedKey: undefined,
  allowedIps: [],
  endpoint: '',
  port: '',
  keepalive: '',
  isSet: { presharedKey: false },
}

interface PeerFields extends Omit<WireguardPeer, 'endpoint' | 'isSet'> {
  address: string
  hostName: string
}

const PEER_PATHS: FieldPaths<Omit<PeerFields, 'name'>> = {
  description: ['description'],
  disabled: ['disable'],
  publicKey: ['public-key'],
  presharedKey: ['preshared-key'],
  allowedIps: ['allowed-ips'],
  address: ['address'],
  hostName: ['host-name'],
  port: ['port'],
  keepalive: ['persistent-keepalive'],
}

const blankFields: PeerFields = { ...blankWireguardPeer, address: '', hostName: '' }

// A link-local address names its interface: fe80::1%eth0.
const isAddress = (host: string) => host !== '' && !ipAddressError(host.replace(/%.*/, ''))

function toFields({ endpoint, ...peer }: WireguardPeer): PeerFields {
  const host = endpoint.trim()
  return { ...peer, address: isAddress(host) ? host : '', hostName: isAddress(host) ? '' : host }
}

export function parseWireguardPeers(node: unknown): WireguardPeer[] {
  return childEntries(node, 'peer').map(([name, raw]) => {
    const { address, hostName, ...peer } = readFields<PeerFields>(raw, blankFields, {
      ...PEER_PATHS,
      name: [],
    })
    return {
      ...peer,
      name,
      endpoint: address || hostName,
      isSet: { presharedKey: child(raw, 'preshared-key') !== undefined },
    }
  })
}

export const peerOps = (iface: string, before: WireguardPeer | undefined, after: WireguardPeer): ConfigOp[] =>
  entryOps<PeerFields, 'name'>({
    path: wireguardPath(iface, 'peer'),
    id: 'name',
    before: before ? [toFields(before)] : [],
    after: [toFields(after)],
    blank: blankFields,
    fields: PEER_PATHS,
  })

// --- all peers ------------------------------------------------------------------

export type InterfacePeer = WireguardPeer & { iface: string }

/** The peers of all interfaces. */
export const parseAllPeers = (interfaces: unknown): InterfacePeer[] =>
  childEntries(interfaces, 'wireguard').flatMap(([iface, node]) =>
    parseWireguardPeers(node).map((peer) => ({ ...peer, iface })),
  )

// --- device ---------------------------------------------------------------------

export interface DeviceConfig {
  privateKey: string
  addresses: string[]
  dns: string[]
  /** The public key of the router. */
  publicKey: string
  presharedKey?: string
  /** The address and the port of the router. */
  endpoint: string
  port: string
  /** What the device reaches through the tunnel. */
  networks: string[]
  keepalive: string
}

/** A configuration that the WireGuard apps can read. */
export function deviceConfigText(config: DeviceConfig): string {
  const endpoint = config.endpoint.includes(':') ? `[${config.endpoint}]` : config.endpoint
  const section = (name: string, lines: [string, string | undefined][]) =>
    [`[${name}]`, ...lines.filter(([, value]) => value).map(([key, value]) => `${key} = ${value}`), ''].join('\n')
  return [
    section('Interface', [
      ['PrivateKey', config.privateKey],
      ['Address', config.addresses.join(', ')],
      ['DNS', config.dns.join(', ')],
    ]),
    section('Peer', [
      ['PublicKey', config.publicKey],
      ['PresharedKey', config.presharedKey],
      ['AllowedIPs', config.networks.join(', ')],
      ['Endpoint', `${endpoint}:${config.port}`],
      ['PersistentKeepalive', config.keepalive],
    ]),
  ].join('\n')
}

/** The apps name the tunnel after the file, and only accept short names. */
export const deviceFileName = (name: string) => `${name.replace(/[^\w=+.-]/g, '-').slice(0, 15)}.conf`
