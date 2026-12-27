import { SimpleGrid } from '@mantine/core'
import { useRulesetNames } from '../../hooks/useRulesetNames'
import type { RulesetNames } from '../../lib/firewallTypes'
import SuggestField from '../SuggestField'

interface RulesetNameFieldsProps {
  values: RulesetNames
  onChange: (values: Partial<RulesetNames>) => void
  error?: string | false
}

/** The custom rulesets of both families for the traffic between two zones. */
export default function RulesetNameFields({ values, onChange, error }: RulesetNameFieldsProps) {
  return (
    <SimpleGrid cols={2} spacing="xs">
      <SuggestField
        label="IPv4 ruleset"
        placeholder="none"
        suggestions={useRulesetNames('ipv4')}
        value={values.name}
        onChange={(name) => onChange({ name })}
        error={error}
      />
      <SuggestField
        label="IPv6 ruleset"
        placeholder="none"
        suggestions={useRulesetNames('ipv6')}
        value={values.ipv6Name}
        onChange={(ipv6Name) => onChange({ ipv6Name })}
      />
    </SimpleGrid>
  )
}
