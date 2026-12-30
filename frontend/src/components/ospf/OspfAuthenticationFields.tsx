import { Stack } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import type { OspfAuthentication, OspfKey } from '../../lib/ospfForm'
import EntriesField from '../EntriesField'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import TextField from '../TextField'

interface OspfAuthenticationFieldsProps {
  values: OspfAuthentication
  onChange: (values: Partial<OspfAuthentication>) => void
  submitted: boolean
  /** As it was when the form opened. */
  saved?: OspfAuthentication
  /** The path of its `authentication` node. */
  path: string[]
  /** What no method means. */
  empty: string
  hint: string
}

/** The password or the keys of an interface or a virtual link. */
export default function OspfAuthenticationFields({
  values,
  onChange,
  submitted,
  saved,
  path,
  empty,
  hint,
}: OspfAuthenticationFieldsProps) {
  const { authentication, password, keys } = values
  const hasPassword = !!saved?.methods.includes('plaintext-password')

  function keyIdError(id: string, index: number) {
    if (!id.trim()) return submitted && 'Enter a number.'
    if (keys.findIndex((key) => key.id.trim() === id.trim()) !== index) return `Key ${id.trim()} exists already.`
    return numberError(id, 1, 255)
  }

  return (
    <Stack gap="xs">
      <SelectField
        label="Method"
        options={['plaintext-password', 'md5', 'null']}
        empty={empty}
        value={authentication}
        onChange={(method) => onChange({ authentication: method })}
        hint={hint}
      />
      {authentication === 'plaintext-password' && (
        <SecretField
          label="Password"
          required
          value={password}
          onChange={(value) => onChange({ password: value })}
          isSet={hasPassword}
          path={[...path, 'plaintext-password']}
          error={
            secretError(password, 8) ?? (submitted && isMissing(password, hasPassword) && 'Enter a password.')
          }
          hint="Up to 8 characters."
        />
      )}
      {authentication === 'md5' && (
        <EntriesField
          legend="Keys"
          entryName="key"
          entries={keys}
          onChange={(value) => onChange({ keys: value })}
          blank={() => ({ id: nextKeyId(keys), key: undefined })}
          error={submitted && keys.length === 0 && 'Add at least one key.'}
        >
          {(key, updateKey, isNew) => {
            const isSet = !isNew && !!saved?.keys.some((other) => other.id === key.id)
            return (
              <Stack gap="xs">
                <TextField
                  label="Key ID"
                  inputMode="numeric"
                  disabled={!isNew}
                  value={key.id}
                  onChange={(id) => updateKey({ id })}
                  error={keyIdError(key.id, keys.indexOf(key))}
                  hint="The same key needs the same ID on all routers of the link."
                />
                <SecretField
                  label="Key"
                  required
                  value={key.key}
                  onChange={(value) => updateKey({ key: value })}
                  isSet={isSet}
                  path={[...path, 'md5', 'key-id', key.id, 'md5-key']}
                  error={
                    secretError(key.key, 16) ??
                    (submitted && isMissing(key.key, isSet) && 'Enter a key, or remove the entry.')
                  }
                  hint="Up to 16 characters. To change it without an interruption, first add a new key on all routers, then remove the old one."
                />
              </Stack>
            )
          }}
        </EntriesField>
      )}
    </Stack>
  )
}

function secretError(secret: string | null | undefined, maxLength: number) {
  if (secret && (/\s/.test(secret) || secret.length > maxLength)) return `Up to ${maxLength} characters without spaces.`
}

const isMissing = (secret: string | null | undefined, isSet: boolean) => !secret && !isSet

function nextKeyId(keys: OspfKey[]): string {
  let id = 1
  while (keys.some((key) => Number(key.id) === id)) id++
  return String(id)
}
