import { describe, expect, it } from 'vitest'
import {
  localRouteRulePath,
  parseLocalRoutes,
  parsePolicyEntries,
  parsePolicyRules,
  policyPath,
  policyRulePath,
} from './policyParse'

const POLICY = {
  'prefix-list': {
    ZETA: { rule: { '20': { action: 'deny' }, '9': { action: 'permit' } } },
    ALPHA: { description: 'first', rule: { '10': { action: 'permit' } } },
  },
}

describe('lists with rules', () => {
  it('reads the lists by name', () => {
    expect(parsePolicyEntries(POLICY, 'prefix-list')).toEqual([
      { name: 'ALPHA', description: 'first' },
      { name: 'ZETA', description: '' },
    ])
    expect(parsePolicyEntries(undefined, 'prefix-list')).toEqual([])
  })

  it('reads the rules of all lists by number', () => {
    expect(parsePolicyRules(POLICY, 'prefix-list', (rule) => ({ rule }))).toEqual([
      { list: 'ZETA', number: '9', rule: { action: 'permit' } },
      { list: 'ALPHA', number: '10', rule: { action: 'permit' } },
      { list: 'ZETA', number: '20', rule: { action: 'deny' } },
    ])
    expect(parsePolicyRules(POLICY, 'route-map', (rule) => ({ rule }))).toEqual([])
  })

  it('builds their paths', () => {
    expect(policyPath('route-map', 'M')).toEqual(['policy', 'route-map', 'M'])
    expect(policyRulePath('prefix-list6', { list: 'P', number: '10' })).toEqual([
      'policy',
      'prefix-list6',
      'P',
      'rule',
      '10',
    ])
  })
})

describe('parseLocalRoutes', () => {
  const policy = {
    'local-route': {
      rule: {
        '100': {
          protocol: 'tcp',
          fwmark: '1',
          source: { address: ['192.0.2.0/24', '198.51.100.0/24'], port: '80' },
          destination: { address: '203.0.113.5' },
          'inbound-interface': 'eth0',
          set: { table: '100', vrf: 'BLUE' },
        },
      },
    },
    'local-route6': { rule: { '50': {} } },
  }

  it('reads the rules of a family', () => {
    expect(parseLocalRoutes(policy, 'ipv4')).toEqual([
      {
        family: 'ipv4',
        number: '100',
        protocol: 'tcp',
        fwmark: '1',
        sourceAddresses: ['192.0.2.0/24', '198.51.100.0/24'],
        sourcePort: '80',
        destinationAddresses: ['203.0.113.5'],
        destinationPort: undefined,
        inboundInterface: 'eth0',
        table: '100',
        vrf: 'BLUE',
      },
    ])
    expect(parseLocalRoutes(policy, 'ipv6').map(({ family, number }) => [family, number])).toEqual([['ipv6', '50']])
  })

  it('builds their paths', () => {
    expect(localRouteRulePath('ipv6', '100')).toEqual(['policy', 'local-route6', 'rule', '100'])
  })
})
