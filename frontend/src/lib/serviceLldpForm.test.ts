import { expect, it } from 'vitest'
import { BLANK_LLDP_INTERFACE, lldpInterfaceToOps, lldpToOps, parseLldp, parseLldpInterfaces } from './serviceLldpForm'

const PATH = ['service', 'lldp']
const NODE = {
  interface: {
    all: { mode: 'rx' },
    eth0: { location: { 'coordinate-based': { latitude: '52.5N', longitude: '13.4E' }, elin: '0123456789' } },
  },
  'legacy-protocols': { cdp: {} },
  'management-address': '192.0.2.1',
}

it('reads the settings and interfaces', () => {
  expect(parseLldp(undefined).enabled).toBe(false)
  expect(parseLldp(NODE)).toEqual({
    enabled: true,
    managementAddresses: ['192.0.2.1'],
    snmp: false,
    legacyCdp: true,
    legacyEdp: false,
    legacyFdp: false,
    legacySonmp: false,
  })
  expect(parseLldpInterfaces(NODE)).toEqual([
    { ...BLANK_LLDP_INTERFACE, name: 'all', mode: 'rx' },
    { ...BLANK_LLDP_INTERFACE, name: 'eth0', latitude: '52.5N', longitude: '13.4E', elin: '0123456789' },
  ])
})

it('queues only what changed', () => {
  const before = parseLldp(NODE)
  expect(lldpToOps(before, before)).toEqual([])
  expect(lldpToOps(before, { ...before, legacyCdp: false, snmp: true })).toEqual([
    { op: 'set', path: [...PATH, 'snmp'] },
    { op: 'delete', path: [...PATH, 'legacy-protocols', 'cdp'] },
  ])
})

it('adds an interface, and removes its position as a whole', () => {
  expect(lldpInterfaceToOps('eth1', undefined, BLANK_LLDP_INTERFACE)).toEqual([
    { op: 'set', path: [...PATH, 'interface', 'eth1'] },
  ])
  const [, eth0] = parseLldpInterfaces(NODE)
  expect(lldpInterfaceToOps('eth0', eth0, { ...eth0, latitude: '', longitude: '' })).toEqual([
    { op: 'delete', path: [...PATH, 'interface', 'eth0', 'location', 'coordinate-based'] },
  ])
})
