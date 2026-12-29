import { child, isRecord } from './configTree'
import { countryName } from './countries'
import { parseMatch } from './firewallParse'
import { GRE_KEY_PATH, hasOtherRuleConditions, readRule, WEEKDAYS, weekdaysOf, type RuleFormValues } from './firewallRuleForm'
import type { FirewallRule } from './firewallTypes'
import { get } from './queuedRows'

export const OTHER_CONDITIONS = 'other conditions'

type RawRule = Pick<FirewallRule, 'family' | 'raw'>

interface Match {
  address?: string
  addressMask?: string
  fqdn?: string
  port?: string
  addressGroup?: string
  networkGroup?: string
  ipv6AddressGroup?: string
  ipv6NetworkGroup?: string
  portGroup?: string
  macAddress?: string
  macAddressMask?: string
  macGroup?: string
  domainGroup?: string
  remoteGroup?: string
  dynamicGroup?: string
  countries?: string[]
  asNumbers?: string[]
  geoipInverse?: boolean
  /** Whether it has conditions besides these. */
  other: boolean
}

/** The source or destination of a firewall or NAT rule, in short. */
export function summarizeMatch(match: Match): string {
  const groups = [
    match.addressGroup,
    match.networkGroup,
    match.ipv6AddressGroup,
    match.ipv6NetworkGroup,
    match.portGroup,
    match.macGroup,
    match.domainGroup,
    match.remoteGroup,
    match.dynamicGroup,
  ]
  const places = [...(match.countries ?? []).map(countryName), ...(match.asNumbers ?? []).map((number) => `AS${number}`)]
  const parts = [
    match.address,
    match.fqdn,
    places.length > 0 && `${match.geoipInverse ? 'all but ' : ''}${shorten(places)}`,
    match.port && `:${match.port}`,
    match.macAddress && withMask(match.macAddress, match.macAddressMask),
    ...groups.map(group),
    match.addressMask && `mask ${match.addressMask}`,
    match.other && OTHER_CONDITIONS,
  ]
  return parts.filter(Boolean).join(' ') || 'any'
}

const MAX_PLACES = 5
const shorten = (places: string[]) =>
  places.length > MAX_PLACES
    ? `${places.slice(0, MAX_PLACES - 1).join(', ')} and ${places.length - MAX_PLACES + 1} more`
    : places.join(', ')

const withMask = (address: string, mask?: string) => (mask ? `${address}/${mask}` : address)

const words = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ')
const list = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(', ')
const either = (label: string, values: string[]) => values.length > 0 && `${label} ${values.join(' or ')}`
const group = (name = '') => name && `grp:${name}`
const labelled = (label: string, value: string) => value && `${label} ${value}`

/** Whether a firewall rule has conditions that its form doesn't show. */
export function hasOtherConditions(rule: RawRule): boolean {
  const { family, raw } = rule
  return (
    hasOtherRuleConditions(rule) ||
    parseMatch(family, child(raw, 'source')).other ||
    parseMatch(family, child(raw, 'destination')).other
  )
}

/** Remembers the summary of a rule until the rule changes: the list asks for
 * all of them each time it renders, and there can be thousands. */
function remembered(summarize: (rule: RawRule) => string) {
  const summaries = new WeakMap<object, string>()
  return (rule: RawRule): string => {
    const key = isRecord(rule.raw) ? rule.raw : {}
    const summary = summaries.get(key) ?? summarize(rule)
    summaries.set(key, summary)
    return summary
  }
}

export const summarizeSource = remembered(({ family, raw }) =>
  summarizeMatch(parseMatch(family, child(raw, 'source'))),
)
export const summarizeDestination = remembered(({ family, raw }) =>
  summarizeMatch(parseMatch(family, child(raw, 'destination'))),
)

/** What a firewall rule matches besides protocol, source and destination.
 * Whatever this app doesn't know counts as a condition, so that a rule never
 * looks less restricted than it is. */
