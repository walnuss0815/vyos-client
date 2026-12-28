import { describe, expect, it } from 'vitest'
import { blankRuleFormValues, ruleFormToOps, readRule } from './firewallRuleForm'
import {
  blankPolicyRoute,
  catchesLocalNetworks,
  parsePolicyRoutes,
  policyRouteRef,
  policyRouteToOps,
  usersOfTable,
} from './policyRoutes'

const parseRulesOf = (rule: object) => parsePolicyRoutes({ route: { LAN: { rule } } })[0].rules

describe('parsePolicyRoutes', () => {
  it('reads both families', () => {
    const policy = {
      route: { LAN: { interface: ['eth1', 'eth2'], description: 'x', rule: { '20': {}, '3': {} } } },
      route6: { LAN: { interface: 'eth1', 'default-log': {} } },
    }
    expect(parsePolicyRoutes(policy)).toMatchObject([
      { family: 'ipv4', name: 'LAN', description: 'x', interfaces: ['eth1', 'eth2'], defaultLog: false, rules: [{ number: '3' }, { number: '20' }] },
      { family: 'ipv6', name: 'LAN', description: '', interfaces: ['eth1'], defaultLog: true, rules: [] },
    ])
    expect(parsePolicyRoutes(null)).toEqual([])
  })
})

describe('policyRouteToOps', () => {
  const ref = policyRouteRef({ family: 'ipv6', name: 'LAN' })
  const path = ['policy', 'route6', 'LAN']

  it('creates a policy, also without any option', () => {
    expect(policyRouteToOps(ref, undefined, blankPolicyRoute())).toEqual([{ op: 'set', path }])
    expect(policyRouteToOps(ref, undefined, { ...blankPolicyRoute(), interfaces: ['eth1'] })).toEqual([
      { op: 'set', path: [...path, 'interface'], value: 'eth1', additive: true },
    ])
  })

  it('changes only what is different', () => {
    const before = { description: 'x', interfaces: ['eth1'], defaultLog: true }
    expect(policyRouteToOps(ref, before, before)).toEqual([])
    expect(policyRouteToOps(ref, before, { ...before, description: '', interfaces: ['eth2'] })).toEqual([
      { op: 'delete', path: [...path, 'description'] },
      { op: 'set', path: [...path, 'interface'], value: 'eth2', additive: true },
      { op: 'delete', path: [...path, 'interface'], value: 'eth1' },
    ])
  })
})

describe('rules of policy routes', () => {
  it('reads and removes the target, without leaving an empty node', () => {
    const raw = { set: { table: '100' }, icmpv6: { type: 'echo-request' }, protocol: 'icmpv6' }
    const values = readRule('ipv6', raw)
    expect(values).toMatchObject({ setTable: '100', setVrf: '', icmpType: 'echo-request' })
    expect(ruleFormToOps(['r'], 'ipv6', raw, { ...values, setTable: '', action: 'drop' })).toEqual([
      { op: 'set', path: ['r', 'action'], value: 'drop' },
      { op: 'delete', path: ['r', 'set'] },
    ])
  })
})

describe('usersOfTable', () => {
  it('finds policy routes and local routes', () => {
    const rule = { '10': { set: { table: '100' } } }
    const policy = { route: { A: { rule }, B: { rule: { '1': { set: { table: '10' } } } } }, route6: { C: { rule } }, 'local-route': { rule } }
    expect(usersOfTable(policy, '100')).toEqual(['IPv4 policy route A', 'IPv6 policy route C', 'IPv4 local route'])
    expect(usersOfTable(undefined, '100')).toEqual([])
  })
})

describe('catchesLocalNetworks', () => {
  const values = (changes: object, destination = {}) => {
    const blank = blankRuleFormValues()
    return { ...blank, setTable: '100', ...changes, destination: { ...blank.destination, ...destination } }
  }

  it('warns only about rules that send everything elsewhere', () => {
    expect(catchesLocalNetworks(values({}), '10', [])).toBe(true)
    expect(catchesLocalNetworks(values({}, { port: '443' }), '10', [])).toBe(true)
    expect(catchesLocalNetworks(values({ setTable: '', setVrf: 'red' }), '10', [])).toBe(true)
    expect(catchesLocalNetworks(values({}, { address: '!192.168.0.0/16' }), '10', [])).toBe(false)
    expect(catchesLocalNetworks(values({}, { networkGroup: '!LOCAL' }), '10', [])).toBe(false)
    expect(catchesLocalNetworks(values({ setTable: 'main' }), '10', [])).toBe(false)
    expect(catchesLocalNetworks(values({ setTable: '', setVrf: 'default' }), '10', [])).toBe(false)
    expect(catchesLocalNetworks(values({ setTable: '', action: 'drop' }), '10', [])).toBe(false)
    expect(catchesLocalNetworks(values({ action: 'drop' }), '10', [])).toBe(false)
    expect(catchesLocalNetworks(values({ action: 'accept' }), '10', [])).toBe(true)
  })

  it('accepts an exception in an earlier rule', () => {
    const exception = { set: { table: 'main' }, destination: { address: '192.168.0.0/16' } }
    expect(catchesLocalNetworks(values({}), '10', parseRulesOf({ '5': exception }))).toBe(false)
    expect(catchesLocalNetworks(values({}), '10', parseRulesOf({ '5': { ...exception, set: {}, action: 'return' } }))).toBe(false)
    expect(catchesLocalNetworks(values({}), '10', parseRulesOf({ '15': exception }))).toBe(true)
    expect(catchesLocalNetworks(values({}), '10', parseRulesOf({ '5': { ...exception, set: { table: '7' }, action: 'accept' } }))).toBe(true)
    expect(catchesLocalNetworks(values({}), '10', parseRulesOf({ '5': { ...exception, disable: {} } }))).toBe(true)
    expect(catchesLocalNetworks(values({}), '10', parseRulesOf({ '5': { set: { table: 'main' } } }))).toBe(true)
  })
})
