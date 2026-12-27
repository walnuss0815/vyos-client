import { describe, expect, it } from 'vitest'
import {
  blankPolicyListRule,
  largeCommunityError,
  parsePolicyListRule,
  policyEntryToOps,
  policyListRuleToOps,
  prefixError,
  prefixLengthError,
} from './policyListForm'

describe('policyEntryToOps', () => {
  const PATH = ['policy', 'as-path-list', 'L']

  it('adds a list with or without a description', () => {
    expect(policyEntryToOps('as-path-list', 'L', undefined, 'mine')).toEqual([
      { op: 'set', path: [...PATH, 'description'], value: 'mine' },
    ])
    expect(policyEntryToOps('as-path-list', 'L', undefined, '')).toEqual([{ op: 'set', path: PATH }])
  })

  it('changes and removes the description', () => {
    const entry = { name: 'L', description: 'mine' }
    expect(policyEntryToOps('as-path-list', 'L', entry, 'mine')).toEqual([])
    expect(policyEntryToOps('as-path-list', 'L', entry, '')).toEqual([{ op: 'delete', path: [...PATH, 'description'] }])
  })
})

describe('policyListRuleToOps', () => {
  const RULE = { list: 'P', number: '10' }
  const PATH = ['policy', 'prefix-list', 'P', 'rule', '10']

  it('adds a rule', () => {
    const values = { ...blankPolicyListRule(), action: 'permit', prefix: '192.0.2.0/24', le: '32' }
    expect(policyListRuleToOps('prefix-list', RULE, undefined, values)).toEqual([
      { op: 'set', path: [...PATH, 'action'], value: 'permit' },
      { op: 'set', path: [...PATH, 'prefix'], value: '192.0.2.0/24' },
      { op: 'set', path: [...PATH, 'le'], value: '32' },
    ])
  })

  it('queues only what changed', () => {
    const before = parsePolicyListRule({ action: 'permit', prefix: '192.0.2.0/24', le: '32' })
    expect(policyListRuleToOps('prefix-list', RULE, before, { ...before, action: 'deny', le: '' })).toEqual([
      { op: 'set', path: [...PATH, 'action'], value: 'deny' },
      { op: 'delete', path: [...PATH, 'le'] },
    ])
  })
})

describe('checks', () => {
  it('checks prefixes', () => {
    expect(prefixError('192.0.2.0/24', false)).toBeUndefined()
    expect(prefixError('0.0.0.0/0', false)).toBeUndefined()
    expect(prefixError('', false)).toBeUndefined()
    expect(prefixError('192.0.2.1', false)).toBe('Enter a prefix like 192.0.2.0/24.')
    expect(prefixError('192.0.2.1/24', false)).toBe('Use 192.0.2.0/24 for the whole network.')
    expect(prefixError('2001:db8::/32', true)).toBeUndefined()
    expect(prefixError('2001:db8::1', true)).toBe('Enter a prefix like 2001:db8::/32.')
  })

  it('checks lengths against the prefix', () => {
    expect(prefixLengthError('24', '192.0.2.0/24', false)).toBeUndefined()
    expect(prefixLengthError('23', '192.0.2.0/24', false)).toBe('Enter a number from 24 to 32.')
    expect(prefixLengthError('33', '', false)).toBe('Enter a number from 0 to 32.')
    expect(prefixLengthError('64', '2001:db8::/32', true)).toBeUndefined()
  })

  it.each(['64512:1:1', '64512:.*:[0-9]+', '1:1:1_.*_4:4:4'])('accepts the large community %s', (value) => {
    expect(largeCommunityError(value)).toBeUndefined()
  })

  it.each(['64512:1', 'foo', 'a:b:c'])('rejects the large community %s', (value) => {
    expect(largeCommunityError(value)).toMatch(/three parts/)
  })
})
