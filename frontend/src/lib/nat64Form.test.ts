import { describe, expect, it } from 'vitest'
import {
  blankNat64Pool,
  blankNat64Rule,
  isSamePrefix,
  nat64PrefixError,
  nat64RuleToOps,
  nat64Warnings,
  parseNat64Rules,
  poolPortError,
} from './nat64Form'

const PATH = ['nat64', 'source', 'rule', '10']
const POOL = [...PATH, 'translation', 'pool', '1']

const TREE = {
  source: {
    rule: {
      '10': {
        description: 'Phones',
        source: { prefix: '64:ff9b::/96' },
        match: { mark: '5' },
        translation: { pool: { '1': { address: '192.0.2.10', port: '61001-65535', protocol: { tcp: {}, icmp: {} } } } },
      },
    },
  },
}
const [RULE] = parseNat64Rules(TREE)

describe('the operations', () => {
  it('suggest the well-known prefix, which is all that VyOS needs', () => {
    expect(nat64RuleToOps('10', undefined, blankNat64Rule())).toEqual([
      { op: 'set', path: [...PATH, 'source', 'prefix'], value: '64:ff9b::/96' },
    ])
  })

  it('add a pool', () => {
    const pool = { ...blankNat64Pool('2'), address: '192.0.2.11', udp: true, disabled: true, description: 'Spare' }
    expect(nat64RuleToOps('10', RULE, { ...RULE, pools: [...RULE.pools, pool] })).toEqual([
      { op: 'set', path: [...PATH, 'translation', 'pool', '2', 'address'], value: '192.0.2.11' },
      { op: 'set', path: [...PATH, 'translation', 'pool', '2', 'port'], value: '61001-65535' },
      { op: 'set', path: [...PATH, 'translation', 'pool', '2', 'protocol', 'udp'] },
      { op: 'set', path: [...PATH, 'translation', 'pool', '2', 'description'], value: 'Spare' },
      { op: 'set', path: [...PATH, 'translation', 'pool', '2', 'disable'] },
    ])
  })

  it('leave nothing when the read rule is unchanged, and no empty nodes', () => {
    expect(nat64RuleToOps('10', RULE, RULE)).toEqual([])
    const pools = [{ ...RULE.pools[0], tcp: false, icmp: false }]
    expect(nat64RuleToOps('10', RULE, { ...RULE, mark: '', pools })).toEqual([
      { op: 'delete', path: [...PATH, 'match'] },
      { op: 'delete', path: [...POOL, 'protocol'] },
    ])
  })
})

it('checks the prefix like VyOS', () => {
  for (const prefix of ['64:ff9b::/96', '2001:db8:64::/96']) expect(nat64PrefixError(prefix)).toBeUndefined()
  for (const prefix of ['', '64:ff9b::', '2001:db8::/64', '64:ff9b::1/96', '192.0.2.0/24']) {
    expect(nat64PrefixError(prefix)).toMatch(/length \/96/)
  }
  expect(nat64PrefixError('2001:db8:64:0:ff00::/96')).toMatch(/have to be 0/)
})

it('checks the ports like VyOS', () => {
  for (const port of ['443', '61001-65535']) expect(poolPortError(port)).toBeUndefined()
  for (const port of ['', 'http', '0', '5-1', '1-65536', '80,443']) expect(poolPortError(port)).toBeDefined()
})

it('compares prefixes by their value', () => {
  expect(isSamePrefix('64:FF9B:0::/96', ' 64:ff9b::/96')).toBe(true)
  expect(isSamePrefix('64:ff9b::/64', '64:ff9b::/96')).toBe(false)
  expect(isSamePrefix('', '')).toBe(false)
})

describe('the warnings', () => {
  const OWN = ['192.0.2.1', '2001:db8::1']
  const warnings = (pool: object, rule: object = {}, isOld = false) =>
    nat64Warnings(
      { ...blankNat64Rule(), pools: [{ ...blankNat64Pool('1'), address: '192.0.2.1', ...pool }], ...rule },
      OWN,
      isOld,
    )

  it('say nothing about free ports or addresses', () => {
    expect(warnings({})).toEqual([])
    expect(warnings({ address: '192.0.2.2', port: '1-32767' })).toEqual([])
    expect(warnings({ port: '1-1023', icmp: true })).toEqual([])
  })

  it('say that ports of the router are taken', () => {
    const services = expect.stringMatching(/^192\.0\.2\.1 belongs to the router/)
    const connections = expect.stringMatching(/^The router uses the ports from 32768 to 60999/)
    expect(warnings({ port: '443' })).toEqual([services])
    expect(warnings({ address: '192.0.2.0/28', port: '1-65535' })).toEqual([connections, services])
    expect(warnings({ address: '192.0.2.2', port: '60999-61005' })).toEqual([connections])
    expect(warnings({ port: '1-65535', disabled: true })).toEqual([connections])
    expect(warnings({ port: '443' }, { disabled: true })).toEqual([])
    expect(warnings({ port: '40000' })[0]).toMatch(/VyOS rejects a pool with them/)
    expect(warnings({ port: '40000' }, {}, true)[0]).toMatch(/both can disturb each other/)
  })

  it('say that a mark needs a pool', () => {
    expect(warnings({}, { mark: '5' })).toEqual([])
    expect(warnings({ disabled: true }, { mark: '5' })).toEqual([expect.stringMatching(/ignores the mark/)])
  })
})
