import type { Queued } from './queuedRows'

type Rules = Queued<{ number: string }>[]

/** The next multiple of 10 after the last rule, which leaves room to put
 * rules in between. */
export function nextRuleNumber(rules: Rules): string {
  const last = rules.reduce((max, rule) => Math.max(max, Number(rule.number)), 0)
  return String((Math.floor(last / 10) + 1) * 10)
}

/** What is wrong with the number of a new rule, if anything. */
export function ruleNumberError(input: string, rules: Rules, max = 999999): string | undefined {
  const number = input.trim()
  if (!/^[1-9]\d*$/.test(number) || Number(number) > max) return `Enter a number from 1 to ${max}.`
  const existing = rules.find((rule) => rule.number === number)
  if (existing?.queued === 'deleted') return `Commit the deletion of rule ${number} before you use the number again.`
  if (existing) return `Rule ${number} already exists. Enter another one.`
}
