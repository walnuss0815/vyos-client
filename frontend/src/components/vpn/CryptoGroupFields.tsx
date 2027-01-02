import type { EspGroup, IkeGroup } from '../../lib/vpnCryptoForm'
import { missingError } from '../../lib/formFields'
import SelectField from '../SelectField'

interface FieldProps {
  value: string
  onChange: (value: string) => void
  error?: string | false
}

/** `groups` are those that will exist after the commit. */
export function IkeGroupField({ groups, error, ...props }: FieldProps & { groups: IkeGroup[] }) {
  const names = groups.map((group) => group.name)
  return (
    <SelectField
      label="IKE group"
      required
      options={names}
      empty={names.length > 0 ? 'Choose a group' : 'No group yet'}
      {...props}
      error={error || missingError(props.value, names, 'IKE group')}
      hint="How the two sides find a common key. Add groups under IPsec Crypto Groups."
    />
  )
}

interface EspGroupFieldProps extends FieldProps {
  groups: EspGroup[]
  label?: string
  /** What no group means. */
  empty?: string
  required?: boolean
  hint?: string
}

export function EspGroupField({
  groups,
  label = 'ESP group',
  empty,
  error,
  hint = 'How the traffic in the tunnel is encrypted. Add groups under IPsec Crypto Groups.',
  ...props
}: EspGroupFieldProps) {
  const names = groups.map((group) => group.name)
  return (
    <SelectField
      label={label}
      options={names}
      empty={empty ?? (names.length > 0 ? 'Choose a group' : 'No group yet')}
      {...props}
      error={error || missingError(props.value, names, 'ESP group')}
      hint={hint}
    />
  )
}
