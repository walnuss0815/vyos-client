import { addressBar } from './addressBar'
import { asArray, asString, child } from './configTree'
import type { RulesetRef } from './firewallParse'
import type { MatchFormValues } from './firewallTypes'
import type { RuleFormValues } from './firewallRuleForm'
import { accessThrough, type VrrpGroup, type VrrpSyncGroup } from './haVrrpForm'
import { interfacesUnder } from './interfaceParse'
import { appPort, matchesPorts, type PortRange } from './natWarnings'
import type { AccessAddresses } from './vyosApi'

/** Whether `name` is the interface `pattern`, where eth1.* stands for all VLANs of eth1. */
export const matchesInterface = (pattern: string, name: string) =>
  pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : pattern === name

/** Whether a rule for this interface or group of interfaces sees some traffic. True if that isn't certain. Both
 * can start with an exclamation mark, or be empty. */
type InterfaceMatch = (name: string, group: string) => boolean

/** How the user is connected, for the rules of the firewall and of NAT. What isn't certain makes rules count. */
export interface AppConnection extends Pick<Location, 'hostname' | 'port' | 'protocol'> {
  /** For the traffic of the user. */
  comesThrough: InterfaceMatch
  /** For the traffic between this app and the API of VyOS. */
  isOwnTraffic: InterfaceMatch
  /** For VRRP, if it decides who has the address that the user reached this app at. */
  isVrrp: InterfaceMatch
  /** Whether the user certainly comes through a network card, and not through a VPN. */
  isDirect: boolean
  /** Whether the app can run on another machine than the router: then it needs DNS and DHCP there too. */
  isAppAway: boolean
  /** Whether the way to the user, or from the app to VyOS, can go over other routers. */
  needsRoutes: boolean
  /** Whether IPv6 certainly has nothing to do with the access. */
  isOnlyIpv4: boolean
  /** Whether the user is connected over IPv6, if that is known. */
  isIpv6?: boolean
  /** Where this app listens: as the browser sees it, and as it is on the router, behind a NAT. */
  ports: number[]
  /** Where the API of VyOS listens, if that is known. */
  apiPorts?: number[]
}

interface ConnectionSource {
  access: Pick<AccessAddresses, 'client' | 'clientInterface' | 'clientGateways' | 'apiReach' | 'apiPort' | 'appPort'>
  location: Pick<Location, 'hostname' | 'port' | 'protocol'>
  /** The interface with the address of the address bar. */
  namedInterface: string | undefined
  /** The configuration below `interfaces` on the router. */
  interfaces: unknown
  /** Whether the queue moves interfaces, for example into a bridge: rules can then see them under another name. */
  movesInterfaces: boolean
  /** The configuration below these nodes, on the router and with the queue: VyOS commits both at once, and what
   * is in only one of them counts too. Undefined while it isn't known. */
  firewalls: unknown[]
  https: unknown[]
  vrrpGroups: Pick<VrrpGroup, 'name' | 'interface' | 'disabled' | 'addresses' | 'excludedAddresses'>[] | undefined
  vrrpSyncGroups: Pick<VrrpSyncGroup, 'members'>[]
}

// What carries IP packets without being a tunnel inside of others.
const DIRECT = /^(eth|lan|bond|br|wlan|wwan|veth|peth|pppoe|macsec)\d/
// Their routes have no gateway, and the user can still be many hops away.
const POINT_TO_POINT = /^(wwan|pppoe)\d/

/** The interfaces of a group and of those that it includes, or undefined if one is missing. */
function groupMembers(firewall: unknown, group: string, seen: string[] = []): string[] | undefined {
  if (seen.includes(group)) return []
  const node = child(child(child(firewall, 'group'), 'interface-group'), group)
  if (node === undefined) return
  const included = asArray(child(node, 'include')).map((other) => groupMembers(firewall, other, [...seen, group]))
  if (included.includes(undefined)) return
  return [...asArray(child(node, 'interface')), ...included.flatMap((names) => names ?? [])]
}

