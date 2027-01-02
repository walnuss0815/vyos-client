import { expect, it } from 'vitest'
import { dhcpAccessWarning, servingSubnets } from './dhcpAccess'

it('warns if the own device can get its address from a subnet', () => {
  expect(dhcpAccessWarning('192.0.2.5', ['198.51.100.0/24', '192.0.2.0/24'])).toMatch(/may get its address from here/)
  expect(dhcpAccessWarning('2001:db8::5', ['2001:db8::/64'])).toMatch(/2001:db8::5/)
})

it('is quiet if the own device is somewhere else, or if there is no subnet', () => {
  expect(dhcpAccessWarning('203.0.113.5', ['192.0.2.0/24'])).toBeUndefined()
  expect(dhcpAccessWarning('2001:db8:1::5', ['192.0.2.0/24'])).toBeUndefined()
  expect(dhcpAccessWarning('192.0.2.5', [])).toBeUndefined()
  expect(dhcpAccessWarning('', [])).toBeUndefined()
})

it('warns in general if the address of the own device is not known', () => {
  expect(dhcpAccessWarning('', ['192.0.2.0/24'])).toMatch(/couldn't tell where your own device is/)
})

it('knows which subnets give addresses on the router now', () => {
  const networks = [
    { name: 'LAN', disabled: false, subnets: [{ name: '192.0.2.0/24' }, { name: '198.51.100.0/24', disabled: true }] },
    { name: 'OFF', disabled: true, subnets: [{ name: '203.0.113.0/24' }] },
  ]
  expect(servingSubnets({ enabled: true, disabled: false }, networks)).toEqual({ LAN: ['192.0.2.0/24'] })
  expect(servingSubnets({ enabled: true, disabled: true }, networks)).toEqual({})
  expect(servingSubnets({ enabled: false, disabled: false }, networks)).toEqual({})
})
