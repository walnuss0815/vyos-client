import { expect, it } from 'vitest'
import { mdnsConfigToFormValues, mdnsRepeaterFormToOps } from './serviceMdnsForm'
import { blankMdnsRepeaterConfig } from './serviceMdnsTypes'

it('queues the differences of all fields', () => {
  const before = mdnsConfigToFormValues({ ...blankMdnsRepeaterConfig(), interfaces: ['eth0'], ipVersion: 'ipv4' })
  const after = {
    interfaces: ['eth0', 'eth1'],
    ipVersion: '',
    cacheEntries: '100',
    vrrpDisable: true,
    browseDomains: ['example.com'],
    allowServices: ['_ipp._tcp'],
  }
  const path = (leaf: string) => ['service', 'mdns', 'repeater', leaf]

  expect(mdnsRepeaterFormToOps(before, before)).toEqual([])
  expect(mdnsRepeaterFormToOps(before, after)).toEqual([
    { op: 'set', path: path('interface'), value: 'eth1', additive: true },
    { op: 'delete', path: path('ip-version') },
    { op: 'set', path: path('cache-entries'), value: '100' },
    { op: 'set', path: path('vrrp-disable') },
    { op: 'set', path: path('browse-domain'), value: 'example.com', additive: true },
    { op: 'set', path: path('allow-service'), value: '_ipp._tcp', additive: true },
  ])
})
