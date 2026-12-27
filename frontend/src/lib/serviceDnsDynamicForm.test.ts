import { describe, expect, it } from 'vitest'
import {
  BLANK_DYNAMIC_DNS,
  dynamicDnsEntryToOps,
  dynamicDnsSettingsToOps,
  parseDynamicDns,
  parseDynamicDnsEntries,
} from './serviceDnsDynamicForm'

const PATH = ['service', 'dns', 'dynamic']
const HOME = [...PATH, 'name', 'home']
const NODE = {
  interval: '600',
  name: {
    home: {
      protocol: 'cloudflare',
      address: { interface: 'pppoe0' },
      'host-name': 'home.example.com',
      zone: 'example.com',
      password: '••••••••',
    },
  },
}

it('reads the settings and entries, and is on while there is an entry', () => {
  expect(parseDynamicDns(undefined)).toEqual({ enabled: false, interval: '', vrf: '' })
  expect(parseDynamicDns({ interval: '600' }).enabled).toBe(false)
  expect(parseDynamicDns(NODE)).toEqual({ enabled: true, interval: '600', vrf: '' })
  expect(parseDynamicDnsEntries(NODE)).toEqual([
    {
      ...BLANK_DYNAMIC_DNS,
      name: 'home',
      protocol: 'cloudflare',
      interface: 'pppoe0',
      hostNames: ['home.example.com'],
      zone: 'example.com',
      hasPassword: true,
      hasKey: false,
    },
  ])
})

it('queues changed settings', () => {
  expect(dynamicDnsSettingsToOps({ interval: '600', vrf: '' }, { interval: '', vrf: 'red' })).toEqual([
    { op: 'delete', path: [...PATH, 'interval'] },
    { op: 'set', path: [...PATH, 'vrf'], value: 'red' },
  ])
})

describe('dynamicDnsEntryToOps', () => {
  const [before] = parseDynamicDnsEntries(NODE)

  it('queues nothing without a change', () => {
    expect(dynamicDnsEntryToOps('home', before, before)).toEqual([])
  })

  it('replaces the interface with a website, and back', () => {
    const web = { ...before, web: true, webUrl: 'https://ip.example.com' }
    expect(dynamicDnsEntryToOps('home', before, web)).toEqual([
      { op: 'set', path: [...HOME, 'address', 'web'] },
      { op: 'delete', path: [...HOME, 'address', 'interface'] },
      { op: 'set', path: [...HOME, 'address', 'web', 'url'], value: 'https://ip.example.com' },
    ])
    const back = { ...web, web: false, interface: 'eth0', webUrl: 'https://edited.example.com' }
    expect(dynamicDnsEntryToOps('home', { ...web, interface: '' }, back)).toEqual([
      { op: 'delete', path: [...HOME, 'address', 'web'] },
      { op: 'set', path: [...HOME, 'address', 'interface'], value: 'eth0' },
    ])
  })

  it('removes the password for nsupdate, which uses a key file', () => {
    const after = { ...before, protocol: 'nsupdate', key: '/config/auth/dns.key' }
    expect(dynamicDnsEntryToOps('home', before, after)).toEqual([
      { op: 'set', path: [...HOME, 'protocol'], value: 'nsupdate' },
      { op: 'delete', path: [...HOME, 'password'] },
      { op: 'set', path: [...HOME, 'key'], value: '/config/auth/dns.key' },
    ])
  })
})
