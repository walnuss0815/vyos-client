import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useRulesetNames } from '../../hooks/useRulesetNames'
import { descriptionError } from '../../lib/fieldChecks'
import type { RulesetRef } from '../../lib/firewallParse'
import { hasDefaultLog, hasDisableConntrack, type RulesetSettings } from '../../lib/firewallRulesetForm'
import { fieldOf, type FormState } from '../../lib/formFields'
import CheckField from '../CheckField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

interface RulesetFieldsProps extends FormState<RulesetSettings> {
  /** Without its name while there is none. */
  rulesetRef: RulesetRef
  /** Whether the ruleset sees traffic of the router itself. */
  guardsRouter?: boolean
}

/** The settings of a ruleset besides its rules. */
export default function RulesetFields({ rulesetRef, guardsRouter, ...form }: RulesetFieldsProps) {
  const { kind, family, id } = rulesetRef
  const { values, submitted } = form
  const field = fieldOf(form)
  const isCustom = kind === 'custom'
  const target = values.defaultJumpTarget.trim()
  const targets = useRulesetNames(family).filter((name) => name !== id)

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Default action"
          options={isCustom ? ['accept', 'drop', 'reject', 'return', 'continue', 'jump'] : ['accept', 'drop']}
          empty={`Default (${isCustom ? 'drop' : 'accept'})`}
          {...field('defaultAction')}
          hint={[
            'What happens to traffic that no rule matches.',
            isCustom &&
              'return and continue go back to where the ruleset was used and go on there, jump goes on with another ruleset.',
            kind === 'raw' && 'accept hands it to the other rulesets.',
            family === 'bridge' && 'drop also discards ARP, without which devices can\'t find each other: accept that in a rule.',
            family === 'bridge' &&
              isCustom &&
              'reject is only possible for traffic from input and prerouting.',
          ]
            .filter(Boolean)
            .join(' ')}
        />
        {values.defaultAction === 'jump' && (
          <SuggestField
            label="Default jump target"
            required
            suggestions={targets}
            {...field('defaultJumpTarget')}
            error={
              (submitted && !target && 'Enter a ruleset.') || (target !== '' && target === id && 'Choose another ruleset.')
            }
          />
        )}
        <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />
      </SimpleGrid>
      {hasDefaultLog(rulesetRef) && (
        <CheckField
          label="Log the default action"
          {...field('defaultLog')}
          hint="Writes a line to the firewall log for each packet that no rule matches."
        />
      )}
      {hasDisableConntrack(rulesetRef) && (
        <CheckField
          label="Don't track connections"
          {...field('disableConntrack')}
          hint="Saves work with very many connections. Rules can't match a connection state then, and NAT doesn't work for this traffic. VyOS 2025.11 does not have this yet."
        />
      )}
      {values.disableConntrack && guardsRouter && (
        <Alert color="yellow" py="xs">
          Connection states no longer match for traffic of the router itself, neither in the rulesets it jumps to nor in
          Global Options. If you rely on them to let the answers through, you lose access, including this app. Use Safe
          apply for the commit.
        </Alert>
      )}
    </Stack>
  )
}
