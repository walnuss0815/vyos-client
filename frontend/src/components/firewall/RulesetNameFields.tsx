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
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** The custom rulesets of both families for the traffic between two zones. */
export default function RulesetNameFields({ values, onChange, error, label, hint, hidden }: RulesetNameFieldsProps) {
  const labelOf = (family: string) => (label ? `${label} ${family} ruleset` : `${family} ruleset`)
  const names = { ipv4: useRulesetNames('ipv4'), ipv6: useRulesetNames('ipv6') }
  if (hidden) return null
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <SuggestField
        label={labelOf('IPv4')}
        placeholder="none"
        suggestions={names.ipv4}
        value={values.name}
        onChange={(name) => onChange({ name })}
        error={error}
        hint={hint}
      />
      <SuggestField
        label={labelOf('IPv6')}
        placeholder="none"
        suggestions={names.ipv6}
        value={values.ipv6Name}
        onChange={(ipv6Name) => onChange({ ipv6Name })}
      />
    </SimpleGrid>
  )
}
