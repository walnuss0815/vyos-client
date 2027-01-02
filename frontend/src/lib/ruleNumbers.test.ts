import { expect, it } from 'vitest'
import { nextRuleNumber, ruleNumberError } from './ruleNumbers'

it.each([
  [[], '10'],
  [['10', '30'], '40'],
  [['25', '7'], '30'],
])('suggests the number after %j', (numbers, next) => {
  expect(nextRuleNumber(numbers.map((number) => ({ number })))).toBe(next)
})

it.each([
  ['20', undefined],
  ['999999', undefined],
  ['', 'Enter a number from 1 to 999999.'],
  ['0', 'Enter a number from 1 to 999999.'],
  ['1000000', 'Enter a number from 1 to 999999.'],
  ['1a', 'Enter a number from 1 to 999999.'],
  ['10', 'Rule 10 already exists. Enter another one.'],
  ['30', 'Commit the deletion of rule 30 before you use the number again.'],
])('checks the number "%s"', (number, error) => {
  expect(ruleNumberError(number, [{ number: '10' }, { number: '30', queued: 'deleted' }])).toBe(error)
})

it('checks against another maximum', () => {
  expect(ruleNumberError('32765', [], 32765)).toBeUndefined()
  expect(ruleNumberError('32766', [], 32765)).toBe('Enter a number from 1 to 32765.')
})
