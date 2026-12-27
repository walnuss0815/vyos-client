import { fieldOps, readFields, type FieldPaths } from './configOps'
import { ipv4Error, ipv6Error, numberError } from './fieldChecks'
import { policyPath, policyRulePath, type PolicyEntry, type PolicyNode, type PolicyRule } from './policyParse'
import type { ConfigOp } from './vyosApi'

/** What to queue for the list or route map itself, without its rules. */
export function policyEntryToOps(
  node: PolicyNode,
  name: string,
  before: PolicyEntry | undefined,
  description: string,
): ConfigOp[] {
  const path = policyPath(node, name)
  const ops = fieldOps(path, { description: before?.description ?? '' }, { description }, {
    description: ['description'],
  })
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

/** A rule of a prefix list, or of a list that compares with an expression. */
export interface PolicyListRuleValues {
  action: string
  description: string
  prefix: string
  ge: string
  le: string
  regex: string
}

export const blankPolicyListRule = (): PolicyListRuleValues => ({
  action: '',
  description: '',
  prefix: '',
  ge: '',
  le: '',
  regex: '',
})

const RULE_PATHS: FieldPaths<PolicyListRuleValues> = {
  action: ['action'],
  description: ['description'],
  prefix: ['prefix'],
  ge: ['ge'],
  le: ['le'],
  regex: ['regex'],
}

export const parsePolicyListRule = (rule: unknown) => readFields(rule, blankPolicyListRule(), RULE_PATHS)

export function policyListRuleToOps(
  node: PolicyNode,
  rule: PolicyRule,
  before: PolicyListRuleValues | undefined,
  after: PolicyListRuleValues,
): ConfigOp[] {
  return fieldOps(policyRulePath(node, rule), before ?? blankPolicyListRule(), after, RULE_PATHS)
}

export function prefixError(input: string, ipv6: boolean): string | undefined {
  const value = input.trim()
  if (value && !value.includes('/')) return `Enter a prefix like ${ipv6 ? '2001:db8::/32' : '192.0.2.0/24'}.`
  return ipv6 ? ipv6Error(value) : ipv4Error(value)
}

/** The shortest or longest length to match. It can't be below the length of
 * the prefix itself. */
export function prefixLengthError(input: string, prefix: string, ipv6: boolean): string | undefined {
  const own = prefixError(prefix, ipv6) ? 0 : Number(prefix.split('/')[1] ?? 0)
  return numberError(input, own, ipv6 ? 128 : 32)
}

export function largeCommunityError(input: string): string | undefined {
  const value = input.trim()
  if (value === '' || (value.split(':').length >= 3 && /^[\d.+*?^$()[\]{}|\\:_ -]+$/.test(value))) return
  return 'Enter three parts like 64512:1:1, or an expression for them.'
}
