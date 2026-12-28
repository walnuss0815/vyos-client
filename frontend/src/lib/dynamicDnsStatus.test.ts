import { describe, expect, it } from 'vitest'
import { describeDynamicDns } from './dynamicDnsStatus'
import { BLANK_DYNAMIC_DNS, type DynamicDnsEntry } from './serviceDnsDynamicForm'
import type { DynamicDnsResult } from './vyosApi'

const entry = (hostNames: string[], ipVersion = ''): DynamicDnsEntry => ({
  ...BLANK_DYNAMIC_DNS,
  name: hostNames[0],
  hostNames,
  ipVersion,
  hasPassword: true,
  hasKey: false,
})
const result = (values: Partial<DynamicDnsResult>): DynamicDnsResult => ({
  hostname: '',
  ipv4: '',
  ipv4Status: '',
  ipv6: '',
  ipv6Status: '',
  lastUpdate: '',
  ...values,
})
const labels = (entries: DynamicDnsEntry[], ...results: DynamicDnsResult[]) =>
  describeDynamicDns(entries, results).map(({ states }) => states.map(({ family, state }) => `${family} ${state.label}`))

describe('describeDynamicDns', () => {
  it('ignores the state of an IP version that is not used', () => {
    const good = result({ hostname: 'a.example.com', ipv4: '192.0.2.1', ipv4Status: 'good', ipv6Status: 'noconnect' })
    expect(labels([entry(['a.example.com'])], good)).toEqual([['IPv4 Updated']])
    expect(labels([entry(['a.example.com'], 'both')], good)).toEqual([['IPv4 Updated', 'IPv6 No connection']])
    expect(labels([entry(['a.example.com'], 'ipv6')], { ...good, ipv4Status: 'noconnect' })).toEqual([
      ['IPv6 No connection'],
    ])
  })

  it('gives a result without a name only to a single host name', () => {
    const unnamed = result({ ipv4: '192.0.2.1', ipv4Status: 'good' })
    const names = (entries: DynamicDnsEntry[], ...results: DynamicDnsResult[]) =>
      describeDynamicDns(entries, results).map(({ hostName }) => hostName)
    expect(names([entry(['a.example.com'])], unnamed)).toEqual(['a.example.com'])
    expect(names([entry(['a.example.com', 'b.example.com'])], unnamed)).toEqual([''])
    expect(names([entry(['a.example.com'])], unnamed, unnamed)).toEqual(['', ''])
  })

  it('leaves out the results of deleted entries', () => {
    expect(labels([entry(['a.example.com'])], result({ hostname: 'old.example.com', ipv4Status: 'good' }))).toEqual([])
  })

  it('does not blame an IP version that may not be used', () => {
    const entries = [entry(['a.example.com']), entry(['b.example.com'], 'ipv6')]
    expect(labels(entries, result({ ipv4Status: 'good', ipv6Status: 'noconnect' }))).toEqual([['IPv4 Updated']])
  })

  it('names the reason of a failure, and nothing that it does not know', () => {
    const states = ['badauth', '', 'newword'].map(
      (ipv4Status) => describeDynamicDns([entry(['a.example.com'])], [result({ ipv4Status })])[0].states[0].state,
    )
    expect(states).toEqual([
      { label: 'Failed', color: 'red', details: 'login rejected' },
      { label: 'Unknown', color: 'gray', details: '' },
      { label: 'Unknown', color: 'gray', details: 'newword' },
    ])
  })

  it('shows the start of 1970 as never, in every time zone', () => {
    const lastUpdate = (time: string) =>
      describeDynamicDns([entry(['a.example.com'])], [result({ lastUpdate: time })])[0].lastUpdate
    expect(lastUpdate('1970-01-01 01:00:00')).toBe('never')
    expect(lastUpdate('1969-12-31 19:00:00')).toBe('never')
    expect(lastUpdate('2026-12-27 22:14:06')).toBe('2026-12-27 22:14:06')
    expect(lastUpdate('')).toBe('')
  })
})
