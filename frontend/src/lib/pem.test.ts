import { describe, expect, it } from 'vitest'
import { pemBody, pemError, privateKeyError, storedPrivateKey } from './pem'

const pem = (label: string, body = 'MIIB\nAbc+/9==') => `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----\n`

describe('pemBody', () => {
  it.each([
    ['a whole file', pem('CERTIFICATE')],
    ['line breaks turned into spaces', pem('CERTIFICATE').replaceAll('\n', ' ')],
    ['line breaks dropped', pem('CERTIFICATE').replaceAll('\n', '')],
    ['Windows line breaks', pem('CERTIFICATE').replaceAll('\n', '\r\n')],
    ['text before the certificate', `Subject: CN=vyos\n${pem('CERTIFICATE')}`],
    ['no BEGIN and END lines', ' MIIB\nAbc+/9==\n'],
  ])('reads %s', (_, text) => {
    expect(pemBody(text, 'certificate')).toBe('MIIBAbc+/9==')
    expect(pemError(text, 'certificate')).toBeUndefined()
  })

  it('finds the key in a file that also has the certificate', () => {
    const file = pem('CERTIFICATE', 'Q0VSVA==') + pem('EC PARAMETERS', 'BggqhkjO') + pem('EC PRIVATE KEY', 'S0VZ')
    expect(pemBody(file, 'privateKey')).toBe('S0VZ')
    expect(pemError(file, 'privateKey')).toBeUndefined()
  })
})

describe('pemError', () => {
  it('accepts an empty field', () => {
    expect(pemError(' ', 'crl')).toBeUndefined()
  })

  it.each([
    ['another kind', pem('CERTIFICATE'), /^This is not a private key: it starts with BEGIN CERTIFICATE\.$/],
    ['several keys', pem('PRIVATE KEY') + pem('PRIVATE KEY'), /^Paste only one/],
    ['a format VyOS rejects', pem('RSA PRIVATE KEY'), /Convert it to PKCS#8/],
    ['a cut text', '-----BEGIN PRIVATE KEY-----\nMIIB', /^This is incomplete/],
    ['old encryption headers', pem('EC PRIVATE KEY', 'Proc-Type: 4,ENCRYPTED\nMIIB'), /^This is incomplete/],
  ])('rejects %s', (_, text, error) => {
    expect(pemError(text, 'privateKey')).toMatch(error)
  })
})

describe('private keys', () => {
  const encrypted = pem('ENCRYPTED PRIVATE KEY')

  it('has to be marked if it is protected with a password', () => {
    expect(privateKeyError({ privateKey: encrypted, passwordProtected: false })).toMatch(/tick the box/i)
    expect(privateKeyError({ privateKey: encrypted, passwordProtected: true })).toBeUndefined()
    expect(privateKeyError({ privateKey: undefined, passwordProtected: false })).toBeUndefined()
  })

  it('loses the mark together with the key', () => {
    expect(storedPrivateKey({ privateKey: null, passwordProtected: true })).toEqual({
      privateKey: null,
      passwordProtected: false,
    })
  })
})
