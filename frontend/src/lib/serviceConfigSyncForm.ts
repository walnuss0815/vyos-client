import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, entriesOf, isRecord } from './configTree'
import type { ConfigOp } from './vyosApi'

interface SyncFields {
  mode: string
  address: string
  key: Secret
  port: string
  timeout: string
  excludedPaths: string[]
}

export interface ConfigSyncValues extends SyncFields {
  /** What is copied, such as "firewall" or "system time-zone". */
  sections: string[]
  hasKey: boolean
}

const BLANK: SyncFields = { mode: '', address: '', key: undefined, port: '', timeout: '', excludedPaths: [] }

const PATHS: FieldPaths<SyncFields> = {
  mode: ['mode'],
  address: ['secondary', 'address'],
  key: ['secondary', 'key'],
  port: ['secondary', 'port'],
  timeout: ['secondary', 'timeout'],
  excludedPaths: ['exclude-path'],
}

interface SectionGroup {
  title: string
  sections: string[]
  /** Starts folded. */
  rare?: boolean
}

const below = (area: string, parts: string) => parts.split(' ').map((part) => `${area} ${part}`)

/** Everything that VyOS can copy. High availability is not among it. */
export const SECTION_GROUPS: SectionGroup[] = [
  { title: 'Rules', sections: ['firewall', 'nat', 'nat66', 'policy', 'qos policy', 'qos interface'] },
  {
    title: 'System',
    sections: below('system', 'conntrack static-host-mapping time-zone sysctl option login flow-accounting sflow'),
  },
  {
    title: 'Services',
    rare: true,
    sections: below(
      'service',
      'console-server dhcp-relay dhcp-server dhcpv6-relay dhcpv6-server dns lldp mdns monitoring ndp-proxy ntp snmp tftp-server webproxy',
    ),
  },
  { title: 'VPN and certificates', rare: true, sections: ['vpn', 'pki'] },
  {
    title: 'Routing',
    rare: true,
    sections: [
      ...below(
        'protocols',
        'static failover bgp ospf ospfv3 isis rip ripng babel bfd rpki pim pim6 igmp-proxy mpls segment-routing nhrp',
      ),
      'vrf',
    ],
  },
  {
    title: 'Interfaces',
    rare: true,
    sections: below(
      'interfaces',
      'ethernet bonding bridge pppoe wireguard openvpn tunnel vti dummy loopback vxlan geneve l2tpv3 macsec pseudo-ethernet virtual-ethernet input wireless wwan sstpc',
    ),
  },
]

/** What two routers with VRRP usually have in common, without anything that
 * can only exist once. */
export const VRRP_PAIR_SECTIONS = [
  'firewall',
  'nat',
  'nat66',
  'policy',
  'qos policy',
  'system conntrack',
  'system static-host-mapping',
  'system time-zone',
]

/** The areas that VyOS copies as a whole if none of their parts is chosen. */
const AREAS = ['interfaces', 'protocols', 'qos', 'service', 'system']

export const isWholeArea = (section: string) => AREAS.includes(section)
const areaOf = (section: string) => section.split(' ')[0]

export const configSyncPath = (...rest: string[]) => ['service', 'config-sync', ...rest]
const sectionPath = (section: string) => configSyncPath('section', ...section.split(' '))

export function parseConfigSync(node: unknown): ConfigSyncValues & { enabled: boolean } {
  return {
    ...readFields(node, BLANK, PATHS),
    enabled: node !== undefined,
    hasKey: child(child(node, 'secondary'), 'key') !== undefined,
    sections: entriesOf(child(node, 'section')).flatMap(([area, parts]) =>
      isRecord(parts) && Object.keys(parts).length > 0 ? entriesOf(parts).map(([part]) => `${area} ${part}`) : [area],
    ),
  }
}

/** `chosen` without the areas as a whole of which it also has a part: VyOS then
 * only copies the part. */
export const withoutCoveredAreas = (chosen: string[]) =>
  chosen.filter(
    (section) => !isWholeArea(section) || !chosen.some((other) => other !== section && areaOf(other) === section),
  )

function sectionOps(before: string[], after: string[]): ConfigOp[] {
  const removed = before.filter((section) => !after.includes(section))
  // An empty area would copy all of it.
  const emptied = AREAS.filter(
    (area) => removed.some((section) => areaOf(section) === area) && !after.some((section) => areaOf(section) === area),
  )
  return [
    ...after
      .filter((section) => !before.includes(section))
      .map((section): ConfigOp => ({ op: 'set', path: sectionPath(section) })),
    ...removed
      .filter((section) => !isWholeArea(section) && !emptied.includes(areaOf(section)))
      .map((section): ConfigOp => ({ op: 'delete', path: sectionPath(section) })),
    ...emptied.map((area): ConfigOp => ({ op: 'delete', path: sectionPath(area) })),
  ]
}

export function configSyncToOps(before: ConfigSyncValues, after: ConfigSyncValues): ConfigOp[] {
  return [
    ...fieldOps<SyncFields>(configSyncPath(), before, after, PATHS),
    ...sectionOps(before.sections, after.sections),
  ]
}

/** What can go wrong on the second router with these sections. VyOS leaves out the
 * addresses of Ethernet ports since 2026.11. */
export function sectionWarnings(sections: string[], leavesOutAddresses = true): string[] {
  const has = (...names: string[]) => names.some((name) => sections.includes(name) || sections.includes(areaOf(name)))
  return [
    ...(sections.some((section) => areaOf(section) === 'interfaces')
      ? [
          `Interfaces: the second router gets the same addresses, also those of VLANs, and the settings of its network cards change. Both routers then answer for the same address, and you can lose the connection to the second one.${leavesOutAddresses ? ' VyOS only leaves out the addresses of Ethernet ports themselves.' : ''}`,
        ]
      : []),
    ...(has('system login')
      ? [
          'System login: users and passwords of this router replace those of the second one. If yours is not among them, you can no longer sign in there.',
        ]
      : []),
    ...(sections.includes('service')
      ? [
          'Service: the second router also gets this config sync and the keys of the HTTPS API, so other apps can lose their access.',
        ]
      : []),
    ...(has('service dhcp-server', 'service dhcpv6-server')
      ? ['DHCP server: both routers would give out the same addresses at the same time.']
      : has('vrf')
        ? ['DHCP server: if a VRF has one, both routers would give out the same addresses at the same time.']
        : []),
    ...(has('protocols static', 'protocols failover', 'vrf')
      ? [
          'Static routes: with load, they replace those of the second router, also its default route. If it has another gateway, you can lose the connection to it.',
        ]
      : []),
    ...(has('protocols bgp', 'protocols ospf', 'protocols ospfv3', 'protocols isis', 'protocols mpls', 'vrf')
      ? ['Routing: router IDs and own addresses must not exist twice. Other routers can lose their routes.']
      : []),
    ...(has('vpn') ? ['VPN: both routers would connect to the same places with the same keys.'] : []),
    ...(has('pki')
      ? [
          "Certificates (pki): with load, those that only exist on the second router are deleted there. If its HTTPS API or a VPN uses one of them, it refuses everything that is copied, and this app can't show that.",
        ]
      : []),
  ]
}

export const DEFAULT_TIMEOUT = 60
/** After this many seconds, this app stops waiting for a commit. */
export const APP_TIMEOUT = 55
