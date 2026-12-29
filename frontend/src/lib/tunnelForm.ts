import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child } from './configTree'
import { ipAddressError, numberError } from './fieldChecks'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'
import { interfacePath } from './interfaceParse'
import type { ConfigOp } from './vyosApi'

export const tunnelPath = (name: string, ...rest: string[]) => [...interfacePath('tunnel', name), ...rest]

interface TunnelKind {
  label: string
  /** What it is for. */
  use: string
  /** The two ends reach each other with IPv6 instead of IPv4. */
  overIpv6?: boolean
  /** The largest packet that fits into one with 1500 bytes. */
  mtu: number
  /** What the firewall sees of it. */
  protocol: string
}

/** The kinds of tunnels, the common ones first. */
export const TUNNEL_KINDS: Record<string, TunnelKind> = {
  gre: {
    label: 'GRE: IPv4 and IPv6 over IPv4',
    use: 'The usual choice between two routers, also for routing protocols such as OSPF.',
    mtu: 1476,
    protocol: '47 (GRE)',
  },
  sit: {
    label: 'SIT, also called 6in4: IPv6 over IPv4',
    use: 'Brings IPv6 over a connection that only has IPv4. Tunnel brokers use this kind.',
    mtu: 1480,
    protocol: '41 (IPv6)',
  },
  ipip: {
    label: 'IPIP: IPv4 over IPv4',
    use: 'Connects two IPv4 networks with the least overhead.',
    mtu: 1480,
    protocol: '4 (IPv4)',
  },
  gretap: {
    label: 'GRETAP: Ethernet over IPv4',
    use: 'Joins two networks as if with a cable. Add it to a bridge on both sides.',
    mtu: 1462,
    protocol: '47 (GRE)',
  },
  ip6gre: {
    label: 'IP6GRE: IPv4 and IPv6 over IPv6',
    use: 'Like GRE, for two routers that reach each other with IPv6.',
    overIpv6: true,
    mtu: 1448,
    protocol: '47 (GRE)',
  },
  ipip6: {
    label: 'IPIP6: IPv4 over IPv6',
    use: 'Brings IPv4 over a connection that only has IPv6, such as DS-Lite.',
    overIpv6: true,
    mtu: 1452,
    protocol: '4 (IPv4)',
  },
  ip6ip6: {
    label: 'IP6IP6: IPv6 over IPv6',
    use: 'Connects two IPv6 networks over other IPv6 networks.',
    overIpv6: true,
    mtu: 1452,
    protocol: '41 (IPv6)',
  },
  ip6gretap: {
    label: 'IP6GRETAP: Ethernet over IPv6',
    use: 'Like GRETAP, for two routers that reach each other with IPv6.',
    overIpv6: true,
    mtu: 1434,
    protocol: '47 (GRE)',
  },
  erspan: {
    label: 'ERSPAN: a copy of traffic over IPv4',
    use: 'Sends copied traffic to a device that analyzes it. Choose this tunnel under "Copy incoming traffic to" of the interface to watch.',
    mtu: 1446,
    protocol: '47 (GRE)',
  },
  ip6erspan: {
    label: 'IP6ERSPAN: a copy of traffic over IPv6',
    use: 'Like ERSPAN, for a device that the router reaches with IPv6.',
    overIpv6: true,
    mtu: 1418,
    protocol: '47 (GRE)',
  },
}

export interface TunnelValues extends InterfaceOptions {
  kind: string
  source: string
  sourceInterface: string
  remote: string
  multicast: boolean
  /** No secret, but masked because of its name. */
  key: Secret
  ttl: string
  tos: string
  noPmtuDiscovery: boolean
  ignoreDf: boolean
  hopLimit: string
  trafficClass: string
  flowLabel: string
  encapLimit: string
  erspanVersion: string
  erspanIndex: string
  erspanHardwareId: string
  erspanDirection: string
  prefix6rd: string
  relayPrefix6rd: string
  isSet: { key: boolean }
}

const blankTunnel: TunnelValues = {
  ...blankInterfaceOptions,
  kind: '',
  source: '',
  sourceInterface: '',
  remote: '',
  multicast: false,
  key: undefined,
  ttl: '',
  tos: '',
  noPmtuDiscovery: false,
  ignoreDf: false,
  hopLimit: '',
  trafficClass: '',
  flowLabel: '',
  encapLimit: '',
  erspanVersion: '',
  erspanIndex: '',
  erspanHardwareId: '',
  erspanDirection: '',
  prefix6rd: '',
  relayPrefix6rd: '',
  isSet: { key: false },
}

