import { describe, expect, it } from 'vitest'
import { blankKeyPairFormValues, dhFormToOps, keyPairFormToOps, keyPairToFormValues } from './pkiKeyMaterialForm'

const PAIR = { name: 'office', hasPublicKey: true, hasPrivateKey: true, passwordProtected: true }
const path = (...rest: string[]) => ['pki', 'key-pair', 'office', ...rest]

describe('keyPairFormToOps', () => {
  it('adds a key pair without the BEGIN and END lines', () => {
    const values = {
      publicKey: '-----BEGIN PUBLIC KEY----- MIIB -----END PUBLIC KEY-----',
      privateKey: '-----BEGIN PRIVATE KEY----- MIIE -----END PRIVATE KEY-----',
      passwordProtected: false,
    }
    expect(keyPairFormToOps('office', undefined, values)).toEqual([
      { op: 'set', path: path('public', 'key'), value: 'MIIB' },
      { op: 'set', path: path('private', 'key'), value: 'MIIE' },
    ])
    expect(keyPairFormToOps('office', undefined, blankKeyPairFormValues())).toEqual([{ op: 'set', path: path() }])
  })

  it('keeps, replaces and removes keys', () => {
    const values = keyPairToFormValues(PAIR)
    expect(keyPairFormToOps('office', PAIR, values)).toEqual([])
    expect(keyPairFormToOps('office', PAIR, { ...values, publicKey: 'MIIBnew', privateKey: null })).toEqual([
      { op: 'set', path: path('public', 'key'), value: 'MIIBnew' },
      { op: 'delete', path: path('private') },
    ])
  })
})

describe('dhFormToOps', () => {
  const dhPath = ['pki', 'dh', 'dh1', 'parameters']

  it('queues new parameters only if they differ', () => {
    const text = '-----BEGIN DH PARAMETERS-----\nMIIB\nCg==\n-----END DH PARAMETERS-----'
    expect(dhFormToOps('dh1', undefined, text)).toEqual([{ op: 'set', path: dhPath, value: 'MIIBCg==' }])
    expect(dhFormToOps('dh1', { name: 'dh1', parameters: 'MIIBCg==' }, text)).toEqual([])
  })
})
