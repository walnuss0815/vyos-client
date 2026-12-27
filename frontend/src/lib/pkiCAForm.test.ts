import { describe, expect, it } from 'vitest'
import { blankCAFormValues, caFormToOps, caToFormValues } from './pkiCAForm'
import type { PKICertificateAuthority } from './pkiTypes'

const CA: PKICertificateAuthority = {
  name: 'root',
  description: 'Root CA',
  certificate: 'MIIBold=',
  hasPrivateKey: true,
  passwordProtected: true,
  crls: ['MIICone', 'MIICtwo'],
  systemInstall: false,
  revoked: true,
}
const path = (...rest: string[]) => ['pki', 'ca', 'root', ...rest]
const pem = (label: string, body: string) => `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----\n`

describe('caFormToOps', () => {
  it('adds a CA with everything in one go, without the BEGIN and END lines', () => {
    const ops = caFormToOps('root', undefined, {
      description: ' Root CA ',
      certificate: pem('CERTIFICATE', 'MIIB\nnew='),
      privateKey: pem('ENCRYPTED PRIVATE KEY', 'MIIE\nnew='),
      passwordProtected: true,
      crls: [pem('X509 CRL', 'MIIC\nnew=')],
      systemInstall: true,
      revoked: true,
    })
    expect(ops).toEqual([
      { op: 'set', path: path('description'), value: 'Root CA' },
      { op: 'set', path: path('certificate'), value: 'MIIBnew=' },
      { op: 'set', path: path('private', 'key'), value: 'MIIEnew=' },
      { op: 'set', path: path('private', 'password-protected') },
      { op: 'set', path: path('crl'), value: 'MIICnew=', additive: true },
      { op: 'set', path: path('system-install') },
      { op: 'set', path: path('revoke') },
    ])
  })

  it('adds a CA that only has a name', () => {
    expect(caFormToOps('root', undefined, blankCAFormValues())).toEqual([{ op: 'set', path: path() }])
  })

  it('queues nothing for an unchanged CA, also if only line breaks differ', () => {
    const values = caToFormValues(CA)
    expect(caFormToOps('root', CA, values)).toEqual([])
    expect(caFormToOps('root', CA, { ...values, certificate: pem('CERTIFICATE', 'MIIB\nold=') })).toEqual([])
  })

  it('queues only what changed', () => {
    const values = { ...caToFormValues(CA), description: ' ', certificate: '', crls: ['MIICtwo'], revoked: false }
    expect(caFormToOps('root', CA, values)).toEqual([
      { op: 'delete', path: path('description') },
      { op: 'delete', path: path('certificate') },
      { op: 'delete', path: path('crl'), value: 'MIICone' },
      { op: 'delete', path: path('revoke') },
    ])
  })

  it('replaces the private key, or removes it with its mark', () => {
    const values = caToFormValues(CA)
    expect(caFormToOps('root', CA, { ...values, privateKey: 'MIIEnew' })).toEqual([
      { op: 'set', path: path('private', 'key'), value: 'MIIEnew' },
    ])
    expect(caFormToOps('root', CA, { ...values, privateKey: null })).toEqual([{ op: 'delete', path: path('private') }])
  })
})
