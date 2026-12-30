import { describe, expect, it } from 'vitest'
import {
  base64Error,
  BLANK_DNS_KEY,
  BLANK_DNS_ZONE,
  blankDnsZoneServer,
  dnsKeyToOps,
  dnsZoneToOps,
  parseDnsKeys,
  parseDnsUpdates,
  parseDnsUpdateSettings,
  parseDnsZones,
  type DnsZone,
} from './dhcpDnsUpdateForm'

const SERVICE = {
  'dhcp-server': {
    'dynamic-dns-update': {
      'qualifying-suffix': 'lan.example.com',
      'tsig-key': { updates: { algorithm: 'sha512', secret: '••••••••' } },
      'forward-domain': {
        'lan.example.com.': { 'key-name': 'updates', 'dns-server': { 1: { address: '192.0.2.53', port: '5353' } } },
      },
    },
  },
}

it('reads the settings, zones and keys, but no secret', () => {
  expect(parseDnsUpdates({ 'dhcp-server': {} })).toEqual({ enabled: false })
  expect(parseDnsUpdates({ 'dhcp-server': { 'dynamic-dns-update': {} } })).toEqual({ enabled: true })
  expect(parseDnsUpdateSettings(SERVICE)).toMatchObject({ dnsSuffix: 'lan.example.com', dnsSend: '' })
  expect(parseDnsZones(SERVICE, 'reverse-domain')).toEqual([])
  expect(parseDnsZones(SERVICE, 'forward-domain')).toEqual([
    { name: 'lan.example.com.', keyName: 'updates', servers: [{ number: '1', address: '192.0.2.53', port: '5353' }] },
  ])
  expect(parseDnsKeys(SERVICE)).toEqual([
    { name: 'updates', algorithm: 'sha512', secret: undefined, hasSecret: true },
  ])
})

describe.each([[['service']], [['vrf', 'name', 'red', 'service']]])('at %j', (base) => {
  const PATH = [...base, 'dhcp-server', 'dynamic-dns-update']

  // Without the dot, the server finds no zone for any name.
  it.each(['lan.example.com', 'lan.example.com.'])('ends the name of the new zone %s with a dot', (name) => {
    const path = [...PATH, 'forward-domain', 'lan.example.com.']
    const zone: DnsZone = { name, keyName: '', servers: [{ number: '1', address: '192.0.2.53', port: '' }] }
    expect(dnsZoneToOps(base, 'forward-domain', undefined, zone)).toEqual([
      { op: 'set', path: [...path, 'dns-server', '1', 'address'], value: '192.0.2.53' },
    ])
    expect(dnsZoneToOps(base, 'forward-domain', undefined, { ...zone, servers: [] })).toEqual([{ op: 'set', path }])
  })

  it('changes an existing zone under its own name', () => {
    const zone: DnsZone = { ...BLANK_DNS_ZONE, name: 'no.dot', keyName: 'updates' }
    expect(dnsZoneToOps(base, 'reverse-domain', zone, { ...zone, keyName: '' })).toEqual([
      { op: 'delete', path: [...PATH, 'reverse-domain', 'no.dot', 'key-name'] },
    ])
    expect(blankDnsZoneServer([{ number: '4', address: '', port: '' }]).number).toBe('5')
  })

  it('replaces a secret only if a new one is entered', () => {
    const [key] = parseDnsKeys(SERVICE)
    expect(dnsKeyToOps(base, key, key)).toEqual([])
    expect(dnsKeyToOps(base, key, { ...key, algorithm: 'sha256' })).toEqual([
      { op: 'set', path: [...PATH, 'tsig-key', 'updates', 'algorithm'], value: 'sha256' },
    ])
    expect(dnsKeyToOps(base, undefined, { ...BLANK_DNS_KEY, name: 'k', secret: 'YWJj' })).toEqual([
      { op: 'set', path: [...PATH, 'tsig-key', 'k', 'algorithm'], value: 'sha256' },
      { op: 'set', path: [...PATH, 'tsig-key', 'k', 'secret'], value: 'YWJj' },
    ])
    expect(['', 'YWJj', 'YWJjZA=='].map(base64Error)).toEqual([undefined, undefined, undefined])
    expect(['abc', 'my key!', 'YWJjZA='].every(base64Error)).toBe(true)
  })
})
