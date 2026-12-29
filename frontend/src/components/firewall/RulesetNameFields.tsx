import { SimpleGrid } from '@mantine/core'
import { useRulesetNames } from '../../hooks/useRulesetNames'
import type { RulesetNames } from '../../lib/firewallTypes'
import SuggestField from '../SuggestField'

interface RulesetNameFieldsProps {
  values: RulesetNames
  onChange: (values: Partial<RulesetNames>) => void
  error?: string | false
  /** What tells the fields from others of the same form, such as "Default". */
  label?: string
  hint?: string
}

/** The custom rulesets of both families for the traffic between two zones. */
export default function RulesetNameFields({ values, onChange, error, label, hint }: RulesetNameFieldsProps) {
  const labelOf = (family: string) => (label ? `${label} ${family} ruleset` : `${family} ruleset`)
  return (
    <SimpleGrid cols={2} spacing="xs">
      <SuggestField
        label={labelOf('IPv4')}
        placeholder="none"
        suggestions={useRulesetNames('ipv4')}
        value={values.name}
        onChange={(name) => onChange({ name })}
        error={error}
        hint={hint}
      />
      <SuggestField
        label={labelOf('IPv6')}
        placeholder="none"
        suggestions={useRulesetNames('ipv6')}
        value={values.ipv6Name}
        onChange={(ipv6Name) => onChange({ ipv6Name })}
      />
    </SimpleGrid>
  )
}
