import { Alert, Stack } from '@mantine/core'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { nextKeyId } from '../../lib/authenticationKeys'
import { numberError } from '../../lib/fieldChecks'
import { changesOspfPassword, type OspfAuthentication } from '../../lib/ospfForm'
import { settingsLossWarning } from '../../lib/routingNeighborState'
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
  /** Where the neighbors are that a change would lose, if there can be any. */
  neighborsOn?: string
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
  neighborsOn,
  path,
  empty,
  hint,
}: OspfAuthenticationFieldsProps) {
  const { authentication, password, keys } = values
  const hasNull = useRouterOptions().has([...path, 'null'])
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
        options={['plaintext-password', 'md5', ...(hasNull ? ['null'] : [])]}
        empty={empty}
        value={authentication}
        onChange={(method) => onChange({ authentication: method })}
        hint={hint + (hasNull ? ' Null switches it off here.' : '')}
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
                  locked={!isNew}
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
                  hint="Up to 16 characters. The router signs with the newest key at once: to change it without an interruption, add the new one on all routers within the dead interval, then remove the old one."
                />
              </Stack>
            )
          }}
        </EntriesField>
      )}
      {saved && neighborsOn && changesOspfPassword(saved, values) && (
        <Alert color="red" py="xs">
          {settingsLossWarning(neighborsOn)}
        </Alert>
      )}
    </Stack>
  )
}

function secretError(secret: string | null | undefined, maxLength: number) {
  if (secret && (/\s/.test(secret) || secret.length > maxLength)) return `Up to ${maxLength} characters without spaces.`
}

const isMissing = (secret: string | null | undefined, isSet: boolean) => !secret && !isSet
