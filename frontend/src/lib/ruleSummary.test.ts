import { describe, expect, it } from 'vitest'
import { parseRulesets } from './firewallParse'
import { hasOtherConditions, summarizeConditions, summarizeMatch } from './ruleSummary'

const parse = (raw: object) => parseRulesets({ ipv4: { name: { X: { rule: { '10': raw } } } } })[0].rules[0]

describe('summarizeMatch', () => {
  it('shows everything a side matches', () => {
    expect(summarizeMatch(parse({}).source)).toBe('any')
    const source = { address: '192.0.2.1', port: '80', group: { 'mac-group': 'M', 'domain-group': 'D' } }
    expect(summarizeMatch(parse({ source }).source)).toBe('192.0.2.1 :80 grp:M grp:D')
  })

  it('never says any for something it does not know', () => {
    expect(summarizeMatch(parse({ source: { geoip: { 'country-code': 'de' } } }).source)).toBe('other conditions')
    expect(summarizeMatch(parse({ source: { group: { 'remote-group': 'R' } } }).source)).toBe('other conditions')
  })
})

describe('summarizeConditions', () => {
  it.each([
    [{ action: 'accept', log: {}, set: { dscp: '1' }, 'jump-target': 'X' }, ''],
    [{ 'inbound-interface': { name: 'eth1' }, 'outbound-interface': { group: 'WAN' } }, 'from eth1, to grp:WAN'],
    [{ icmp: { 'type-name': 'echo-request' } }, 'ICMP echo-request'],
    [{ icmpv6: { type: '128' } }, 'other conditions'],
    [{ state: ['established', 'related'] }, 'state established or related'],
    [{ state: 'new' }, 'state new'],
    [{ state: { invalid: 'enable' } }, 'state invalid'],
    [{ tcp: { flags: { syn: {} } } }, 'other conditions'],
    [{ 'something-new': '1' }, 'other conditions'],
  ])('describes %j', (raw, text) => {
    expect(summarizeConditions(raw)).toBe(text)
  })
})

describe('hasOtherConditions', () => {
  it('is true for whatever the form does not show', () => {
    expect(hasOtherConditions(parse({ action: 'accept', source: { port: '1' }, icmp: { 'type-name': 'redirect' } }))).toBe(false)
    for (const raw of [
      { state: 'new' },
      { limit: { rate: '1/second' } },
      { 'inbound-interface': { group: 'LAN' } },
      { source: { fqdn: 'example.com' } },
      { destination: { 'mac-address': '00:11:22:33:44:55' } },
    ]) {
      expect(hasOtherConditions(parse(raw))).toBe(true)
    }
  })
})