type OwnFields = Omit<TunnelValues, keyof InterfaceOptions>

const TUNNEL_PATHS: FieldPaths<OwnFields> = {
  kind: ['encapsulation'],
  source: ['source-address'],
  sourceInterface: ['source-interface'],
  remote: ['remote'],
  multicast: ['enable-multicast'],
  key: ['parameters', 'ip', 'key'],
  ttl: ['parameters', 'ip', 'ttl'],
  tos: ['parameters', 'ip', 'tos'],
  noPmtuDiscovery: ['parameters', 'ip', 'no-pmtu-discovery'],
  ignoreDf: ['parameters', 'ip', 'ignore-df'],
  hopLimit: ['parameters', 'ipv6', 'hoplimit'],
  trafficClass: ['parameters', 'ipv6', 'tclass'],
  flowLabel: ['parameters', 'ipv6', 'flowlabel'],
  encapLimit: ['parameters', 'ipv6', 'encaplimit'],
  erspanVersion: ['parameters', 'erspan', 'version'],
  erspanIndex: ['parameters', 'erspan', 'index'],
  erspanHardwareId: ['parameters', 'erspan', 'hw-id'],
  erspanDirection: ['parameters', 'erspan', 'direction'],
  prefix6rd: ['6rd-prefix'],
  relayPrefix6rd: ['6rd-relay-prefix'],
}

export const tunnelFormat: InterfaceFormat<TunnelValues> = {
  blank: blankTunnel,
  parse: (node) => ({
    ...readFields<OwnFields>(node, blankTunnel, TUNNEL_PATHS),
    ...parseInterfaceOptions(node),
    isSet: { key: ['parameters', 'ip', 'key'].reduce(child, node) !== undefined },
  }),
  toOps: (path, before, after): ConfigOp[] =>
    withNode(path, before, [
      ...fieldOps<OwnFields>(path, before ?? blankTunnel, after, TUNNEL_PATHS),
      ...interfaceOptionOps(path, before ?? blankTunnel, after),
    ]),
}

// --- what each kind can have ---------------------------------------------------

type OwnOption = Exclude<keyof OwnFields, 'kind' | 'source' | 'remote' | 'multicast' | 'isSet'>

/** The kinds that use an option. All others reject or ignore it. */
const KINDS_WITH: Record<OwnOption, string[]> = {
  sourceInterface: ['gre', 'ipip', 'ip6gre', 'ipip6', 'ip6ip6', 'erspan', 'ip6erspan'],
  key: ['gre', 'gretap', 'ip6gre', 'ip6gretap', 'erspan', 'ip6erspan'],
  ttl: ['gre', 'sit', 'ipip', 'gretap', 'ip6gretap', 'erspan', 'ip6erspan'],
  tos: ['gre', 'sit', 'ipip', 'gretap', 'ip6gretap', 'erspan', 'ip6erspan'],
  noPmtuDiscovery: ['gre', 'sit', 'ipip', 'gretap', 'erspan'],
  ignoreDf: ['gretap'],
  hopLimit: ['ip6gre', 'ipip6', 'ip6ip6'],
  trafficClass: ['ip6gre', 'ipip6', 'ip6ip6'],
  flowLabel: ['ip6gre', 'ipip6', 'ip6ip6'],
  encapLimit: ['ip6gre', 'ipip6', 'ip6ip6'],
  erspanVersion: ['erspan', 'ip6erspan'],
  erspanIndex: ['erspan', 'ip6erspan'],
  erspanHardwareId: ['erspan', 'ip6erspan'],
  erspanDirection: ['erspan', 'ip6erspan'],
  prefix6rd: ['sit'],
  relayPrefix6rd: ['sit'],
}

export const hasTunnelKey = ({ key, isSet }: TunnelValues) => (key === undefined ? isSet.key : !!key)

const canHave = ({ kind }: TunnelValues, option: OwnOption) => KINDS_WITH[option].includes(kind)

/** Whether to show the field of an option. One that the kind doesn't have
 * stays visible while it has a value, so that it can be removed. */
export const showsOption = (values: TunnelValues, option: OwnOption): boolean =>
  canHave(values, option) || (option === 'key' ? hasTunnelKey(values) : !!values[option])

// --- checks ----------------------------------------------------------------------

type Errors = Partial<Record<keyof OwnFields, string>>