export const summarizeConditions = remembered((rule) => {
  const values = readRule(rule.family, rule.raw)
  const inbound = words(values.inboundInterface, group(values.inboundInterfaceGroup))
  const outbound = words(values.outboundInterface, group(values.outboundInterfaceGroup))
  const ttl = rule.family === 'ipv6' ? 'hop limit' : 'TTL'

  return list(
    either('state', values.state),
    labelled('from', inbound),
    labelled('to', outbound),
    labelled('Ethernet type', values.ethernetType),
    labelled('VLAN', values.vlanId),
    labelled('VLAN priority', values.vlanPriority),
    labelled('in the VLAN', values.vlanEthernetType),
    summarizeIcmp(values),
    summarizeTcp(values),
    summarizeGre(values, rule.raw),
    labelled('at most', values.limitRate),
    labelled('burst', values.limitBurst),
    (values.recentCount || values.recentTime) &&
      `over ${values.recentCount}/${values.recentTime} from the same address`,
    summarizeTime(values),
    labelled(ttl, values.ttlEqual),
    labelled(`${ttl} above`, values.ttlAbove),
    labelled(`${ttl} below`, values.ttlBelow),
    labelled('hop limit', values.hopLimitEqual),
    labelled('hop limit above', values.hopLimitAbove),
    labelled('hop limit below', values.hopLimitBelow),
    either('length', values.packetLength),
    either('length not', values.packetLengthExclude),
    either('DSCP', values.dscp),
    either('DSCP not', values.dscpExclude),
    labelled('packet type', values.packetType),
    values.laterFragments && 'later fragments',
    values.noLaterFragments && 'no later fragments',
    labelled('mark', values.mark),
    either('connection mark', values.connectionMark),
    values.ipsecIn && 'came through IPsec',
    values.noIpsecIn && 'came without IPsec',
    values.ipsecOut && 'leaves through IPsec',
    values.noIpsecOut && 'leaves without IPsec',
    values.natStatus && `${values.natStatus} NAT`,
    either('helper', values.conntrackHelper),
    summarizeRoute(values),
    hasOtherRuleConditions(rule) && OTHER_CONDITIONS,
  )
})

/** What a firewall rule does with a packet besides its action. */
export const summarizeEffects = remembered(({ family, raw }) => {
  const values = readRule(family, raw)
  const changes = list(
    labelled('mark', values.setMark),
    labelled('connection mark', values.setConnectionMark),
    labelled('DSCP', values.setDscp),
    labelled('MSS', values.setTcpMss),
    labelled(family === 'ipv6' ? 'hop limit' : 'TTL', values.setTtl),
    labelled('hop limit', values.setHopLimit),
  )
  return list(
    labelled('to flowtable', values.offloadTarget),
    labelled('to queue', values.queue),
    values.queueOptions.join(', '),
    labelled('sets', changes),
    summarizeAdding('source', values.addSourceTo, values.addSourceFor),
    summarizeAdding('destination', values.addDestinationTo, values.addDestinationFor),
    labelled('MSS', values.synproxyMss),
    labelled('window scale', values.synproxyWindowScale),
    values.log && words('logged', labelled('as', values.logLevel), labelled('to group', values.logGroup)),
    values.lastUsed && 'last use recorded',
  )
})

const summarizeAdding = (side: string, group: string, timeout: string) =>
  group && words(`adds ${side} to`, group, labelled('for', timeout))

function summarizeIcmp(values: RuleFormValues) {
  const summarize = (label: string, name: string, type: string, code: string) =>
    // VyOS ignores the numbers next to a name.
    labelled(label, name || words(labelled('type', type), labelled('code', code)))
  return list(
    summarize('ICMP', values.icmpTypeName, values.icmpType, values.icmpCode),
    summarize('ICMPv6', values.icmpv6TypeName, values.icmpv6Type, values.icmpv6Code),
  )
}

function summarizeTcp({ tcpFlags, tcpFlagsUnset, tcpMss }: RuleFormValues) {
  const flags = [...tcpFlags, ...tcpFlagsUnset.map((flag) => `!${flag}`)].join(' ')
  return list(labelled('TCP flags', flags), labelled('MSS', tcpMss))
}

function summarizeGre(values: RuleFormValues, raw: unknown) {
  const flag = (name: string, has: boolean, hasNot: boolean) => (hasNot ? `no ${name}` : has && name)
  return labelled(
    'GRE',
    words(
      labelled('version', values.greVersion),
      labelled('with', values.greInnerProtocol),
      flag('key', values.greHasKey || get(raw, GRE_KEY_PATH) !== undefined, values.greHasNoKey),
      flag('checksum', values.greHasChecksum, values.greHasNoChecksum),
      flag('sequence', values.greHasSequence, values.greHasNoSequence),
    ),
  )
}

function summarizeTime(values: RuleFormValues) {
  return words(
    ...weekdaysOf(values.weekdays).map((day) => (WEEKDAYS.includes(day) ? day.slice(0, 3) : day)),
    labelled('from', words(values.startDate, values.startTime)),
    labelled('until', words(values.stopDate, values.stopTime)),
  )
}

function summarizeRoute({ routeLookup, routeType }: RuleFormValues) {
  if (routeLookup.length === 0 && !routeType) return ''
  const type = routeType.startsWith('!') ? `not ${routeType.slice(1)}` : routeType
  return `${routeLookup.join(' and ').replaceAll('-', ' ')} is ${type}`
}
