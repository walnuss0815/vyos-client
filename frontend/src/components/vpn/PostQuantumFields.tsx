import { Anchor, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { SharedKey } from '../../lib/vpnCryptoForm'
import type { PartialForm } from '../../lib/formFields'
import CheckField from '../CheckField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'

interface PostQuantumValues {
  ppkId: string
  ppkRequired: boolean
}

interface PostQuantumFieldsProps {
  form: PartialForm<PostQuantumValues>
  /** The keys that will exist after the commit. */
  ppks: SharedKey[]
  error?: string | false
}

/** The post-quantum key that a peer or connection uses. The keys themselves are
 * under IPsec Crypto Groups. */
export default function PostQuantumFields({ form, ppks, error }: PostQuantumFieldsProps) {
  const { ppkId, ppkRequired } = form.values
  const inUse = ppkId !== '' || ppkRequired

  return (
    <OptionalFieldset legend="Post-quantum key" empty={!inUse}>
      <Stack gap="xs">
        <SuggestField
          label="Key ID"
          placeholder="none"
          suggestions={[...new Set(ppks.flatMap((key) => key.ids))]}
          value={ppkId}
          onChange={(id) => form.update('ppkId', id)}
          error={inUse && error}
          hint="One of the IDs of a post-quantum key. Older versions of VyOS don't have this option."
        />
        <CheckField
          label="Required"
          value={ppkRequired}
          onChange={(required) => form.update('ppkRequired', required)}
          hint="Without the key on the other side, there is no connection."
        />
        <Text size="xs" c="dimmed">
          Add the keys under{' '}
          <Anchor component={Link} to="/vpn/ipsec-crypto" inherit>
            IPsec Crypto Groups
          </Anchor>
          .
        </Text>
      </Stack>
    </OptionalFieldset>
  )
}

interface ChildFieldProps {
  value: string
  onChange: (value: string) => void
  error?: string | false
}

export function ChildlessField(props: ChildFieldProps) {
  return (
    <SelectField
      label="Childless IKE"
      options={['allow', 'prefer', 'force', 'never']}
      empty="Not set"
      {...props}
      hint="Connects first and sets up the tunnels afterwards. Recommended with a post-quantum key. Older versions of VyOS don't have this option."
    />
  )
}

/** What happens if someone connects who already is. */
export function SecondSessionField({ hint, ...props }: ChildFieldProps & { hint?: string }) {
  return (
    <SelectField
      label="Second session"
      options={['never', 'keep', 'replace']}
      empty="Not set"
      {...props}
      hint={`If someone connects who already is: never allows any number of sessions, keep rejects the new one, and replace ends the old one.${hint ? ` ${hint}` : ''}`}
    />
  )
}
