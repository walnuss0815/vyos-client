import { describe, expect, it } from 'vitest'
import { parseRulesets } from './firewallParse'
import { hasOtherConditions, summarizeConditions, summarizeEffects, summarizeSource } from './ruleSummary'

const describeRule = (raw: object, family: 'ipv4' | 'ipv6' | 'bridge' = 'ipv4') => summarizeConditions({ family, raw })
const parse = (raw: object) => parseRulesets({ ipv4: { name: { X: { rule: { '10': raw } } } } })[0].rules[0]

describe('summarizeSource', () => {
  it('shows everything a side matches', () => {
    expect(summarizeSource(parse({}))).toBe('any')
    const source = { address: '192.0.2.1', port: '80', group: { 'mac-group': 'M', 'domain-group': 'D' } }
    expect(summarizeSource(parse({ source }))).toBe('192.0.2.1 :80 grp:M grp:D')
    const masked = { fqdn: 'example.com', 'mac-address': '!00:11:22:00:00:00', 'mac-address-mask': 'ff:ff:ff:00:00:00', 'address-mask': '0.0.0.255' }
    expect(summarizeSource(parse({ source: masked }))).toBe('example.com !00:11:22:00:00:00/ff:ff:ff:00:00:00 mask 0.0.0.255')
  })

  it('never says any for something it does not know', () => {
    expect(summarizeSource(parse({ source: { geoip: { 'something-new': 'de' } } }))).toBe('other conditions')
    expect(summarizeSource(parse({ source: { group: { 'something-new': 'R' } } }))).toBe('other conditions')
  })

  it('names countries, AS numbers and groups of all kinds', () => {
    const source = (raw: object) => summarizeSource(parse({ source: raw }))
    expect(source({ geoip: { 'country-code': ['de', 'at'] } })).toBe('Germany, Austria')
    expect(source({ geoip: { 'country-code': 'de', 'inverse-match': {} }, port: '80' })).toBe('all but Germany :80')
    expect(source({ geoip: { 'country-code': ['de', 'at', 'ch', 'fr', 'it', 'es'] } })).toBe('Germany, Austria, Switzerland, France and 2 more')
    expect(source({ geoip: { asn: '13335' } })).toBe('AS13335')
    expect(source({ group: { 'remote-group': 'R', 'dynamic-address-group': '!D' } })).toBe('grp:R grp:!D')
    // VyOS ignores the inversion without countries.
    expect(source({ geoip: { 'inverse-match': {} } })).toBe('any')
  })
})

describe('a bridge rule', () => {
  it('is described with its VLAN and both versions of IP', () => {
    const raw = {
      'ethernet-type': '802.1q',
      vlan: { id: '10-20', priority: '3', 'ethernet-type': 'ipv6' },
      icmpv6: { type: '128' },
      ttl: { eq: '1' },
      'hop-limit': { gt: '5' },
      source: { group: { 'ipv4-network-group': 'A', 'ipv6-network-group': 'B' } },
    }
    expect(describeRule(raw, 'bridge')).toBe(
      'Ethernet type 802.1q, VLAN 10-20, VLAN priority 3, in the VLAN ipv6, ICMPv6 type 128, TTL 1, hop limit above 5',
    )
    expect(summarizeSource({ family: 'bridge', raw })).toBe('grp:A grp:B')
  })
})

describe('summarizeConditions', () => {
  it.each([
    [{ action: 'accept', log: {}, set: { dscp: '1' }, 'jump-target': 'X' }, ''],
    [{ 'inbound-interface': { name: 'eth1' }, 'outbound-interface': { group: 'WAN' } }, 'from eth1, to grp:WAN'],
    [{ icmp: { 'type-name': 'echo-request' } }, 'ICMP echo-request'],
    [{ icmp: { type: '3', code: '4' } }, 'ICMP type 3 code 4'],
    // Not an option of an IPv4 rule.
    [{ icmpv6: { type: '128' } }, 'other conditions'],
    [{ state: ['established', 'related'] }, 'state established or related'],
    [{ state: 'new' }, 'state new'],
    [{ tcp: { flags: { syn: {}, not: { ack: {} } }, mss: '1-500' } }, 'TCP flags syn !ack, MSS 1-500'],
    [{ limit: { rate: '5/minute', burst: '9' }, recent: { count: '5', time: 'hour' } }, 'at most 5/minute, burst 9, over 5/hour from the same address'],
    [{ time: { weekdays: 'Monday,Tuesday', starttime: '08:00', stoptime: '18:00' } }, 'Mon Tue from 08:00 until 18:00'],
    [{ ttl: { gt: '5' }, mark: '!7', 'connection-mark': ['1', '2'] }, 'TTL above 5, mark !7, connection mark 1 or 2'],
    [{ dscp: '46', 'dscp-exclude': ['1', '2'], 'packet-length': '64', 'packet-type': 'host' }, 'length 64, DSCP 46, DSCP not 1 or 2, packet type host'],
    [{ fragment: { 'match-frag': {} }, ipsec: { 'match-none-in': {} } }, 'later fragments, came without IPsec'],
    [{ 'connection-status': { nat: 'source' }, 'conntrack-helper': 'ftp' }, 'source NAT, helper ftp'],
    [{ fib: { lookup: 'source-address', match: { 'route-type': '!local' } } }, 'source address is not local'],
    [{ gre: { key: '••••••••', flags: { checksum: { unset: {} } } } }, 'GRE key no checksum'],
    [{ 'something-new': '1' }, 'other conditions'],
  ])('describes %j', (raw, text) => {
    expect(describeRule(raw)).toBe(text)
  })

  it('uses the names of IPv6', () => {
    expect(describeRule({ icmpv6: { type: '128' }, 'hop-limit': { eq: '255' } }, 'ipv6')).toBe('ICMP type 128, hop limit 255')
  })
})

describe('summarizeEffects', () => {
  it.each([
    [{ action: 'accept', state: 'new' }, ''],
    [{ action: 'queue', queue: '0-3', 'queue-options': ['bypass', 'fanout'] }, 'to queue 0-3, bypass, fanout'],
    [{ set: { mark: '5', ttl: '64' }, log: {}, 'log-options': { level: 'info' } }, 'sets mark 5, TTL 64, logged as info'],
    [
      { 'add-address-to-group': { 'source-address': { 'address-group': 'A', timeout: '1h' }, 'destination-address': { 'address-group': 'B' } } },
      'adds source to A for 1h, adds destination to B',
    ],
    [{ action: 'synproxy', synproxy: { tcp: { mss: '1460', 'window-scale': '7' } } }, 'MSS 1460, window scale 7'],
  ])('describes %j', (raw, text) => {
    expect(summarizeEffects({ family: 'ipv4', raw })).toBe(text)
  })
})

describe('hasOtherConditions', () => {
  it('is true for whatever the form does not show', () => {
    expect(hasOtherConditions(parse({ action: 'accept', source: { port: '1' }, icmp: { 'type-name': 'redirect' } }))).toBe(false)
    for (const raw of [
      { 'something-new': '1' },
      { limit: { 'something-new': '1' } },
      { source: { geoip: { 'something-new': 'de' } } },
      { destination: { group: { 'something-new': 'R' } } },
    ]) {
      expect(hasOtherConditions(parse(raw))).toBe(true)
    }
  })
})
