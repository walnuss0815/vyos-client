import { Alert, Button, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState, type Ref } from 'react'
import type { RuleLock } from '../hooks/useRuleLock'
import { asString, child } from '../lib/configTree'
import { numberError } from '../lib/fieldChecks'
import { MASK_PLACEHOLDER } from '../lib/masking'
import { MAX_RULE_NUMBER, newRuleNumbers, renumberOps, type NewRuleNumber } from '../lib/ruleOrder'
import { queueChanges } from '../store/pendingChanges'
import CheckField from './CheckField'
import type { Column } from './DataTable'
import FilteredTable from './FilteredTable'
import FormDrawer from './FormDrawer'
import TextField from './TextField'

/** 200 rules took 71 s on a busy router, and the app waits 55 s for a commit. */
const SLOW_COMMIT = 100
const SLOW_COMMIT_NOTE =
  "The commit can take longer than the app waits for it. VyOS still goes on. If the app then says that VyOS did not answer in time, discard the queued changes instead of committing them again: the page shows the new numbers once VyOS is done. Don't reload the page until then."

interface RenumberRulesProps {
  lock: RuleLock
  /** Such as "source NAT rules". */
  rules: string
  label?: string
  /** What can go wrong, to be confirmed. */
  warning?: string
  /** See FormDrawer. */
  danger?: boolean
}

/** The button that gives the rules of a list new numbers in the same order. */
export function RenumberButton({ label = 'Renumber rules', ...props }: RenumberRulesProps) {
  const [open, setOpen] = useState(false)
  const { rules, canMove } = props.lock
  if (rules.length === 0) return null
  return (
    <>
      <Button
        variant="default"
        onClick={canMove ? () => setOpen(true) : undefined}
        // Unlike `disabled`, this keeps the focus on the button.
        data-disabled={!canMove || undefined}
        aria-disabled={!canMove || undefined}
      >
        {label}
      </Button>
      {open && <RenumberForm {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

interface RuleLockNoticeProps {
  lock: RuleLock
  /** What the list offers besides adding, editing and deleting. */
  offers?: ('move' | 'renumber')[]
  ref?: Ref<HTMLDivElement>
}

const orList = (words: string[]) => [words.slice(0, -1).join(', '), ...words.slice(-1)].filter(Boolean).join(' or ')

/** Says why the rules can't be changed or renumbered at the moment. */
export function RuleLockNotice({ lock, offers = ['renumber'], ref }: RuleLockNoticeProps) {
  if (lock.moved) {
    return (
      <Alert ref={ref} tabIndex={-1} color="yellow" mb="xs" py="xs">
        The rules have new numbers. Commit or discard that before you {orList(['add', 'edit', 'delete', ...offers])}{' '}
        rules. Comments that were added to them on the command line get lost.
        {lock.rewritten >= SLOW_COMMIT && ` ${SLOW_COMMIT_NOTE}`}
      </Alert>
    )
  }
  if (lock.lockReason) {
    return (
      <Text size="xs" c="dimmed" mb="xs">
        {lock.lockReason}
      </Text>
    )
  }
  if (!lock.isEdited || lock.rules.length === 0 || offers.length === 0) return null
  return (
    <Text size="xs" c="dimmed" mb="xs">
      Commit or discard the queued rule changes before you {orList(offers)} rules.
    </Text>
  )
}

const columns: Column<NewRuleNumber>[] = [
  { label: 'Now', render: ({ rule }) => rule.number, mono: true, fixed: true },
  { label: 'New', render: ({ number }) => number, mono: true, fixed: true },
  { label: 'Description', render: ({ rule }) => asString(child(rule.raw, 'description')) },
]

function RenumberForm({ lock: { path, rules }, rules: target, warning, danger, onClose }: RenumberRulesProps & { onClose: () => void }) {
  const [start, setStart] = useState('10')
  const [step, setStep] = useState('10')
  const [confirmed, setConfirmed] = useState(false)

  const check = (input: string) => numberError(input.trim() || '0', 1, MAX_RULE_NUMBER)
  const last = Number(start) + (rules.length - 1) * Number(step)
  const isValid = !check(start) && !check(step) && last <= MAX_RULE_NUMBER
  const changes = isValid ? newRuleNumbers(rules, Number(start), Number(step)) : []
  const hidden = changes.find((change) =>
    renumberOps(path, [change]).some((op) => op.value?.includes(MASK_PLACEHOLDER)),
  )

  function stepError() {
    if (check(step) || check(start)) return check(step)
    if (!isValid) return `The last rule would get the number ${last}. The highest possible is ${MAX_RULE_NUMBER}.`
    if (hidden) {
      return `Rule ${hidden.rule.number} has a hidden value, such as a key, that would have to be written again. Renumber the rules on the command line, or choose numbers that leave this rule as it is.`
    }
  }

  return (
    <FormDrawer
      title={`Renumber ${target}`}
      dirty={false}
      numbered
      warning={changes.length > 0 && warning}
      danger={danger}
      onSubmit={() => queueChanges(renumberOps(path, changes), { kind: 'changed', text: `new numbers for the ${target}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <Text size="sm">
            The order stays the same. Logs show the new numbers after the commit. Comments that were added to these rules
            on the command line get lost, descriptions don't.
          </Text>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="First number"
              inputMode="numeric"
              data-autofocus
              value={start}
              onChange={setStart}
              error={check(start)}
            />
            <TextField label="Step" inputMode="numeric" value={step} onChange={setStep} error={stepError()} />
          </SimpleGrid>
          {isValid && (
            <FilteredTable
              rows={changes}
              rowKey={({ rule }) => rule.number}
              columns={columns}
              filterBy={({ rule, number }) => [rule.number, number, asString(child(rule.raw, 'description')) ?? '']}
              filterPlaceholder="Part of a number or description"
              empty="All rules already have these numbers."
            />
          )}
          {changes.length >= SLOW_COMMIT && (
            <Alert color="yellow" py="xs">
              {SLOW_COMMIT_NOTE}
            </Alert>
          )}
          {changes.length > 0 && warning && (
            <CheckField
              label="Renumber the rules anyway"
              value={confirmed}
              onChange={setConfirmed}
              error={submitted && !confirmed ? 'Confirm this first.' : undefined}
            />
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}
