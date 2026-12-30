import { describe, expect, it } from 'vitest'
import {
  BLANK_QOS_CLASS,
  BLANK_QOS_OPTIONS,
  BLANK_QOS_POLICY,
  curveError,
  parseQosPolicies,
  qosClassToOps,
  qosPolicyGaps,
  qosPolicyToOps,
  rateError,
  usesIsolationNode,
} from './qosPolicyForm'

const QOS = {
  policy: {
    shaper: {
      OUT: {
        bandwidth: '10mbit',
        default: { bandwidth: '5mbit' },
        class: {
          '10': {
            bandwidth: '1mbit',
            'queue-type': 'random-detect',
            'average-packet': '500',
            'minimum-threshold': '5',
            'maximum-threshold': '20',
            'mark-probability': '10',
            'match-group': ['A', 'B'],
            match: { x: { mark: '1' } },
          },
        },
      },
    },
    cake: { HOME: { bandwidth: '50mbit', 'ack-filter': { aggressive: {} } } },
    'drop-tail': { SHORT: { 'queue-limit': '5' } },
  },
}
const policies = parseQosPolicies(QOS)
const find = (name: string) => policies.find((policy) => policy.name === name)!
const path = (...rest: string[]) => ['qos', 'policy', ...rest]

it('reads the policies of all types', () => {
  expect(policies.map(({ type, name }) => `${type} ${name}`)).toEqual(['cake HOME', 'drop-tail SHORT', 'shaper OUT'])
  expect(find('OUT')).toMatchObject({
    bandwidth: '10mbit',
    default: { bandwidth: '5mbit' },
    classes: [
      {
        number: '10',
        averagePacket: '500',
        minThreshold: '5',
        maxThreshold: '20',
        markProbability: '10',
        matchGroups: ['A', 'B'],
        matches: [{ name: 'x' }],
      },
    ],
  })
})

describe('fairness of CAKE as a node, on older versions', () => {
  const FLOW = path('cake', 'HOME', 'flow-isolation')
  const parsed = (isolation: object) => parseQosPolicies({ policy: { cake: { HOME: { 'flow-isolation': isolation } } } })[0]
  const ops = (before: object, after: object) => qosPolicyToOps(parsed(before), { ...parsed(before), ...after }, true)

  it.each([
    [{ 'dual-src-host': {}, nat: {} }, 'dual-src-host', true],
    [{ flow: {} }, 'flow', false],
    [{ nat: {} }, '', true],
    [{}, '', false],
    // The app has added a second choice to the first one.
    [{ blind: {}, flow: {} }, 'blind, flow', false],
  ])('reads %j', (isolation, flowIsolation, natLookup) => {
    expect(parsed(isolation)).toMatchObject({ flowIsolation, natLookup })
    expect(ops(isolation, {})).toEqual([])
  })

  it('replaces the choice and leaves NAT alone', () => {
    expect(ops({ 'dual-src-host': {}, nat: {} }, { flowIsolation: 'flow' })).toEqual([
      { op: 'set', path: [...FLOW, 'flow'] },
      { op: 'delete', path: [...FLOW, 'dual-src-host'] },
    ])
    expect(ops({ 'dual-src-host': {}, nat: {} }, { flowIsolation: '' })).toEqual([
      { op: 'delete', path: [...FLOW, 'dual-src-host'] },
    ])
    expect(ops({ blind: {}, flow: {} }, { flowIsolation: 'flow' })).toEqual([{ op: 'delete', path: [...FLOW, 'blind'] }])
  })

  it('switches NAT without the choice', () => {
    expect(ops({ flow: {} }, { natLookup: true })).toEqual([{ op: 'set', path: [...FLOW, 'nat'] }])
    expect(ops({ flow: {}, nat: {} }, { natLookup: false })).toEqual([{ op: 'delete', path: [...FLOW, 'nat'] }])
  })

  it('leaves no empty node', () => {
    expect(ops({ flow: {} }, { flowIsolation: '' })).toEqual([{ op: 'delete', path: FLOW }])
    expect(ops({ nat: {} }, { natLookup: false })).toEqual([{ op: 'delete', path: FLOW }])
  })

  it('is a value on newer versions', () => {
    const [policy] = parseQosPolicies({ policy: { cake: { HOME: { 'flow-isolation': 'flow', 'flow-isolation-nat': {} } } } })
    expect(policy).toMatchObject({ flowIsolation: 'flow', natLookup: true })
    expect(qosPolicyToOps(policy, { ...policy, flowIsolation: 'host', natLookup: false })).toEqual([
      { op: 'set', path: FLOW, value: 'host' },
      { op: 'delete', path: path('cake', 'HOME', 'flow-isolation-nat') },
    ])
  })

  it('is known from the options of the router, or from its version', () => {
    const only = (leaf: string) => (option: string[]) => option.slice(4).join(' ') === leaf
    expect(usesIsolationNode(only('flow-isolation nat'), '2026.12.24-0014-rolling')).toBe(true)
    expect(usesIsolationNode(only('flow-isolation-nat'), '2025.11')).toBe(false)
    const unknown = () => true
    expect(usesIsolationNode(unknown, '2026.03')).toBe(true)
    expect(usesIsolationNode(unknown, '2026.11')).toBe(false)
    expect(usesIsolationNode(unknown, undefined)).toBe(false)
  })
})

