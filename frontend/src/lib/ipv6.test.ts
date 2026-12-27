import { expect, it } from 'vitest'
import { ipv6ToInt, isInIpv6Network } from './ipv6'

it('converts addresses to numbers', () => {
  expect(ipv6ToInt('::1')).toBe(1n)
  expect(ipv6ToInt('2001:db8::')).toBe(0x20010db8n << 96n)
  expect(ipv6ToInt('192.0.2.1')).toBeUndefined()
})

it.each([
  ['2001:db8::100', '2001:db8::/64', true],
  ['2001:db8:0:1::', '2001:db8::/64', false],
  ['2001:db8::7f', '2001:db8::/121', true],
  ['2001:db8::80', '2001:db8::/121', false],
  ['2001:db8::1', '2001:db8::1/128', true],
  ['fe80::1', '::/0', true],
  ['2001:db8::1', '2001:db8::', false],
  ['x', '2001:db8::/64', false],
])('checks whether %s is in %s', (address, network, isIn) => {
  expect(isInIpv6Network(address, network)).toBe(isIn)
})
