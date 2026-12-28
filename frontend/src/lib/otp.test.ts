import { expect, it } from 'vitest'
import { isOtpCode, newOtpSecret, otpAuthUrl, otpCode } from './otp'

// The secret of the examples in RFC 6238, which have 8 digits.
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

it.each([
  [59, '287082'],
  [1111111109, '081804'],
  [1234567890, '005924'],
  [20000000000, '353130'],
])('calculates the code at %i seconds as in RFC 6238', async (seconds, code) => {
  expect(await otpCode(SECRET, Math.floor(seconds / 30))).toBe(code)
})

it('accepts the codes around the current one', async () => {
  const at = (seconds: number) => isOtpCode(SECRET, '287082', seconds * 1000)
  expect(await Promise.all([0, 59, 60, 89, 90].map(at))).toEqual([true, true, true, true, false])
})

it('creates secrets that VyOS accepts', () => {
  const secrets = Array.from({ length: 50 }, newOtpSecret)
  expect(secrets.every((secret) => /^[A-Z2-7]{32}$/.test(secret))).toBe(true)
  expect(new Set(secrets).size).toBe(50)
})

it('names the user and the router for the app', () => {
  const url = new URL(otpAuthUrl(SECRET, 'alice', 'edge 1'))
  expect(decodeURIComponent(url.pathname)).toMatch(/edge 1:alice$/)
  expect(url.href).toContain('issuer=edge%201')
  expect(url.searchParams.get('secret')).toBe(SECRET)
})