/** What a tunnel still needs before VyOS accepts it. */
export function missingFields(values: TunnelValues): Errors {
  const { kind, source, sourceInterface, remote, erspanVersion, erspanDirection } = values
  const isErspan = KINDS_WITH.erspanVersion.includes(kind)
  const needsKey = isErspan || (kind === 'gre' && source.trim() === '0.0.0.0')
  return {
    kind: kind ? undefined : 'Choose a kind.',
    source:
      source.trim() || sourceInterface.trim()
        ? undefined
        : `Enter an address of this router${canHave(values, 'sourceInterface') ? ', or an interface' : ''}.`,
    remote: remote.trim() || kind === 'gre' ? undefined : 'Enter the address of the other side.',
    key:
      needsKey && !hasTunnelKey(values)
        ? `Enter a number. ${isErspan ? 'ERSPAN' : 'GRE from any address'} needs one.`
        : undefined,
    erspanDirection: isErspan && erspanVersion === '2' && !erspanDirection ? 'Choose a direction.' : undefined,
  }
}

/** What is wrong with the values. `others` are the other tunnels. */
export function tunnelErrors(values: TunnelValues, others: (TunnelValues & { name: string })[]): Errors {
  const { kind, key, ttl, noPmtuDiscovery, erspanVersion } = values
  const family = !kind ? undefined : TUNNEL_KINDS[kind]?.overIpv6 ? 'IPv6' : 'IPv4'
  const label = kind.toUpperCase()
  const notPossible = (option: OwnOption) =>
    showsOption(values, option) && !canHave(values, option) ? `Not possible with ${label}. Remove it.` : undefined
  const isKeyless = !hasTunnelKey(values)
  const ends = ({ source, sourceInterface, remote }: TunnelValues) =>
    [source, sourceInterface, remote].map((end) => end.trim()).join(' ')
  const same =
    kind && isKeyless && (values.source.trim() || values.sourceInterface.trim())
      ? others.find((other) => other.kind === kind && !hasTunnelKey(other) && ends(other) === ends(values))
      : undefined

  return {
    source: ipAddressError(values.source, family),
    remote:
      ipAddressError(values.remote, family) ??
      (same
        ? `${same.name} already connects the same two ends.${canHave(values, 'key') ? ' Give one of them a key.' : ''}`
        : undefined),
    sourceInterface: notPossible('sourceInterface'),
    // The others accept a key and ignore it.
    key:
      (['ipip', 'sit'].includes(kind) ? notPossible('key') : undefined) ??
      numberError(key ?? '', 0, 4294967295) ??
      (/^0\d*[89]/.test(key?.trim() ?? '') ? 'Leave out the zeros at the start.' : undefined),
    ttl:
      numberError(ttl, 0, 255) ??
      (noPmtuDiscovery && ttl.trim() !== '0' ? 'Enter 0, or let the router find the packet size.' : undefined),
    tos: numberError(values.tos, 0, 99),
    noPmtuDiscovery: noPmtuDiscovery ? notPossible('noPmtuDiscovery') : undefined,
    ignoreDf:
      notPossible('ignoreDf') ??
      (values.ignoreDf && !noPmtuDiscovery
        ? 'Only possible together with "Don\'t look for the largest packet size".'
        : undefined),
    hopLimit: numberError(values.hopLimit, 0, 255),
    trafficClass: hexError(values.trafficClass, 2),
    flowLabel: values.flowLabel.trim() === 'inherit' ? undefined : hexError(values.flowLabel, 5),
    encapLimit: values.encapLimit.trim() === 'none' ? undefined : numberError(values.encapLimit, 0, 255),
    erspanIndex: numberError(values.erspanIndex, 0, 63),
    erspanHardwareId:
      numberError(values.erspanHardwareId, 0, 1048575) ??
      (values.erspanHardwareId.trim() && canHave(values, 'erspanHardwareId') && erspanVersion !== '2'
        ? 'Only version 2 has this.'
        : undefined),
    erspanDirection:
      values.erspanDirection && canHave(values, 'erspanDirection') && erspanVersion !== '2'
        ? 'Only version 2 has this.'
        : undefined,
  }
}

export function hexError(input: string, digits: number): string | undefined {
  if (input.trim() && !new RegExp(`^(0x)?0?[\\da-f]{1,${digits}}$`, 'i').test(input.trim())) {
    return `Enter up to ${digits} hexadecimal digits, like 0x1c.`
  }
}

/** The largest MTU over a line with 1500 bytes. */
export function largestMtu(values: TunnelValues): number | undefined {
  const mtu = TUNNEL_KINDS[values.kind]?.mtu
  const isErspan = canHave(values, 'erspanVersion')
  return mtu && canHave(values, 'key') && !isErspan && hasTunnelKey(values) ? mtu - 4 : mtu
}
