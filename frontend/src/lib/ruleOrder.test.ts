import { beforeEach, describe, expect, it } from 'vitest'
import { queueChanges, usePendingChangesStore } from '../store/pendingChanges'
import { applyChanges, applyOp, get } from './queuedRows'
import { isRuleMoveQueued, moveRuleOps, newRuleNumbers, renumberOps, subtreeToSetOps } from './ruleOrder'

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

describe('moving', () => {
  beforeEach(() => usePendingChangesStore.getState().clear())

  const rulesWith = (numbers: number[]) =>
    // One of them has no options at all.
    numbers.map((number) => ({ number: String(number), raw: number === 11 ? {} : { description: `was ${number}`, log: {} } }))
  const treeOf = (rules: { number: string; raw: unknown }[]) =>
    PATH.reduceRight<unknown>((node, key) => ({ [key]: node }), Object.fromEntries(rules.map(({ number, raw }) => [number, raw])))

  it.each([
    ['dense', [1, 2, 3, 4, 5, 6]],
    ['without room in places', [1, 10, 11, 12, 30, 31]],
    ['at the end of the range', [999990, 999996, 999997, 999998, 999999]],
  ])('gives exactly the order that the user sees, %s', (_, numbers) => {
    const rules = rulesWith(numbers)
    for (let from = 0; from < rules.length; from++) {
      for (let to = 0; to < rules.length; to++) {
        if (from === to) continue
        usePendingChangesStore.getState().clear()
        queueChanges(moveRuleOps(PATH, rules, from, to), { kind: 'changed', text: '' })
        const { changes } = usePendingChangesStore.getState()
        const after = get(applyChanges(treeOf(rules), changes), PATH) as Record<string, unknown>
        const order = rules.filter((_, i) => i !== from)
        order.splice(to, 0, rules[from])
        // Objects sort their keys by number.
        expect(Object.values(after)).toEqual(order.map(({ raw }) => raw))
        expect(isRuleMoveQueued(PATH, changes)).toBe(true)

        const touched = new Set(changes.map(({ op }) => Number(op.path[PATH.length] ?? op.value)))
        const between = numbers.slice(Math.min(from, to), Math.max(from, to) + 1)
        const others = numbers.filter((number) => !between.includes(number))
        expect(others.filter((number) => touched.has(number))).toEqual([])
      }
    }
  })

  it('only writes two rules to swap neighbors in a long list', () => {
    const rules = rulesWith(Array.from({ length: 2000 }, (_, i) => i + 1))
    expect(moveRuleOps(PATH, rules, 1000, 1001)).toEqual([
      { op: 'delete', path: [...PATH, '1002'] },
      { op: 'delete', path: [...PATH, '1001'] },
      ...subtreeToSetOps([...PATH, '1001'], rules[1001].raw),
      ...subtreeToSetOps([...PATH, '1002'], rules[1000].raw),
    ])
  })
})
