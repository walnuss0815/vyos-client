import type { PendingChange } from '../store/pendingChanges'
import { isRecord } from './configTree'
import { groupOf, startsWith, type Queued } from './queuedRows'
import type { ConfigOp } from './vyosApi'

// Moving numbered rules. VyOS checks them by number and can't move them, so a
// moved rule is deleted and set again with another number.

/** The highest number of a firewall or NAT rule. */
export const MAX_RULE_NUMBER = 999999

export interface NumberedRule {
  number: string
  /** Everything below the rule's node. */
  raw: unknown
}

/** A rule and the number it gets. */
export interface NewRuleNumber {
  rule: NumberedRule
  number: string
}

/** A number between those of the new neighbors, so that only the moved rule
 * changes, or undefined if there is no room. */
function numberBetween(prev: number | undefined, next: number | undefined, max: number): number | undefined {
  if (prev === undefined && next === undefined) return undefined
  if (prev === undefined) {
    // Moving to the very front: needs an integer in [1, next).
    if (next === undefined || next <= 1) return undefined
    return Math.floor(next / 2)
  }
  if (next === undefined) {
    // Moving to the very back.
    return prev + 10 <= max ? prev + 10 : numberBetween(prev, max + 1, max)
  }
  if (next - prev <= 1) return undefined
  return prev + Math.floor((next - prev) / 2)
}

/** What to queue to move the rule at index `from` of `rules`, which are in
 * the order of their numbers, to index `to`. If there is no free number, it and
 * the rules that it passes share out the numbers that they already have. `path` is that of the rules, without a number. */
export function moveRuleOps(
  path: string[],
  rules: readonly NumberedRule[],
  from: number,
  to: number,
  max = MAX_RULE_NUMBER,
): ConfigOp[] {
  if (from === to || !rules[from] || !rules[to]) return []

  const reordered = rules.filter((_, index) => index !== from)
  reordered.splice(to, 0, rules[from])
  const numberAt = (index: number) => (reordered[index] ? Number(reordered[index].number) : undefined)
  const free = numberBetween(numberAt(to - 1), numberAt(to + 1), max)

  const changes =
    free !== undefined
      ? [{ rule: rules[from], number: String(free) }]
      : rules
          .map(({ number }, i) => ({ rule: reordered[i], number }))
          .slice(Math.min(from, to), Math.max(from, to) + 1)
  return renumberOps(path, changes)
}

/** The rules that don't have the right number yet, if the first of `rules` gets
 * the number `start` and each other one `step` more than the one before. */
export function newRuleNumbers(rules: readonly NumberedRule[], start: number, step: number): NewRuleNumber[] {
  return rules
    .map((rule, i) => ({ rule, number: String(start + i * step) }))
    .filter(({ rule, number }) => rule.number !== number)
}

/** What to queue to give rules other numbers. `path` is that of the rules,
 * without a number. */
export function renumberOps(path: string[], changes: NewRuleNumber[]): ConfigOp[] {
  return [
    // First, because a new number can be the old one of another rule.
    ...changes.map(({ rule }): ConfigOp => ({ op: 'delete', path: [...path, rule.number] })),
    ...changes.flatMap(({ rule, number }): ConfigOp[] =>
      // A `set` without a value would take back the deletion of the rule that
      // had this number, see withChanges in store/pendingChanges.ts.
      isRecord(rule.raw) && Object.keys(rule.raw).length === 0
        ? [{ op: 'set', path, value: number }]
        : subtreeToSetOps([...path, number], rule.raw),
    ),
  ]
}

/** The rows of a list with a queued move or new numbers, which would
 * otherwise look like deleted and new rules. */
export const renumberedRows = <T>(rows: Queued<T>[]): Queued<T>[] =>
  rows
    .filter((row) => row.queued !== 'deleted')
    .map((row): Queued<T> => (row.queued ? { ...row, queued: 'changed' } : row))

/** Whether a move or new numbers are queued for the rules at `path`. VyOS can't
 * do that itself, so it is the only thing a user does that deletes a rule and
 * sets another one at once. */
export function isRuleMoveQueued(path: string[], changes: PendingChange[]): boolean {
  const numberOf = ({ op }: PendingChange) => op.path[path.length] ?? op.value
  const ofRules = changes.filter((change) => startsWith(change.op.path, path))
  return ofRules.some(
    (deletion) =>
      deletion.op.op === 'delete' &&
      deletion.op.path.length === path.length + 1 &&
      ofRules.some(
        (change) =>
          change.op.op === 'set' && groupOf(change) === groupOf(deletion) && numberOf(change) !== numberOf(deletion),
      ),
  )
}

/** Replays a VyOS JSON subtree as one `set` op per leaf: a string is a
 * leaf value, an array is a multi-value leaf, and `{}` is a flag node
 * (set with no value). Tag nodes are just nested objects. */
export function subtreeToSetOps(path: string[], raw: unknown): ConfigOp[] {
  if (Array.isArray(raw)) return raw.map((v): ConfigOp => ({ op: 'set', path, value: String(v), additive: true }))
  if (typeof raw !== 'object' || raw === null) return [{ op: 'set', path, value: String(raw) }]
  const entries = Object.entries(raw)
  if (entries.length === 0) return [{ op: 'set', path }]
  return entries.flatMap(([key, value]) => subtreeToSetOps([...path, key], value))
}
