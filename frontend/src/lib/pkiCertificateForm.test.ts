import { describe, expect, it } from 'vitest'
import { blankCertificateFormValues, certificateFormToOps, certificateToFormValues } from './pkiCertificateForm'
import type { PKICertificate } from './pkiTypes'

const CERTIFICATE: PKICertificate = {
  name: 'web',
  hasPrivateKey: false,
  passwordProtected: false,
  revoked: false,
  acme: { domainNames: ['a.example.com', 'b.example.com'], email: 'admin@example.com', rsaKeySize: '4096' },
}
const path = (...rest: string[]) => ['pki', 'certificate', 'web', ...rest]

describe('certificateFormToOps', () => {
  it('adds a certificate with its key', () => {
    const values = { ...blankCertificateFormValues(), certificate: 'MIIB\n', privateKey: 'MIIE\n' }
    expect(certificateFormToOps('web', undefined, values)).toEqual([
      { op: 'set', path: path('certificate'), value: 'MIIB' },
      { op: 'set', path: path('private', 'key'), value: 'MIIE' },
    ])
  })

  it('adds an ACME certificate in one go', () => {
    const values = {
      ...blankCertificateFormValues(),
      acmeDomainNames: ['a.example.com', 'b.example.com'],
      acmeEmail: 'admin@example.com',
      acmeListenAddress: '192.0.2.1',
      acmeRsaKeySize: '4096',
      acmeUrl: 'https://acme.example.com/directory',
    }
    expect(certificateFormToOps('web', undefined, values)).toEqual([
      { op: 'set', path: path('acme', 'domain-name'), value: 'a.example.com', additive: true },
      { op: 'set', path: path('acme', 'domain-name'), value: 'b.example.com', additive: true },
      { op: 'set', path: path('acme', 'email'), value: 'admin@example.com' },
      { op: 'set', path: path('acme', 'listen-address'), value: '192.0.2.1' },
      { op: 'set', path: path('acme', 'rsa-key-size'), value: '4096' },
      { op: 'set', path: path('acme', 'url'), value: 'https://acme.example.com/directory' },
    ])
  })

  it('adds a certificate that only has a name', () => {
    expect(certificateFormToOps('web', undefined, blankCertificateFormValues())).toEqual([{ op: 'set', path: path() }])
  })

  it('queues only what changed', () => {
    const values = certificateToFormValues(CERTIFICATE)
    expect(certificateFormToOps('web', CERTIFICATE, values)).toEqual([])
    expect(
      certificateFormToOps('web', CERTIFICATE, { ...values, acmeDomainNames: ['a.example.com'], acmeRsaKeySize: '' }),
    ).toEqual([
      { op: 'delete', path: path('acme', 'domain-name'), value: 'b.example.com' },
      { op: 'delete', path: path('acme', 'rsa-key-size') },
    ])
  })

  it('removes the whole ACME node with its last value', () => {
    const values = { ...blankCertificateFormValues(), certificate: 'MIIB' }
    expect(certificateFormToOps('web', CERTIFICATE, values)).toEqual([
      { op: 'set', path: path('certificate'), value: 'MIIB' },
      { op: 'delete', path: path('acme') },
    ])
  })
})
