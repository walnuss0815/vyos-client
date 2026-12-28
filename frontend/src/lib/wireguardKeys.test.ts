import { expect, it } from 'vitest'
import { createKeyPair, createPresharedKey, publicKeyOf, wireguardKeyError } from './wireguardKeys'

it('derives the same public key as "wg pubkey"', async () => {
  expect(await publicKeyOf('dwdtCnMYpX08FsFyUbJmRd9ML5LrwJkqwXf7pR25LCo=')).toBe(
    '+KlTWi0v9gXo4UTVT071xiMTogVduyH93T/ZwpnrAV0=',
  )
})

it('creates keys that fit together, and other ones each time', async () => {
  const [one, two] = [await createKeyPair(), await createKeyPair()]
  expect(await publicKeyOf(one.privateKey)).toBe(one.publicKey)
  expect(one.privateKey).not.toBe(two.privateKey)
  for (const key of [one.privateKey, one.publicKey, createPresharedKey()]) expect(wireguardKeyError(key)).toBeUndefined()
  expect(createPresharedKey()).not.toBe(createPresharedKey())
})

it('rejects what is not a key', () => {
  expect(wireguardKeyError('')).toBeUndefined()
  expect(wireguardKeyError('abc=')).toMatch(/44 characters/)
})
