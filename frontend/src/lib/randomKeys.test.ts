import { expect, it } from 'vitest'
import { openvpnKeyError, openvpnKeyOps } from './openvpnKeyForm'
import { createOpenvpnKey, randomHex } from './randomKeys'

it('creates random digits like hexdump and "openssl rand -hex"', () => {
  expect(randomHex(16)).toMatch(/^[\da-f]{32}$/)
  expect(randomHex(32)).toMatch(/^[\da-f]{64}$/)
  expect(randomHex(32)).not.toBe(randomHex(32))
  // Each byte has two digits, also the small ones.
  expect(new Set(randomHex(4096).match(/../g)).size).toBe(256)
})

it('creates an OpenVPN key like "openvpn --genkey"', () => {
  const file = createOpenvpnKey()
  expect(file).toMatch(
    /^-----BEGIN OpenVPN Static key V1-----\n([\da-f]{32}\n){16}-----END OpenVPN Static key V1-----\n$/,
  )
  expect(openvpnKeyError(file)).toBeUndefined()
  // VyOS stores all digits without the lines around them.
  const [{ value }] = openvpnKeyOps('a', undefined, { key: file, version: '' })
  expect(value).toMatch(/^[\da-f]{512}$/)
})
