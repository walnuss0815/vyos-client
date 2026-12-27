import { expect, it } from 'vitest'
import { dnsDomainToOps, dnsForwardingToOps, parseDnsDomains, parseDnsForwarding } from './serviceDnsForwardingForm'

const PATH = ['service', 'dns', 'forwarding']
const NODE = {
  'listen-address': '192.0.2.1',
  'allow-from': ['192.0.2.0/24'],
  'name-server': { '198.51.100.1': { port: '5353' }, '198.51.100.2': {} },
  system: {},
  'zone-cache': { 'example.net': {} },
  domain: { 'corp.example.com': { 'name-server': { '192.0.2.53': {} }, addnta: {} } },
}

it('reads the settings and domains', () => {
  expect(parseDnsForwarding(undefined).enabled).toBe(false)
  expect(parseDnsForwarding(NODE)).toMatchObject({
    enabled: true,
    listenAddresses: ['192.0.2.1'],
    allowFrom: ['192.0.2.0/24'],
    nameServers: [
      { address: '198.51.100.1', port: '5353' },
      { address: '198.51.100.2', port: '' },
    ],
    useSystem: true,
    noServeRfc1918: false,
  })
  expect(parseDnsDomains(NODE)).toEqual([
    {
      name: 'corp.example.com',
      nameServers: [{ address: '192.0.2.53', port: '' }],
      noDnssec: true,
      recursionDesired: false,
    },
  ])
})

it('queues the differences', () => {
  const before = parseDnsForwarding(NODE)
  expect(dnsForwardingToOps(before, before)).toEqual([])
  const after = { ...before, useSystem: false, cacheSize: '0', nameServers: [{ address: '198.51.100.2', port: '54' }] }
  expect(dnsForwardingToOps(before, after)).toEqual([
    { op: 'delete', path: [...PATH, 'system'] },
    { op: 'set', path: [...PATH, 'cache-size'], value: '0' },
    { op: 'delete', path: [...PATH, 'name-server', '198.51.100.1'] },
    { op: 'set', path: [...PATH, 'name-server', '198.51.100.2', 'port'], value: '54' },
  ])
})

it('adds a domain with its name servers in one go', () => {
  const after = { nameServers: [{ address: '192.0.2.53', port: '' }], noDnssec: false, recursionDesired: true }
  expect(dnsDomainToOps('example.org', undefined, after)).toEqual([
    { op: 'set', path: [...PATH, 'domain', 'example.org', 'recursion-desired'] },
    { op: 'set', path: [...PATH, 'domain', 'example.org', 'name-server', '192.0.2.53'] },
  ])
})
