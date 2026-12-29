import { describe, expect, it } from 'vitest'
import {
  blankPublicPool,
  capacityError,
  capacityOf,
  cgnatProblems,
  cgnatRangeError,
  cgnatStartToOps,
  addressCount,
  competingSourceRules,
  customerPoolToOps,
  customersPerAddress,
  parseCgnat,
  parseCgnatRules,
  parseCustomerPools,
  parsePublicPools,
  portRangeError,
  publicPoolToOps,
} from './natCgnatForm'
import { parseNATRules } from './natParse'

const CGNAT = ['nat', 'cgnat']
const NAT = {
  cgnat: {
    'log-allocation': {},
    pool: {
      external: { ext: { range: { '192.0.2.0/30': { seq: '5' }, '192.0.2.8-192.0.2.9': {} }, 'per-user-limit': { port: '1000' } } },
      internal: { home: { range: '100.64.0.0/24' } },
    },
    rule: { 10: { source: { pool: 'home' }, translation: { pool: 'ext' } } },
  },
}
const [ext] = parsePublicPools(NAT)
const [home] = parseCustomerPools(NAT)
const rules = parseCgnatRules(NAT)

it('reads everything', () => {
  expect(parseCgnat(NAT)).toEqual({ enabled: true, log: true })
  expect(ext).toEqual({
    name: 'ext',
    ports: '',
    portsPerCustomer: '1000',
    ranges: [
      { range: '192.0.2.0/30', order: '5' },
      { range: '192.0.2.8-192.0.2.9', order: '' },
    ],
  })
  expect(home).toEqual({ name: 'home', ranges: ['100.64.0.0/24'] })
  expect(rules).toEqual([{ name: '10', customers: 'home', publicPool: 'ext' }])
})

it('changes pools', () => {
  const pool = [...CGNAT, 'pool', 'external', 'ext']
  const after = { ...ext, ranges: [{ range: '192.0.2.0/30', order: '' }], portsPerCustomer: '', ports: '2000-3000' }
  expect(publicPoolToOps(ext, after)).toEqual([
    { op: 'delete', path: [...pool, 'range', '192.0.2.8-192.0.2.9'] },
    { op: 'delete', path: [...pool, 'range', '192.0.2.0/30', 'seq'] },
    { op: 'set', path: [...pool, 'external-port-range'], value: '2000-3000' },
    { op: 'delete', path: [...pool, 'per-user-limit'] },
  ])
  expect(customerPoolToOps(home, { ...home, ranges: ['100.64.1.0/24'] })).toEqual([
    { op: 'set', path: [...CGNAT, 'pool', 'internal', 'home', 'range'], value: '100.64.1.0/24', additive: true },
    { op: 'delete', path: [...CGNAT, 'pool', 'internal', 'home', 'range'], value: '100.64.0.0/24' },
  ])
})

it('starts with a rule and both pools', () => {
  expect(
    cgnatStartToOps({ customers: ['100.64.0.0/28'], publicRanges: ['192.0.2.1/32'], portsPerCustomer: '' }),
  ).toEqual([
    { op: 'set', path: [...CGNAT, 'pool', 'internal', 'customers', 'range'], value: '100.64.0.0/28', additive: true },
    { op: 'set', path: [...CGNAT, 'pool', 'external', 'public', 'range', '192.0.2.1/32'] },
    { op: 'set', path: [...CGNAT, 'rule', '10', 'source', 'pool'], value: 'customers' },
    { op: 'set', path: [...CGNAT, 'rule', '10', 'translation', 'pool'], value: 'public' },
  ])
})

describe('what follows from the numbers', () => {
  it('counts addresses like VyOS, with the first and last of a network', () => {
    expect(addressCount(['100.64.0.0/24', '100.64.1.1/32', '100.64.2.0/31', '100.64.3.1-100.64.3.5'])).toBe(264)
    expect(addressCount(['nonsense', '100.64.0.1/24'])).toBe(0)
  })

  it('counts the customers that fit', () => {
    expect(customersPerAddress(blankPublicPool())).toBe(32)
    expect(customersPerAddress(ext)).toBe(64)
    expect(capacityOf(ext)).toBe(384)
    expect(customersPerAddress({ ports: '1000-1099', portsPerCustomer: '101' })).toBe(0)
    expect(customersPerAddress({ ports: 'x', portsPerCustomer: '0' })).toBe(0)
  })

  it('says how many addresses are missing', () => {
    expect(capacityError(home.ranges, ext)).toBeUndefined()
    const small = { ...blankPublicPool(), ranges: [{ range: '192.0.2.1/32', order: '' }] }
    expect(capacityError(home.ranges, small)).toBe(
      'Too many customers: 256 need 8 public addresses, and there is 1.',
    )
    // The same limits as in VyOS: 32 fit, 33 don't.
    expect(capacityError(['100.64.0.0/27'], small)).toBeUndefined()
    expect(capacityError(['100.64.0.0/27', '100.64.1.1/32'], small)).toBeDefined()
    expect(capacityError(home.ranges, { ...small, ports: '5-9' })).toMatch(/not even one/i)
  })
})

