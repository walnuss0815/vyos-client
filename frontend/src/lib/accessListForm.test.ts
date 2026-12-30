import { describe, expect, it } from 'vitest'
import {
  accessListRuleToOps,
  blankAccessListRule,
  describeEnd,
  describeLengths,
  isExtendedList,
  inverseMaskError,
  matchedLengths,
  neededNetwork,
  networkPrefix,
  parseAccessListRule,
  type AccessListEnd,
} from './accessListForm'

const RULE = { list: '10', number: '10' }
const PATH = ['policy', 'access-list', '10', 'rule', '10']
const end = (values: Partial<AccessListEnd>): AccessListEnd => ({ ...blankAccessListRule().source, ...values })
const network = (address: string, inverseMask = '') => end({ kind: 'network', network: address, inverseMask })

describe('accessListRuleToOps', () => {
  it('adds a rule, with a prefix length instead of the inverse mask', () => {
    const values = { ...blankAccessListRule(), action: 'permit', source: network('192.0.2.0/24') }
    expect(accessListRuleToOps('access-list', RULE, undefined, values)).toEqual([
      { op: 'set', path: [...PATH, 'action'], value: 'permit' },
      { op: 'set', path: [...PATH, 'source', 'network'], value: '192.0.2.0' },
      { op: 'set', path: [...PATH, 'source', 'inverse-mask'], value: '0.0.0.255' },
    ])
  })

  it.each([
    { action: 'permit', source: { any: {} } },
    { action: 'permit', source: { any: {}, host: '192.0.2.1' }, destination: { any: {} } },
    { action: 'permit', source: { network: '192.0.2.0' } },
    { action: 'deny', description: 'x', source: { network: '10.0.1.0', 'inverse-mask': '0.255.0.255' } },
    { action: 'deny', source: { host: '192.0.2.1' }, destination: { host: '255.255.255.0' } },
    { action: 'deny', source: { network: '2001:db8::/32', 'exact-match': {} } },
    { action: 'deny', source: {} },
    {},
  ])('queues nothing for %j without a change', (raw) => {
    expect(accessListRuleToOps('access-list', RULE, raw, parseAccessListRule(raw))).toEqual([])
  })

  it('removes what would win over the new choice', () => {
    const raw = { action: 'permit', source: { any: {}, host: '192.0.2.1' } }
    const values = { ...parseAccessListRule(raw), source: network('10.0.0.0', '0.255.255.255') }
    expect(accessListRuleToOps('access-list', RULE, raw, values)).toEqual([
      { op: 'delete', path: [...PATH, 'source', 'any'] },
      { op: 'delete', path: [...PATH, 'source', 'host'] },
      { op: 'set', path: [...PATH, 'source', 'network'], value: '10.0.0.0' },
      { op: 'set', path: [...PATH, 'source', 'inverse-mask'], value: '0.255.255.255' },
    ])
  })

  it('removes "exact" together with the IPv6 network, because VyOS rejects it alone', () => {
    const raw = { action: 'permit', source: { network: '2001:db8::/32', 'exact-match': {} } }
    const values = { ...parseAccessListRule(raw), source: end({ kind: 'any', network: '2001:db8::/32', exact: true }) }
    const path = ['policy', 'access-list6', '10', 'rule', '10', 'source']
    expect(accessListRuleToOps('access-list6', RULE, raw, values)).toEqual([
      { op: 'set', path: [...path, 'any'] },
      { op: 'delete', path: [...path, 'network'] },
      { op: 'delete', path: [...path, 'exact-match'] },
    ])
  })
})

it('knows which lists compare the netmask', () => {
  expect(['1', '99', '1300', '1999', '200', '2700'].filter(isExtendedList)).toEqual([])
  expect(['100', '199', '2000', '2699'].every(isExtendedList)).toBe(true)
})

describe('networks with an inverse mask', () => {
  it.each([
    ['192.0.2.0', '0.0.0.255', '192.0.2.0/24'],
    ['192.0.2.0/24', '', '192.0.2.0/24'],
    ['0.0.0.0', '255.255.255.255', '0.0.0.0/0'],
    ['192.0.2.1', '0.0.0.0', '192.0.2.1/32'],
    ['192.0.2.0', '', '192.0.2.0/32'],
    ['10.0.1.0', '0.255.0.255', undefined],
    ['192.0.2.7', '0.0.0.255', undefined],
    ['x', '0.0.0.255', undefined],
  ])('shows %s %s as %s', (address, mask, expected) => {
    expect(networkPrefix(network(address, mask))).toBe(expected)
  })

  it('notices a network that no route can match', () => {
    expect(neededNetwork(network('192.0.2.7', '0.0.0.255'))).toBe('192.0.2.0')
    expect(neededNetwork(network('192.0.2.0', '0.0.0.255'))).toBeUndefined()
    expect(neededNetwork(network('200.0.1.0', '0.255.0.255'))).toBeUndefined()
    expect(neededNetwork(network('x', '0.0.0.255'))).toBeUndefined()
  })

  it('describes them', () => {
    expect(describeEnd(network('10.0.1.0', '0.255.0.255'))).toBe('10.0.1.0 0.255.0.255')
    expect(describeEnd(network('192.0.2.0', '0.0.0.255'))).toBe('192.0.2.0/24')
    expect(describeEnd(end({ kind: 'host', host: '192.0.2.1' }))).toBe('192.0.2.1')
    expect(describeEnd(end({ kind: 'any' }))).toBe('any')
  })

  it('asks for either a length or a mask', () => {
    expect(inverseMaskError(network('192.0.2.0/24', '0.0.0.255'), false)).toMatch(/leave this empty/i)
    expect(inverseMaskError(network('192.0.2.0', '255'), false)).toMatch(/0\.0\.0\.255/)
    expect(inverseMaskError(network('192.0.2.0'), false)).toBeUndefined()
  })

  it('needs one of them in an extended list', () => {
    expect(inverseMaskError(network('192.0.2.0'), true)).toMatch(/^Enter an inverse mask/)
    expect(inverseMaskError(network('192.0.2.0', '0.0.0.0'), true)).toBeUndefined()
    expect(inverseMaskError(network('192.0.2.0/24'), true)).toBeUndefined()
  })
})

describe('matchedLengths', () => {
  const describeAll = (values: AccessListEnd) => describeLengths(matchedLengths(values))
  it.each([
    [end({ kind: 'any' }), '/0 to /32'],
    [end({ kind: 'host', host: '255.255.255.0' }), '/24'],
    [end({ kind: 'host', host: '0.0.0.0' }), '/0'],
    [network('255.255.0.0', '0.0.255.255'), '/16 to /32'],
    [network('255.255.0.0', '0.0.255.0'), '/16 to /24'],
    // An address instead of a netmask never matches.
    [end({ kind: 'host', host: '192.0.2.1' }), undefined],
    [network('10.0.0.0', '0.255.255.255'), undefined],
    [end({}), undefined],
  ])('reads %j as %s', (values, expected) => {
    expect(describeAll(values)).toBe(expected)
  })
})
