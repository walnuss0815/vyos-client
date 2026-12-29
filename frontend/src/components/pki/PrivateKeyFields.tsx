import { Checkbox, Stack } from '@mantine/core'
import { privateKeyError, type PrivateKeyValues } from '../../lib/pem'
import SecretField from '../SecretField'

interface PrivateKeyFieldsProps {
  values: PrivateKeyValues
  onChange: (values: Partial<PrivateKeyValues>) => void
  isSet: boolean
  /** The full config path of the key. */
  path: string[]
  /** What is wrong with the key. */
  check?: (values: PrivateKeyValues) => string | undefined
}

/** The private key of a CA, a certificate or a key pair. */
export default function PrivateKeyFields({
  values,
  onChange,
  isSet,
  path,
  check = privateKeyError,
}: PrivateKeyFieldsProps) {
  return (
    <Stack gap="xs">
      <SecretField
        label="Private key"
        placeholder="none"
        value={values.privateKey}
        onChange={(privateKey) => onChange({ privateKey })}
        isSet={isSet}
        path={path}
        error={check(values)}
        hint="Paste the whole text of the key file. The BEGIN and END lines can stay."
      />
      <Checkbox
        label="The key is protected with a password"
        checked={values.passwordProtected}
        onChange={(e) => onChange({ passwordProtected: e.target.checked })}
      />
    </Stack>
  )
}
