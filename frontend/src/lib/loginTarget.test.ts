import { expect, it } from 'vitest'
import { loginTarget } from './loginTarget'

it.each(['/', '/nat/source', '/firewall/rulesets/ipv4/name/A%2FB?a=1#b'])('accepts %s', (from) => {
  expect(loginTarget({ from })).toBe(from)
})

it.each([
  '//example.com',
  '/\\example.com',
  '/\t/example.com',
  '///',
  'https://example.com/',
  'javascript:alert(1)',
  'nat',
  '',
  7,
  undefined,
])('falls back to the dashboard for %j', (from) => {
  expect(loginTarget({ from })).toBe('/')
})

it('falls back to the dashboard without a state', () => {
  expect(loginTarget(null)).toBe('/')
})
