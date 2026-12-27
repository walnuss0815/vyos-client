import { describe, expect, it } from 'vitest'
import type { PendingChange } from '../store/pendingChanges'
import { commandOf, describeEntry, groupChanges } from './describeChanges'
import type { ConfigOp } from './vyosApi'

const entry = (...ops: ConfigOp[]): PendingChange[] => ops.map((op, i) => ({ id: `${i}`, op, label: '' }))
const RULE = ['nat', 'source', 'rule', '10']
const PASSWORD = ['system', 'login', 'user', 'bob', 'authentication', 'plaintext-password']

describe('groupChanges', () => {
  it('puts the changes of one user action together', () => {
    const [a, b, c] = entry({ op: 'set', path: ['a'] }, { op: 'set', path: ['b'] }, { op: 'set', path: ['c'] })
    const grouped = [{ ...a, group: 'g' }, b, { ...c, group: 'g' }]
    expect(groupChanges(grouped)).toEqual([[grouped[0], grouped[2]], [b]])
  })
})

describe('describeEntry', () => {
  it.each<[string, ConfigOp[], string, string]>([
    ['one value', [{ op: 'set', path: ['system', 'host-name'], value: 'r1' }], 'set', 'system host-name: r1'],
    ['a flag', [{ op: 'set', path: ['service', 'ssh'] }], 'set', 'service ssh'],
    ['a deletion', [{ op: 'delete', path: RULE }], 'deleted', 'nat source rule 10'],
    [
      'the deletion of one value',
      [{ op: 'delete', path: ['system', 'name-server'], value: '192.0.2.1' }],
      'deleted',
      'system name-server: 192.0.2.1',
    ],
    [
      'an edit in the Config Tree',
      [
        { op: 'delete', path: ['system', 'host-name'] },
        { op: 'set', path: ['system', 'host-name'], value: 'r1' },
      ],
      'set',
      'system host-name: r1',
    ],
    [
      'several fields',
      [
        { op: 'set', path: [...RULE, 'description'], value: 'to the internet' },
        { op: 'set', path: [...RULE, 'disable'] },
        { op: 'delete', path: [...RULE, 'source', 'port'] },
      ],
      'set',
      'nat source rule 10: description to the internet, disable, remove source port',
    ],
    [
      'a new node with a field',
      [
        { op: 'set', path: RULE },
        { op: 'set', path: [...RULE, 'protocol'], value: 'tcp' },
      ],
      'set',
      'nat source rule 10: protocol tcp',
    ],
    [
      'different areas',
      [
        { op: 'set', path: ['service', 'ssh'] },
        { op: 'set', path: ['system', 'host-name'], value: 'r1' },
      ],
      'set',
      'service ssh, system host-name r1',
    ],
    ['a secret', [{ op: 'set', path: PASSWORD, value: 'hunter2' }], 'set', `${PASSWORD.join(' ')}: ••••••••`],
  ])('describes %s', (_, ops, kind, text) => {
    expect(describeEntry(entry(...ops))).toEqual({ kind, text })
  })

  it('prefers the summary, but never shows a secret in it', () => {
    const [user, password] = entry(
      { op: 'set', path: ['system', 'login', 'user', 'bob'] },
      { op: 'set', path: PASSWORD, value: 'hunter2' },
    )
    expect(describeEntry([{ ...user, summary: { kind: 'new', text: 'User bob: password hunter2' } }, password])).toEqual({
      kind: 'new',
      text: 'User bob: password ••••••••',
    })
  })
})

describe('commandOf', () => {
  it('masks a secret', () => {
    expect(commandOf({ op: 'set', path: ['system', 'host-name'], value: 'r1' })).toBe("set system host-name 'r1'")
    expect(commandOf({ op: 'set', path: PASSWORD, value: 'hunter2' })).toBe(`set ${PASSWORD.join(' ')} '••••••••'`)
  })
})