it('checks ranges', () => {
  for (const valid of ['192.0.2.0/24', '192.0.2.1/32', '192.0.2.1-192.0.2.9']) expect(cgnatRangeError(valid)).toBeUndefined()
  expect(cgnatRangeError('192.0.2.1')).toBe('Use 192.0.2.1/32 for a single address.')
  expect(cgnatRangeError('192.0.2.1/24')).toBeDefined()
  for (const valid of ['', '1-65535', '5-5']) expect(portRangeError(valid)).toBeUndefined()
  for (const invalid of ['80', '0-5', '9-5', '1-65536']) expect(portRangeError(invalid)).toBeDefined()
})

describe('cgnatProblems', () => {
  const parts = { rules, publicPools: [ext], customerPools: [home] }
  const guests = { name: 'guests', ranges: ['100.65.0.0/28'] }
  const second = { name: '20', customers: 'guests', publicPool: 'ext2' }
  const ext2 = { ...ext, name: 'ext2' }

  it('accepts what VyOS accepts', () => {
    expect(cgnatProblems(parts)).toEqual([])
    // An unused pool may overlap, and two pools may share an address with other ports.
    expect(cgnatProblems({ ...parts, customerPools: [home, { ...home, name: 'copy' }] })).toEqual([])
    const publicPools = [
      { ...ext, ports: '1024-30000' },
      { ...ext2, ports: '30001-60000' },
    ]
    expect(cgnatProblems({ rules: [{ ...rules[0] }, second], customerPools: [{ ...home, ranges: ['100.64.0.0/28'] }, guests], publicPools })).toEqual([])
  })

  it('names what is missing', () => {
    expect(cgnatProblems({ ...parts, rules: [] })).toEqual(['Add a rule, or remove CGNAT.'])
    expect(cgnatProblems({ ...parts, customerPools: [] })).toEqual(['Rule 10: There is no customer pool home.'])
    expect(cgnatProblems({ ...parts, publicPools: [ext, blankPublicPool()] })).toHaveLength(1)
    expect(cgnatProblems({ ...parts, rules: [{ ...rules[0], publicPool: '' }] })).toEqual([
      'Rule 10: It has no public pool.',
    ])
  })

  it('finds pools that are used twice', () => {
    expect(cgnatProblems({ ...parts, customerPools: [home, guests], rules: [...rules, { ...second, publicPool: 'ext' }] })).toEqual([
      'Rules 10 and 20 both use pool ext. Each needs its own.',
    ])
  })

  it('finds ranges that overlap', () => {
    expect(cgnatProblems({ rules: [...rules, second], customerPools: [home, guests], publicPools: [ext, ext2] })).toContain(
      '192.0.2.0/30 of pool ext and 192.0.2.0/30 of pool ext2 overlap.',
    )
    expect(cgnatProblems({ ...parts, customerPools: [{ ...home, ranges: ['100.64.0.0/28', '100.64.0.8/29'] }] })).toEqual([
      '100.64.0.0/28 of pool home and 100.64.0.8/29 of pool home overlap.',
    ])
    expect(cgnatProblems({ ...parts, customerPools: [{ ...home, ranges: ['192.0.2.8/31'] }] })).toEqual([
      '192.0.2.8-192.0.2.9 of pool ext and 192.0.2.8/31 of pool home overlap.',
    ])
  })
})

describe('competingSourceRules', () => {
  const numbersOf = (rule: unknown) =>
    competingSourceRules(home.ranges, parseNATRules('source', { source: { rule } })).map(({ number }) => number)
  const masquerade = { 'outbound-interface': { name: 'eth0' }, translation: { address: 'masquerade' } }

  it('finds rules that can match a customer', () => {
    expect(numbersOf({ 100: masquerade })).toEqual(['100'])
    expect(numbersOf({ 100: { ...masquerade, source: { address: '100.64.0.0/10' } } })).toEqual(['100'])
    expect(numbersOf({ 100: { ...masquerade, source: { address: '!192.168.1.0/24' } } })).toEqual(['100'])
    expect(numbersOf({ 100: { ...masquerade, source: { address: '192.168.1.0/24' } } })).toEqual([])
    expect(numbersOf({ 100: { ...masquerade, disable: {} } })).toEqual([])
  })

  it('accepts a rule before them that excludes the customers', () => {
    const exclude = { exclude: {}, source: { address: '100.64.0.0/16' } }
    expect(numbersOf({ 50: exclude, 100: masquerade })).toEqual([])
    expect(numbersOf({ 50: { ...exclude, 'outbound-interface': { name: 'eth0' } }, 100: masquerade })).toEqual([])
    expect(numbersOf({ 50: { ...exclude, 'outbound-interface': { name: 'eth1' } }, 100: masquerade })).toEqual(['100'])
    expect(numbersOf({ 50: { ...exclude, protocol: 'tcp' }, 100: masquerade })).toEqual(['100'])
    expect(numbersOf({ 50: { ...exclude, source: { address: '100.64.0.0/25' } }, 100: masquerade })).toEqual(['100'])
    expect(numbersOf({ 50: { ...exclude, disable: {} }, 100: masquerade })).toEqual(['100'])
    expect(numbersOf({ 100: masquerade, 200: exclude })).toEqual(['100'])
  })
})
