import type { FirewallRuleset } from '../../lib/firewallTypes'
import SelectField from '../SelectField'

interface DefaultActionFieldProps {
  kind: FirewallRuleset['kind']
  value: string
  onChange: (value: string) => void
}

export default function DefaultActionField({ kind, value, onChange }: DefaultActionFieldProps) {
  const isBase = kind === 'base'
  return (
    <SelectField
      label="Default action"
      options={isBase ? ['accept', 'drop'] : ['accept', 'drop', 'reject', 'return']}
      empty={`Default (${isBase ? 'accept' : 'drop'})`}
      value={value}
      onChange={onChange}
      hint={
        isBase
          ? 'What happens to traffic that no rule matches.'
          : 'What happens to traffic that no rule matches. return goes back to the ruleset that jumped here and continues there.'
      }
    />
  )
}