export function appConnection(source: ConnectionSource): AppConnection {
  const { access, location, namedInterface, interfaces, movesInterfaces, firewalls, https, vrrpGroups, vrrpSyncGroups } = source
  const { client, clientInterface, clientGateways, apiReach, apiPort, appPort: ownPort } = access

  /** For traffic that comes through one of these interfaces, or through one that they run over. */
  const through = (owns: string[]): InterfaceMatch => {
    const names = owns.flatMap((own) => interfacesUnder(own, interfaces))
    // A VRRP group can have an interface of its own, such as eth0v10v4.
    const isListed = (patterns: string[]) =>
      patterns.some((pattern) => names.some((name) => matchesInterface(pattern, name) || pattern.startsWith(`${name}v`)))
    return (name, group) => {
      const isAny = (spec: string) => !spec || spec === 'any' || spec.startsWith('!')
      const [one, list] = [name.trim(), group.trim()]
      if (!isAny(one) && !isListed([one])) return false
      if (isAny(list)) return true
      const members = firewalls.map((firewall) => groupMembers(firewall, list)).filter((names) => names !== undefined)
      return members.length === 0 || members.some(isListed)
    }
  }
  const everywhere: InterfaceMatch = () => true

  const reached = vrrpGroups?.filter((group) => accessThrough(group, location.hostname) !== 'no')
  // The groups of a sync group change state together: a rule can also cut off the advertisements of the others.
  const names = reached?.map(({ name }) => name) ?? []
  const synced = vrrpSyncGroups.filter(({ members }) => members.some((member) => names.includes(member))).flatMap(({ members }) => members)
  const vrrpInterfaces = vrrpGroups?.filter(({ name }) => names.includes(name) || synced.includes(name))
  const isLocal = apiReach === 'local'
  // Without the interfaces, the members of bridges and bonds are missing.
  const isKnown = interfaces !== undefined
  const isIpv6 = client ? client.includes(':') : undefined
  return {
    hostname: location.hostname,
    port: location.port,
    protocol: location.protocol,
    comesThrough:
      clientInterface && !movesInterfaces && isKnown
        ? through([clientInterface, ...(namedInterface ? [namedInterface] : [])])
        : everywhere,
    isOwnTraffic: isLocal ? through(['lo']) : everywhere,
    isVrrp: !vrrpInterfaces || !isKnown ? everywhere : vrrpInterfaces.length > 0 ? through(vrrpInterfaces.map((group) => group.interface)) : () => false,
    isDirect: isKnown && !!clientInterface && interfacesUnder(clientInterface, interfaces).every((name) => DIRECT.test(name)),
    // The gateways of a route are only known for IPv4, and over PPPoE there are none.
    needsRoutes:
      isIpv6 !== false ||
      clientGateways.length > 0 ||
      (!!clientInterface && interfacesUnder(clientInterface, interfaces).some((name) => POINT_TO_POINT.test(name))) ||
      !(isLocal || apiReach === 'link'),
    isAppAway: !isLocal,
    isOnlyIpv4: isIpv6 === false && isLocal,
    isIpv6,
    ports: [appPort(location), ...(ownPort ? [ownPort] : [])],
    apiPorts:
      apiPort && !https.includes(undefined)
        ? [apiPort, ...https.map((node) => Number(asString(child(node, 'port')) ?? 443))]
        : undefined,
  }
}

type Ports = Pick<MatchFormValues, 'port' | 'portGroup'>

/** What of a rule tells whether it can see the traffic of the user. */
export interface AccessRule
  extends Pick<
    RuleFormValues,
    | 'action'
    | 'protocol'
    | 'state'
    | 'inboundInterface'
    | 'inboundInterfaceGroup'
    | 'outboundInterface'
    | 'outboundInterfaceGroup'
    | 'addSourceTo'
    | 'addDestinationTo'
  > {
  source: Ports
  destination: Ports
}

/** Reads it from the rule as VyOS has it: there can be thousands, and the form has far more. */
export function accessRule(raw: unknown): AccessRule {
  const text = (...path: string[]) => asString(path.reduce(child, raw)) ?? ''
  const ports = (side: string) => ({ port: text(side, 'port'), portGroup: text(side, 'group', 'port-group') })
  return {
    action: text('action'),
    protocol: text('protocol'),
    state: asArray(child(raw, 'state')),
    inboundInterface: text('inbound-interface', 'name'),
    inboundInterfaceGroup: text('inbound-interface', 'group'),
    outboundInterface: text('outbound-interface', 'name'),
    outboundInterfaceGroup: text('outbound-interface', 'group'),
    addSourceTo: text('add-address-to-group', 'source-address', 'address-group'),
    addDestinationTo: text('add-address-to-group', 'destination-address', 'address-group'),
    source: ports('source'),
    destination: ports('destination'),
  }
}

/** What the other side of a connection uses. */
const HIGH_PORTS: PortRange = [1024, 65_535]
const IKE: PortRange[] = [[500, 500], [4500, 4500]]
const DHCP: PortRange[] = [[67, 68]]
const DHCPV6: PortRange[] = [[546, 547]]
/** Also multicast DNS, for names that end with .local. */
const DNS: PortRange[] = [[53, 53], [5353, 5353]]
/** What brings routes, and keeps them: BGP, RIP, RIPng, LDP, and with the high ports Babel, BFD, and VPNs that
 * such a session can go through. */
