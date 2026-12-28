import { expect, it } from 'vitest'
import { isPublicAddress, isSameNetwork, networkOfAddress, nextFreeAddress } from './tunnelAddresses'

it.each([
  ['10.10.0.1/24', [], '10.10.0.2/32'],
  ['10.10.0.1/24', ['10.10.0.2/32', '10.10.0.4/32', 'fd00::1/128'], '10.10.0.3/32'],
  ['10.10.0.2/24', ['10.10.0.4/30', '10.10.0.3/32'], '10.10.0.1/32'],
  ['10.10.0.1/24', ['10.10.0.0/25'], '10.10.0.128/32'],
  ['10.10.0.1/24', ['0.0.0.0/0', '10.0.0.0/8'], '10.10.0.2/32'],
  ['10.10.0.1/30', ['10.10.0.2/32'], undefined],
  ['10.10.0.0/31', [], '10.10.0.1/32'],
  ['10.10.0.1/32', [], undefined],
  ['10.10.255.1/16', ['10.10.0.0/17', '10.10.128.0/17'], undefined],
  ['fd00::1/64', ['fd00:0::2/128', '10.10.0.2/32'], 'fd00::3/128'],
  ['x', [], undefined],
])('suggests a free address next to %s with %s', (own, used, free) => {
  expect(nextFreeAddress(own, used)).toBe(free)
})

it('finds the network of an address', () => {
  expect(networkOfAddress('10.10.0.1/24')).toBe('10.10.0.0/24')
  expect(networkOfAddress('fd00:1::5/64')).toBe('fd00:1::/64')
})

it('compares networks', () => {
  expect(isSameNetwork('fd00:0::1/128', 'fd00::1/128')).toBe(true)
  expect(isSameNetwork('10.0.0.0/8', '10.0.0.0/16')).toBe(false)
  expect(isSameNetwork('0.0.0.0/0', '::/0')).toBe(false)
  expect(isSameNetwork('', '')).toBe(false)
})

it('knows public addresses', () => {
  const all = ['192.0.2.1', '192.168.1.1', '172.31.0.1', '172.32.0.1', '100.64.0.1', '169.254.1.1', '2001:db8::1', 'fd00::1', 'fe80::1', 'x']
  expect(all.filter(isPublicAddress)).toEqual(['192.0.2.1', '172.32.0.1', '2001:db8::1'])
})
