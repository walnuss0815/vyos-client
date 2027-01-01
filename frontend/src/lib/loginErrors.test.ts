import { expect, it } from 'vitest'
import { ApiError } from './api'
import { passwordCheckMessage } from './loginErrors'

it('only speaks of failed attempts if the login limiter refused', () => {
  const message = (status: number, text: string) => passwordCheckMessage(new ApiError(status, text))
  expect(message(429, 'too many failed login attempts, try again later')).toMatch(/^Too many failed attempts/)
  // The limit for commits, whose text is for users.
  expect(message(429, 'too many configuration changes in a short time; wait a moment and try again')).toBeUndefined()
  expect(message(503, 'VyOS is still applying a change. Try again in a moment.')).toBeUndefined()
})
