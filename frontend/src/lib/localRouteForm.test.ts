import { describe, expect, it } from 'vitest'
import { blankLocalRouteFormValues, localRouteFormToOps, localRouteToFormValues } from './localRouteForm'
import type { LocalRouteRule } from './policyTypes'

const RULE: LocalRouteRule = {
  family: 'ipv4',
  number: '100',
  sourceAddresses: ['192.0.2.0/24'],
  sourcePort: '80',
  destinationAddresses: [],
  table: '100',
}
const path = (...rest: string[]) => ['policy', 'local-route', 'rule', '100', ...rest]

describe('localRouteFormToOps', () => {
  it('sets everything for a new rule', () => {
    const values = {
      sourceAddresses: ['192.0.2.0/24', '198.51.100.1'],
      sourcePort: '80',
      destinationAddresses: ['203.0.113.1'],
      destinationPort: '443',
      protocol: 'tcp',
      fwmark: '1',
      inboundInterface: 'eth0',
      table: '',
      vrf: 'BLUE',
    }
    expect(localRouteFormToOps('ipv4', '100', undefined, values)).toEqual([
      { op: 'set', path: path('source', 'address'), value: '192.0.2.0/24', additive: true },
      { op: 'set', path: path('source', 'address'), value: '198.51.100.1', additive: true },
      { op: 'set', path: path('source', 'port'), value: '80' },
      { op: 'set', path: path('destination', 'address'), value: '203.0.113.1', additive: true },
      { op: 'set', path: path('destination', 'port'), value: '443' },
      { op: 'set', path: path('protocol'), value: 'tcp' },
      { op: 'set', path: path('fwmark'), value: '1' },
      { op: 'set', path: path('inbound-interface'), value: 'eth0' },
      { op: 'set', path: path('set', 'vrf'), value: 'BLUE' },
    ])
  })

  it('uses a tree of its own for IPv6', () => {
    const values = { ...blankLocalRouteFormValues(), table: '100' }
    expect(localRouteFormToOps('ipv6', '100', undefined, values)).toEqual([
      { op: 'set', path: ['policy', 'local-route6', 'rule', '100', 'set', 'table'], value: '100' },
    ])
  })

  it('queues only what differs', () => {
    const values = localRouteToFormValues(RULE)
    expect(localRouteFormToOps('ipv4', '100', RULE, values)).toEqual([])
    expect(localRouteFormToOps('ipv4', '100', RULE, { ...values, sourceAddresses: [], vrf: 'BLUE', table: '' })).toEqual([
      { op: 'delete', path: path('source', 'address'), value: '192.0.2.0/24' },
      { op: 'delete', path: path('set', 'table') },
      { op: 'set', path: path('set', 'vrf'), value: 'BLUE' },
    ])
  })

  it('deletes the source with its last field', () => {
    const values = { ...localRouteToFormValues(RULE), sourceAddresses: [], sourcePort: '', protocol: 'tcp' }
    expect(localRouteFormToOps('ipv4', '100', RULE, values)).toEqual([
      { op: 'set', path: path('protocol'), value: 'tcp' },
      { op: 'delete', path: path('source') },
    ])
  })
})
