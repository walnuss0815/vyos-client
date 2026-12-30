import { describe, expect, it } from 'vitest'
import {
  BLANK_DHCP_CLASS,
  classExactError,
  classPartError,
  describeDhcpClass,
  dhcpClassToOps,
  parseDhcpClasses,
} from './dhcpClassForm'

const [UEFI] = parseDhcpClasses({
  'dhcp-server': {
    'client-class': {
      UEFI: {
        'vendor-class-id': { substring: { value: 'PXEClient:Arch:00007' } },
        option: { 'bootfile-name': 'ipxe.efi', 'static-route': { '10.0.0.0/8': { 'next-hop': '192.0.2.2' } } },
      },
    },
  },
})

it('reads and describes a class', () => {
  expect(UEFI).toEqual({
    ...BLANK_DHCP_CLASS,
    name: 'UEFI',
    vendorPart: 'PXEClient:Arch:00007',
    bootFile: 'ipxe.efi',
    routes: [{ network: '10.0.0.0/8', router: '192.0.2.2' }],
  })
  expect(describeDhcpClass({ ...UEFI, hostNameExact: 'pc' })).toEqual([
    'vendor class contains PXEClient:Arch:00007',
    'host name is pc',
  ])
  expect(parseDhcpClasses(undefined)).toEqual([])
})

describe.each([[['service']], [['vrf', 'name', 'red', 'service']]])('at %j', (base) => {
  const PATH = [...base, 'dhcp-server', 'client-class', 'UEFI']

  it('adds a class', () => {
    expect(dhcpClassToOps(base, undefined, { ...BLANK_DHCP_CLASS, name: ' UEFI ', hostNamePart: 'pc', bootFile: 'a.efi' })).toEqual([
      { op: 'set', path: [...PATH, 'option', 'bootfile-name'], value: 'a.efi' },
      { op: 'set', path: [...PATH, 'hostname', 'substring', 'value'], value: 'pc' },
    ])
  })

  // VyOS rejects a class with an empty condition, or with both kinds of one.
  it('leaves no empty conditions', () => {
    expect(dhcpClassToOps(base, UEFI, { ...UEFI, vendorPart: '', vendorExact: 'PXEClient' })).toEqual([
      { op: 'set', path: [...PATH, 'vendor-class-id', 'value'], value: 'PXEClient' },
      { op: 'delete', path: [...PATH, 'vendor-class-id', 'substring'] },
    ])
    expect(dhcpClassToOps(base, UEFI, { ...UEFI, vendorPart: '', circuitId: 'port1' }).at(-1)).toEqual({
      op: 'delete',
      path: [...PATH, 'vendor-class-id'],
    })
  })

  it('checks the texts like VyOS', () => {
    expect(['', 'PXE', '0x1a2B'].map(classExactError)).toEqual([undefined, undefined, undefined])
    expect(['0x', '0xzz', "it's"].every(classExactError)).toBe(true)
    expect(['', 'PXE'].map(classPartError)).toEqual([undefined, undefined])
    expect(['0x1a', "it's"].every(classPartError)).toBe(true)
  })
})
