import { describe, expect, it } from 'vitest'
import {
  BLANK_QOS_INTERFACE,
  parseQosInterfaces,
  qosInterfaceToOps,
  qosMatchGroupUsers,
  qosPolicyUsers,
  qosProblems,
} from './qosInterfaceForm'

const QOS = {
  interface: { eth0: { egress: 'OUT' }, eth1: { egress: 'OUT', ingress: 'IN' } },
  policy: {
    shaper: { OUT: { default: { bandwidth: '5mbit' }, class: { '10': { 'match-group': 'VOICE' } } } },
    limiter: { IN: { default: { bandwidth: '5mbit' } } },
  },
  'traffic-match-group': { VOICE: { match: { a: { mark: '1' } } }, ALL: { 'match-group': 'VOICE' } },
}

it('assigns and removes policies', () => {
  expect(qosInterfaceToOps(undefined, { ...BLANK_QOS_INTERFACE, name: 'eth0', egress: 'OUT' })).toEqual([
    { op: 'set', path: ['qos', 'interface', 'eth0', 'egress'], value: 'OUT' },
  ])
  const [, eth1] = parseQosInterfaces(QOS)
  expect(qosInterfaceToOps(eth1, { ...eth1, ingress: '' })).toEqual([
    { op: 'delete', path: ['qos', 'interface', 'eth1', 'ingress'] },
  ])
})

it('names the users of policies and match groups', () => {
  expect(qosPolicyUsers(QOS, 'OUT')).toEqual(['eth0', 'eth1'])
  expect(qosPolicyUsers(QOS, 'NEW')).toEqual([])
  expect(qosMatchGroupUsers(QOS, 'VOICE')).toEqual(['policy OUT class 10', 'match group ALL'])
})

describe('problems', () => {
  it('finds none in a complete configuration', () => expect(qosProblems(QOS)).toEqual([]))

  it('checks policies only while an interface has one, like VyOS', () => {
    const policy = { shaper: { OUT: {} }, 'rate-control': { OUT: {} } }
    expect(qosProblems({ policy })).toEqual([])
    expect(qosProblems({ policy, interface: { eth0: { egress: 'OLD' } } })).toEqual([
      'There is no policy OLD, but eth0 uses it.',
      'Several policies have the name OUT.',
      'Policy OUT needs a bandwidth.',
      'Policy OUT needs a bandwidth for the default class.',
    ])
  })

  it('knows when a match group makes VyOS fail', () => {
    const policy = { shaper: { OUT: { class: { '10': { 'match-group': 'VOICE' } } } } }
    expect(qosProblems({ policy })).toEqual(['There is no match group VOICE, but it is used by policy OUT class 10.'])
    expect(qosProblems({ policy, 'traffic-match-group': { VOICE: {} } })).toEqual([
      'Match group VOICE is empty, but it is used by policy OUT class 10.',
    ])
    expect(qosProblems({ policy, 'traffic-match-group': { OTHER: {} } })).toEqual([])
  })
})