describe('policies', () => {
  it('queues nothing for unchanged policies', () => {
    expect(qosPolicyToOps(find('OUT'), find('OUT'))).toEqual([])
    expect(qosPolicyToOps(find('HOME'), find('HOME'))).toEqual([])
  })

  it('adds a policy with its default class', () => {
    expect(
      qosPolicyToOps(undefined, {
        ...BLANK_QOS_POLICY,
        name: 'IN',
        type: 'limiter',
        description: 'Test',
        default: { ...BLANK_QOS_OPTIONS, bandwidth: '5mbit' },
      }),
    ).toEqual([
      { op: 'set', path: path('limiter', 'IN', 'description'), value: 'Test' },
      { op: 'set', path: path('limiter', 'IN', 'default', 'bandwidth'), value: '5mbit' },
    ])
    expect(qosPolicyToOps(undefined, { ...BLANK_QOS_POLICY, name: 'A', type: 'fq-codel' })).toEqual([
      { op: 'set', path: path('fq-codel', 'A') },
    ])
  })

  it('leaves out what the type does not know', () => {
    expect(
      qosPolicyToOps(undefined, {
        ...BLANK_QOS_POLICY,
        name: 'A',
        type: 'fq-codel',
        bandwidth: '5mbit',
        default: { ...BLANK_QOS_OPTIONS, bandwidth: '5mbit' },
      }),
    ).toEqual([{ op: 'set', path: path('fq-codel', 'A') }])
  })

  it('switches the ACK filter off as a whole', () => {
    expect(qosPolicyToOps(find('HOME'), { ...find('HOME'), ackFilter: false })).toEqual([
      { op: 'delete', path: path('cake', 'HOME', 'ack-filter') },
    ])
  })
})

describe('classes', () => {
  const policy = { type: 'priority-queue', name: 'P' }

  it('adds a class with its queue type, matches and groups in one go', () => {
    expect(
      qosClassToOps(policy, undefined, {
        ...BLANK_QOS_CLASS,
        number: '1',
        queueType: 'fq-codel',
        matchGroups: ['A'],
        matches: parseQosPolicies(QOS).flatMap(({ classes }) => classes.flatMap(({ matches }) => matches)),
      }),
    ).toEqual([
      { op: 'set', path: path('priority-queue', 'P', 'class', '1', 'queue-type'), value: 'fq-codel' },
      { op: 'set', path: path('priority-queue', 'P', 'class', '1', 'match-group'), value: 'A', additive: true },
      { op: 'set', path: path('priority-queue', 'P', 'class', '1', 'match', 'x', 'mark'), value: '1' },
    ])
  })

  it('adds a class without options', () => {
    expect(qosClassToOps(policy, undefined, { ...BLANK_QOS_CLASS, number: '1' })).toEqual([
      { op: 'set', path: path('priority-queue', 'P', 'class', '1') },
    ])
  })

  it('changes only what was edited', () => {
    const [cls] = find('OUT').classes
    expect(qosClassToOps(find('OUT'), cls, cls)).toEqual([])
    expect(qosClassToOps(find('OUT'), cls, { ...cls, ceiling: '2mbit', matchGroups: ['A'] })).toEqual([
      { op: 'set', path: path('shaper', 'OUT', 'class', '10', 'ceiling'), value: '2mbit' },
      { op: 'delete', path: path('shaper', 'OUT', 'class', '10', 'match-group'), value: 'B' },
    ])
  })
})

it('checks rates', () => {
  for (const valid of ['', '1000', '10mbit', '100%', '5bit']) expect(rateError(valid)).toBeUndefined()
  for (const invalid of ['0', '0mbit', '0%', '101%', '10mibit', 'auto', '1.5mbit', 'fast']) {
    expect(rateError(invalid), invalid).toBeDefined()
  }
})

it('finds out what a policy still needs', () => {
  const policy = (type: string, values = {}) => ({ ...BLANK_QOS_POLICY, type, name: 'P', ...values })
  expect(qosPolicyGaps(find('OUT'))).toEqual([])
  expect(qosPolicyGaps(policy('shaper', { classes: [BLANK_QOS_CLASS] }))).toEqual(['a bandwidth for the default class'])
  expect(qosPolicyGaps(policy('limiter', { classes: [{ ...BLANK_QOS_CLASS, number: '10' }] }))).toEqual([
    'a bandwidth for the default class',
    'a bandwidth for class 10',
  ])
  expect(qosPolicyGaps(policy('shaper-hfsc'))).toEqual(['a rate for the default class'])
  expect(qosPolicyGaps(policy('rate-control'))).toEqual(['a bandwidth'])
  expect(qosPolicyGaps(policy('cake'))).toEqual([])
  expect(curveError({ ...BLANK_QOS_OPTIONS, realtimeM2: '1mbit' })).toBeUndefined()
  expect(curveError({ ...BLANK_QOS_OPTIONS, realtimeM2: '1mbit', upperlimitM2: '2mbit' })).toMatch('upper limit')
})
