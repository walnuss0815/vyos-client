import { expect, it } from 'vitest'
import { clientRangeError, localAddressError, otpKeyError, peerAddressError } from './vpnFields'

it('checks the addresses of peers', () => {
  for (const address of ['', 'any', '192.0.2.1', '2001:db8::1']) expect(localAddressError(address)).toBeUndefined()
  expect(localAddressError('192.0.2.0/24')).toBeDefined()
  for (const address of ['any', '192.0.2.1', 'vpn.example.com']) expect(peerAddressError(address)).toBeUndefined()
  expect(peerAddressError('192.0.2.1/24')).toBeDefined()
})

it('accepts ranges only within a /24 network', () => {
  for (const range of ['10.0.0.0/8', '10.0.0.5', '10.0.0.5-10.0.0.9']) expect(clientRangeError(range)).toBeUndefined()
  expect(clientRangeError('10.0.0.5-10.0.1.9')).toMatch('/24')
  expect(clientRangeError('10.0.0.9-10.0.0.5')).toBeDefined()
  expect(clientRangeError('10.0.0.5-')).toBeDefined()
})

it('checks keys for one-time codes', () => {
  expect(otpKeyError(undefined)).toBeUndefined()
  expect(otpKeyError('00aaBB11223344556677')).toBeUndefined()
  expect(otpKeyError('123')).toBeDefined()
})