const ROUTING: PortRange[] = [[179, 179], [520, 521], [646, 646], ...IKE, HIGH_PORTS]

const isOneOf = (names: string[], protocol: string) =>
  ['', 'all'].includes(protocol) || (protocol.startsWith('!') ? !names.includes(protocol.slice(1)) : names.includes(protocol))
const TCP = ['tcp', 'tcp_udp', '6']
const UDP = ['udp', 'tcp_udp', '17']

/** Whether a rule of a ruleset that guards the router can see what the user's access needs. Only false if it
 * certainly can't: a question too many is better than none.
 *
 * So it goes by protocol, port and interface alone, and other conditions, such as addresses, MAC addresses,
 * marks or the time, are never a reason to ask nothing. */
export function canAffectAccess(rule: AccessRule, { family }: RulesetRef, app: AppConnection): boolean {
  // The state says nothing about the connection, and the ruleset behind a jump decides.
  if (rule.action === 'jump' || rule.state.some((state) => ['established', 'related'].includes(state))) return true
  // Other rules go by the group, such as for port knocking.
  if (rule.addSourceTo.trim() || rule.addDestinationTo.trim()) return true
  // Also ARP, and the traffic that bridges pass on.
  if (family === 'bridge') return true
  // A VPN can use any protocol and port, and its packets come through another interface.
  if (!app.isDirect) return true

  const protocol = rule.protocol.trim().toLowerCase()
  const isTcp = isOneOf(TCP, protocol)
  const isUdp = isOneOf(UDP, protocol)
  const isOnlyPorts = [...TCP, ...UDP].includes(protocol)
  // OSPF, ICMP for the size of packets, VRRP of the gateway, tunnels, and so on.
  if (app.needsRoutes && !isOnlyPorts) return true

  const isThrough = (match: InterfaceMatch) =>
    match(rule.inboundInterface, rule.inboundInterfaceGroup) && match(rule.outboundInterface, rule.outboundInterfaceGroup)
  const hasPort = ({ port, portGroup }: Ports, ranges: PortRange[]) =>
    !!portGroup.trim() || !port.trim() || matchesPorts(port.trim(), ranges)
  /** For the other side of a connection, which takes any high port: a single number is for something else. */
  const hasOther = (side: Ports, ranges: PortRange[]) =>
    hasPort(side, ranges) || (!/^\d+(,\d+)*$/.test(side.port.trim()) && hasPort(side, [HIGH_PORTS]))
  /** Requests to these ports, or the answers from them. */
  const hasPorts = (ranges: PortRange[] | undefined) =>
    !ranges ||
    (hasPort(rule.destination, ranges) && hasOther(rule.source, ranges)) ||
    (hasPort(rule.source, ranges) && hasOther(rule.destination, ranges))
  const single = (ports: number[]) => ports.map((port): PortRange => [port, port])

  const isIpv6 = family === 'ipv6'
  const isOwnFamily = app.isIpv6 === undefined || app.isIpv6 === isIpv6
  return (
    (isTcp && isOwnFamily && isThrough(app.comesThrough) && hasPorts(single(app.ports))) ||
    (isTcp && isThrough(app.isOwnTraffic) && hasPorts(app.apiPorts && single(app.apiPorts))) ||
    // IPsec has no interface of its own.
    (isUdp && isThrough(app.comesThrough) && hasPorts(IKE)) ||
    (isOneOf(['esp', '50'], protocol) && isThrough(app.comesThrough)) ||
    (isOneOf(['ah', '51'], protocol) && isThrough(app.comesThrough)) ||
    (isOneOf(['vrrp', '112'], protocol) && isThrough(app.isVrrp)) ||
    // The user, the machine of the app and the router can have their addresses from there.
    (isUdp && !isIpv6 && ((isOwnFamily && isThrough(app.comesThrough)) || app.isAppAway) && hasPorts(DHCP)) ||
    // IPv6 finds its neighbors with ICMP, and gets its prefix through the interface to the provider.
    (isIpv6 && !app.isOnlyIpv4 && (isOneOf(['ipv6-icmp', 'icmpv6', '58'], protocol) || (isUdp && hasPorts(DHCPV6)))) ||
    // The API can be reached by a name, too.
    ((addressBar(app.hostname).kind === 'name' || app.isAppAway) && hasPorts(DNS) && (isTcp || isUdp)) ||
    (app.needsRoutes && hasPorts(ROUTING))
  )
}
