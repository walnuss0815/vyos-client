import { jumpOf, type RouteMapRule } from './routeMapForm'

/** The conditions of a rule in words, such as "prefix list OWN, metric 100". */
export function describeMatch(rule: RouteMapRule): string {
  return (
    list([
      ['prefix list', rule.matchPrefixList],
      ['access list', rule.matchAccessList],
      ['length', slash(rule.matchPrefixLength)],
      ['IPv6 prefix list', rule.matchPrefixList6],
      ['IPv6 access list', rule.matchAccessList6],
      ['IPv6 length', slash(rule.matchPrefixLength6)],
      ['from', rule.matchProtocol],
      ['interface', rule.matchInterface],
      ['next hop', rule.matchNextHop],
      ['next hop in prefix list', rule.matchNextHopPrefixList],
      ['next hop in access list', rule.matchNextHopAccessList],
      ['next hop length', slash(rule.matchNextHopLength)],
      ['next hop is a', rule.matchNextHopType],
      ['IPv6 next hop', rule.matchNextHop6],
      ['IPv6 next hop in prefix list', rule.matchNextHopPrefixList6],
      ['IPv6 next hop in access list', rule.matchNextHopAccessList6],
      ['IPv6 next hop is a', rule.matchNextHopType6],
      ['neighbor', rule.matchPeer === '0.0.0.0' ? 'none (own routes)' : rule.matchPeer],
      ['learned from neighbor', rule.matchSourcePeer],
      ['sender in prefix list', rule.matchSourcePrefixList],
      ['sender in access list', rule.matchSourceAccessList],
      ['from VRF', rule.matchSourceVrf],
      ['AS path list', rule.matchAsPath],
      ['community list', rule.matchCommunity && rule.matchCommunity + (rule.matchCommunityExactly ? ' exactly' : '')],
      ['large community list', rule.matchLargeCommunity],
      ['extended community list', rule.matchExtendedCommunity],
      ['metric', rule.matchMetric],
      ['local preference', rule.matchLocalPreference],
      ['origin', rule.matchOrigin],
      ['tag', rule.matchTag],
      ['RPKI', rule.matchRpki],
      ['RPKI community', rule.matchRpkiCommunity],
      ['EVPN type', rule.matchEvpnType],
      ['VNI', rule.matchEvpnVni],
      ['route distinguisher', rule.matchEvpnDistinguisher],
      ['EVPN default route', rule.matchEvpnDefault],
      ['other conditions:', rule.otherMatch.join(' and ')],
    ]) || 'all routes'
  )
}

/** What a rule changes, in words. */
export function describeChanges(rule: RouteMapRule): string {
  return (
    list([
      ['metric', rule.setMetric],
      ['OSPF metric', rule.setMetricType.replace('-', ' ')],
      ['local preference', rule.setLocalPreference],
      ['weight', rule.setWeight],
      ['origin', rule.setOrigin],
      ['tag', rule.setTag],
      ['next hop', NEXT_HOPS[rule.setNextHop] ?? rule.setNextHop],
      ['IPv6 next hop', rule.setNextHop6],
      ['link-local next hop', rule.setNextHop6Local],
      ['IPv6 next hop is the neighbor', rule.setNextHop6Peer],
      ['prefer the global IPv6 next hop', rule.setNextHop6PreferGlobal],
      ['source address', rule.setSource],
      ['distance', rule.setDistance],
      ['table', rule.setTable],
      ['prepend AS', rule.setAsPathPrepend],
      ['repeat the last AS', rule.setAsPathPrependLast && `${rule.setAsPathPrependLast} times`],
      ['remove AS', rule.setAsPathExclude],
      ['add community', rule.addCommunities.join(' ')],
      ['replace communities with', rule.replaceCommunities.join(' ')],
      ['remove community list', rule.removeCommunityList],
      ['remove all communities', rule.removeCommunities],
      ['add large community', rule.addLargeCommunities.join(' ')],
      ['replace large communities with', rule.replaceLargeCommunities.join(' ')],
      ['remove large community list', rule.removeLargeCommunityList],
      ['remove all large communities', rule.removeLargeCommunities],
      ['route target', rule.setRouteTargets.join(' ')],
      ['site of origin', rule.setSitesOfOrigin.join(' ')],
      [
        'bandwidth',
        rule.setBandwidth &&
          (/^\d+$/.test(rule.setBandwidth) ? `${rule.setBandwidth} Mbit/s` : rule.setBandwidth) +
            (rule.setBandwidthNonTransitive ? ' only for the own AS' : ''),
      ],
      ['remove all extended communities', rule.removeExtendedCommunities],
      ['originator', rule.setOriginatorId],
      ['aggregator', [rule.setAggregatorAs && `AS ${rule.setAggregatorAs}`, rule.setAggregatorIp].filter(Boolean).join(' ')],
      ['mark as summarized', rule.setAtomicAggregate],
      ['EVPN gateway', [rule.setEvpnGateway4, rule.setEvpnGateway6].filter(Boolean).join(' ')],
      ['accept VPN routes over GRE', rule.setVpnOverGre],
      ['other changes:', rule.otherSet.join(' and ')],
    ]) || 'none'
  )
}

const NEXT_HOPS: Record<string, string> = { unchanged: 'stays unchanged', 'peer-address': 'is the neighbor' }

/** What happens after a match. `rules` are those of the same route map. */
export function describeNext(rule: RouteMapRule & { number: string }, rules: { number: string; queued?: string }[]): string {
  if (rule.action === 'deny') return 'route is dropped'

  const call = rule.call && `check route map ${rule.call}, then `
  const jump = jumpOf(rule)
  const from = jump?.rule === undefined ? Number(rule.number) + 1 : Number(jump.rule)
  const target = jump && rules.find((other) => other.queued !== 'deleted' && Number(other.number) >= from)
  return `${call}${target ? `go on with rule ${target.number}` : 'route is accepted'}`
}

const slash = (length: string) => length && `/${length}`

/** Those that are set, such as "metric 100, tag 5". */
function list(parts: [label: string, value: string | boolean][]) {
  return parts
    .filter(([, value]) => value)
    .map(([label, value]) => (value === true ? label : `${label} ${value}`))
    .join(', ')
}
