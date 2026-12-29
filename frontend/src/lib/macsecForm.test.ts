import { describe, expect, it } from 'vitest'
import { keyNameError, macsecFormat, macsecKeyError, macsecMtuError } from './macsecForm'

const PATH = ['interfaces', 'macsec', 'macsec0']
const SECURITY = [...PATH, 'security']
const KEY = 'ab'.repeat(32)
const MASK = '••••••••'

describe('macsecFormat', () => {
  it('starts encrypted, and queues that', () => {
    const { blank, toOps } = macsecFormat
    expect(toOps(PATH, undefined, { ...blank, sourceInterface: 'eth1', keyName: '01', mkaKey: KEY })).toEqual([
      { op: 'set', path: [...PATH, 'source-interface'], value: 'eth1' },
      { op: 'set', path: [...SECURITY, 'cipher'], value: 'gcm-aes-256' },
      { op: 'set', path: [...SECURITY, 'encrypt'] },
      { op: 'set', path: [...SECURITY, 'mka', 'ckn'], value: '01' },
      { op: 'set', path: [...SECURITY, 'mka', 'cak'], value: KEY },
    ])
  })

  it('never reads or sends a masked key', () => {
    const before = macsecFormat.parse({
      security: { cipher: 'gcm-aes-128', static: { key: MASK, peer: { switch: { key: MASK, mac: '02:00:00:00:00:01' } } } },
    })
    expect(JSON.stringify(before)).not.toContain(MASK)
    expect(before).toMatchObject({ keys: 'static', isSet: { staticKey: true }, peers: [{ name: 'switch', isSet: { key: true } }] })
    const peers = [{ ...before.peers[0], disabled: true }]
    expect(macsecFormat.toOps(PATH, before, { ...before, peers })).toEqual([
      { op: 'set', path: [...SECURITY, 'static', 'peer', 'switch', 'disable'] },
    ])
  })

  it('removes the other kind of keys, because VyOS rejects both together', () => {
    const mka = macsecFormat.parse({ security: { mka: { cak: MASK, ckn: '01', priority: '9' } } })
    const peers = [{ name: 'switch', mac: '02:00:00:00:00:01', key: KEY, disabled: false, isSet: { key: false } }]
    expect(macsecFormat.toOps(PATH, mka, { ...mka, keys: 'static', staticKey: KEY, peers })).toEqual([
      { op: 'delete', path: [...SECURITY, 'mka'] },
      { op: 'set', path: [...SECURITY, 'static', 'key'], value: KEY },
      { op: 'set', path: [...SECURITY, 'static', 'peer', 'switch', 'mac'], value: '02:00:00:00:00:01' },
      { op: 'set', path: [...SECURITY, 'static', 'peer', 'switch', 'key'], value: KEY },
    ])
    const fixed = macsecFormat.parse({ security: { static: { key: MASK } } })
    expect(macsecFormat.toOps(PATH, fixed, { ...fixed, keys: 'mka', keyName: '01', mkaKey: KEY })[0]).toEqual({
      op: 'delete',
      path: [...SECURITY, 'static'],
    })
  })

  it('keeps both kinds of keys without encryption, as long as the user does', () => {
    const both = macsecFormat.parse({ security: { mka: { cak: MASK, ckn: '01' }, static: { key: MASK } } })
    expect(both.keys).toBe('static')
    expect(macsecFormat.toOps(PATH, both, { ...both, description: 'Lab' })).toEqual([
      { op: 'set', path: [...PATH, 'description'], value: 'Lab' },
    ])
    expect(macsecFormat.toOps(PATH, both, { ...both, keys: 'mka' })).toEqual([{ op: 'delete', path: [...SECURITY, 'static'] }])
    expect(macsecFormat.toOps(PATH, both, { ...both, encrypt: true })).toEqual([
      { op: 'set', path: [...SECURITY, 'encrypt'] },
      { op: 'delete', path: [...SECURITY, 'mka'] },
    ])
  })
})

it('checks keys for the cipher', () => {
  const [aes128, aes256] = ['gcm-aes-128', 'gcm-aes-256']
  expect(macsecKeyError(KEY, false, aes256, aes256)).toBeUndefined()
  expect(macsecKeyError(KEY, false, aes128, aes128)).toBe('Enter 32 hexadecimal digits.')
  expect(macsecKeyError('x'.repeat(64), false, aes256, aes256)).toBe('Enter 64 hexadecimal digits.')
  expect(macsecKeyError(undefined, true, aes256, aes256)).toBeUndefined()
  expect(macsecKeyError(undefined, true, aes256, aes128)).toMatch(/^Enter a new key/)
})

it('checks the name of a key', () => {
  expect(['', '01', KEY].map(keyNameError)).toEqual([undefined, undefined, undefined])
  for (const name of ['1', '012', 'xy', KEY + '00']) expect(keyNameError(name)).toMatch(/even number/)
})

it('needs 40 bytes of the interface below', () => {
  const values = { ...macsecFormat.blank, sourceInterface: 'eth1' }
  expect(macsecMtuError(values, () => 1500)).toBeUndefined()
  expect(macsecMtuError({ ...values, mtu: '1461' }, () => 1500)).toMatch(/at most 1460/)
  expect(macsecMtuError(values, () => 1400)).toMatch(/at most 1360/)
})
