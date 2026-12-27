import { describe, expect, it } from 'vitest'
import { entryOps, fieldOps, multiValueDiffOps, readFields, type Secret } from './configOps'

describe('multiValueDiffOps', () => {
  it('sets added values and deletes removed ones', () => {
    expect(multiValueDiffOps(['a', 'b'], ['x', 'y'], ['y', 'z'])).toEqual([
      { op: 'set', path: ['a', 'b'], value: 'z', additive: true },
      { op: 'delete', path: ['a', 'b'], value: 'x' },
    ])
  })

  it('returns [] when nothing changed', () => {
    expect(multiValueDiffOps(['a'], ['x'], ['x'])).toEqual([])
  })
})

describe('fieldOps', () => {
  const BASE = ['service', 'x']
  const PATHS = {
    name: ['name'],
    flag: ['flag'],
    servers: ['server'],
    user: ['login', 'user'],
    password: ['login', 'password'],
  }
  interface Values {
    name: string
    flag: boolean
    servers: string[]
    user: string
    password: Secret
  }
  const blank: Values = { name: '', flag: false, servers: [], user: '', password: undefined }
  const ops = (before: Partial<Values>, after: Partial<Values>) =>
    fieldOps<Values>(BASE, { ...blank, ...before }, { ...blank, ...after }, PATHS, [['login']])

  it('queues nothing for equal values, apart from spaces around them', () => {
    const values = { name: 'a', flag: true, servers: ['x'], user: 'bob' }
    expect(ops(values, { ...values, name: ' a ' })).toEqual([])
  })

  it('sets what was entered', () => {
    expect(ops({}, { name: ' a ', flag: true, servers: ['x', 'y'], password: 'p' })).toEqual([
      { op: 'set', path: [...BASE, 'name'], value: 'a' },
      { op: 'set', path: [...BASE, 'flag'] },
      { op: 'set', path: [...BASE, 'server'], value: 'x', additive: true },
      { op: 'set', path: [...BASE, 'server'], value: 'y', additive: true },
      { op: 'set', path: [...BASE, 'login', 'password'], value: 'p' },
    ])
  })

  it('deletes what was cleared', () => {
    expect(ops({ name: 'a', flag: true, servers: ['x', 'y'] }, { servers: ['y'] })).toEqual([
      { op: 'delete', path: [...BASE, 'name'] },
      { op: 'delete', path: [...BASE, 'flag'] },
      { op: 'delete', path: [...BASE, 'server'], value: 'x' },
    ])
  })

  it('deletes a node as a whole with its last value', () => {
    expect(ops({ user: 'bob' }, { password: null })).toEqual([{ op: 'delete', path: [...BASE, 'login'] }])
  })

  it('never deletes a node with a secret that is only left as it is', () => {
    expect(ops({ user: 'bob' }, {})).toEqual([{ op: 'delete', path: [...BASE, 'login', 'user'] }])
  })

  it('removes only the secret if the node has other values', () => {
    expect(ops({ user: 'bob' }, { user: 'bob', password: null })).toEqual([
      { op: 'delete', path: [...BASE, 'login', 'password'] },
    ])
  })
})

describe('entryOps', () => {
  const HOPS = ['protocols', 'static', 'route', '192.0.2.0/24', 'next-hop']
  interface Hop {
    address: string
    distance: string
    disabled: boolean
  }
  const hop = (address: string, options: Partial<Hop> = {}) => ({ address, distance: '', disabled: false, ...options })
  const ops = (before: Hop[], after: Hop[]) =>
    entryOps({
      path: HOPS,
      id: 'address',
      before,
      after,
      blank: { distance: '', disabled: false },
      fields: { distance: ['distance'], disabled: ['disable'] },
    })

  it('sets a new entry, also without any options', () => {
    expect(ops([], [hop(' 10.0.0.1 '), hop('10.0.0.2', { distance: '5' })])).toEqual([
      { op: 'set', path: [...HOPS, '10.0.0.1'] },
      { op: 'set', path: [...HOPS, '10.0.0.2', 'distance'], value: '5' },
    ])
  })

  it('changes only what differs in an entry and deletes removed ones', () => {
    const before = [hop('10.0.0.1', { distance: '5' }), hop('10.0.0.2'), hop('10.0.0.3')]
    expect(ops(before, [hop('10.0.0.3', { disabled: true }), hop('10.0.0.1', { distance: '5' })])).toEqual([
      { op: 'delete', path: [...HOPS, '10.0.0.2'] },
      { op: 'set', path: [...HOPS, '10.0.0.3', 'disable'] },
    ])
  })
})

describe('readFields', () => {
  it('reads each kind of value from its path', () => {
    const node = { a: { name: 'x' }, flag: {}, list: 'one', password: '***' }
    const blank = { name: '', other: '', flag: false, off: false, list: [] as string[], password: undefined as Secret }
    const paths = {
      name: ['a', 'name'],
      other: ['b', 'other'],
      flag: ['flag'],
      off: ['off'],
      list: ['list'],
      password: ['password'],
    }
    expect(readFields(node, blank, paths)).toEqual({
      name: 'x',
      other: '',
      flag: true,
      off: false,
      list: ['one'],
      password: undefined,
    })
    expect(readFields(undefined, blank, paths)).toEqual(blank)
  })
})
