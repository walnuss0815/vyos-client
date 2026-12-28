import { describe, expect, it } from 'vitest'
import type { SystemUser } from './systemTypes'
import { blankUserFormValues, userFormToOps, userToFormValues } from './systemUserForm'

const base = ['system', 'login', 'user', 'alice']
const auth = [...base, 'authentication']
const laptop = [...auth, 'public-keys', 'alice@laptop']

const alice: SystemUser = {
  username: 'alice',
  fullName: 'Alice',
  disabled: false,
  hasPassword: true,
  hasPlaintextPassword: false,
  publicKeys: [{ identifier: 'alice@laptop', type: 'ssh-rsa', hasKey: true }],
  hasOtpKey: false,
  principals: [],
  operatorGroups: [],
}

describe('userFormToOps', () => {
  it('creates a user even without any settings', () => {
    expect(userFormToOps('alice', undefined, blankUserFormValues())).toEqual([{ op: 'set', path: base }])
  })

  it('creates a user with everything at once', () => {
    const values = {
      ...blankUserFormValues(),
      fullName: 'Alice',
      disabled: true,
      password: 'secret123',
      publicKeys: [{ identifier: 'alice@laptop', type: 'ssh-ed25519', key: 'AAAA', options: 'no-pty' }],
    }
    expect(userFormToOps('alice', undefined, values)).toEqual([
      { op: 'set', path: [...base, 'full-name'], value: 'Alice' },
      { op: 'set', path: [...base, 'disable'] },
      { op: 'set', path: [...auth, 'plaintext-password'], value: 'secret123' },
      { op: 'set', path: [...laptop, 'type'], value: 'ssh-ed25519' },
      { op: 'set', path: [...laptop, 'key'], value: 'AAAA' },
      { op: 'set', path: [...laptop, 'options'], value: 'no-pty' },
    ])
  })

  it('queues nothing when unchanged', () => {
    expect(userFormToOps('alice', alice, userToFormValues(alice))).toEqual([])
  })

  it('replaces the password', () => {
    expect(userFormToOps('alice', alice, { ...userToFormValues(alice), password: 'new' })).toEqual([
      { op: 'set', path: [...auth, 'plaintext-password'], value: 'new' },
    ])
  })

  it('removes the hash and a password that is only queued', () => {
    const remove = (user: SystemUser) => userFormToOps('alice', user, { ...userToFormValues(user), password: null })
    const hash = { op: 'delete', path: [...auth, 'encrypted-password'] }
    const queued = { op: 'delete', path: [...auth, 'plaintext-password'] }
    expect(remove(alice)).toEqual([hash])
    expect(remove({ ...alice, hasPlaintextPassword: true })).toEqual([hash, queued])
    expect(remove({ ...alice, hasPassword: false, hasPlaintextPassword: true })).toEqual([queued])
  })

  it('sets a one-time code and removes it with its options', () => {
    const otp = [...auth, 'otp']
    const user = { ...alice, hasOtpKey: true, otpWindow: '5' }
    const values = userToFormValues(user)
    expect(userFormToOps('alice', alice, { ...userToFormValues(alice), otpKey: 'ABC', otpRateLimit: '2' })).toEqual([
      { op: 'set', path: [...otp, 'key'], value: 'ABC' },
      { op: 'set', path: [...otp, 'rate-limit'], value: '2' },
    ])
    expect(userFormToOps('alice', user, { ...values, otpWindow: '' })).toEqual([
      { op: 'delete', path: [...otp, 'window-size'] },
    ])
    expect(userFormToOps('alice', user, { ...values, otpKey: null })).toEqual([{ op: 'delete', path: otp }])
  })

  // VyOS rejects an operator without a group.
  it('removes the operator together with the last group', () => {
    const user = { ...alice, operatorGroups: ['a', 'b'] }
    const change = (operatorGroups: string[]) =>
      userFormToOps('alice', user, { ...userToFormValues(user), operatorGroups })
    expect(change(['a'])).toEqual([{ op: 'delete', path: [...base, 'operator', 'group'], value: 'b' }])
    expect(change([])).toEqual([{ op: 'delete', path: [...base, 'operator'] }])
  })

  it('changes, adds and removes keys', () => {
    const values = userToFormValues(alice)
    const [key] = values.publicKeys
    expect(userFormToOps('alice', alice, { ...values, publicKeys: [{ ...key, options: 'no-pty' }] })).toEqual([
      { op: 'set', path: [...laptop, 'options'], value: 'no-pty' },
    ])
    expect(userFormToOps('alice', alice, { ...values, publicKeys: [{ ...key, options: 'from="192.0.2.1"' }] })).toEqual([
      { op: 'set', path: [...laptop, 'options'], value: 'from=&quot;192.0.2.1&quot;' },
    ])
    expect(userFormToOps('alice', alice, { ...values, publicKeys: [] })).toEqual([{ op: 'delete', path: laptop }])
  })
})
