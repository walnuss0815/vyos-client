import { describe, expect, it } from 'vitest'
import { x509DefaultsFormToOps, x509DefaultsToFormValues } from './pkiX509DefaultsForm'

const path = (key: string) => ['pki', 'x509', 'default', key]

describe('x509DefaultsFormToOps', () => {
  it('queues only what changed', () => {
    const before = x509DefaultsToFormValues({ country: 'GB', organization: 'VyOS' })
    expect(x509DefaultsFormToOps(before, before)).toEqual([])
    expect(x509DefaultsFormToOps(before, { ...before, country: 'DE', state: 'Berlin', organization: ' ' })).toEqual([
      { op: 'set', path: path('country'), value: 'DE' },
      { op: 'set', path: path('state'), value: 'Berlin' },
      { op: 'delete', path: path('organization') },
    ])
  })
})
