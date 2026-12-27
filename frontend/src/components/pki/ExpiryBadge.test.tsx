import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '../../test/testUtils'
import ExpiryBadge from './ExpiryBadge'

const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
const textOf = (entry?: { notAfter?: string; error?: string }) =>
  renderWithProviders(<ExpiryBadge entry={entry && { name: 'x', ...entry }} />).container.textContent

describe('ExpiryBadge', () => {
  it('shows nothing if the date is not known', () => {
    expect(textOf()).toBe('')
    expect(textOf({ error: 'no certificate stored' })).toBe('')
  })

  it('shows the date, and warns in the last 30 days', () => {
    expect(textOf({ notAfter: inDays(365) })).toMatch(/^\d/)
    expect(textOf({ notAfter: inDays(9.5) })).toMatch(/^In 10 days \(/)
    expect(textOf({ notAfter: inDays(0.5) })).toMatch(/^In 1 day \(/)
    expect(textOf({ notAfter: inDays(-30) })).toMatch(/^Expired /)
  })
})
