import { describe, expect, it } from 'vitest'
import { applyOp, get } from './queuedRows'
import { newRuleNumbers, renumberOps } from './ruleOrder'

const PATH = ['firewall', 'ipv4', 'forward', 'filter', 'rule']

const RULES: Record<string, unknown> = {
  '5': { action: 'accept', description: '', state: ['established', 'related'], gre: { flags: { key: { unset: {} } } } },
  '10': { action: 'drop', 'not-in-any-form': { deep: { leaf: 'x' } }, disable: {} },
  '11': { action: 'jump', 'jump-target': 'CHAIN' },
  '40': { action: 'accept', 'packet-length': ['64', '100-200'] },
}
const rules = Object.entries(RULES).map(([number, raw]) => ({ number, raw }))

/** The rules after the ops, as on the router. */
function after(start: number, step: number) {
  const tree = { firewall: { ipv4: { forward: { filter: { 'default-action': 'drop', rule: RULES } } } } }
  const ops = renumberOps(PATH, newRuleNumbers(rules, start, step))
  const result = ops.reduce(applyOp, tree as unknown)
  expect(get(result, PATH.slice(0, -1))).toHaveProperty('default-action', 'drop')
  return get(result, PATH) as Record<string, unknown>
}

describe('renumbering', () => {
  it.each([
    ['into a number that another rule still has', 10, 10, ['10', '20', '30', '40']],
    ['down', 1, 1, ['1', '2', '3', '4']],
    ['up', 11, 1, ['11', '12', '13', '14']],
  ])('keeps all options and the order, %s', (_, start, step, numbers) => {
    const result = after(start, step)
    expect(Object.keys(result)).toEqual(numbers)
    expect(Object.values(result)).toEqual(Object.values(RULES))
  })

  it('leaves rules alone that have the right number', () => {
    expect(newRuleNumbers(rules, 10, 10).map(({ rule, number }) => [rule.number, number])).toEqual([
      ['5', '10'],
      ['10', '20'],
      ['11', '30'],
    ])
    const right = [10, 20, 30].map((number) => ({ number: String(number), raw: { action: 'accept' } }))
    expect(renumberOps(PATH, newRuleNumbers(right, 10, 10))).toEqual([])
  })
})
