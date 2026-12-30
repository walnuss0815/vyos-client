import { SimpleGrid } from '@mantine/core'
import { useIsSince } from '../../hooks/useIsSince'
import { isisPasswordError, type IsisAuthentication } from '../../lib/isisForm'
import SecretField from '../SecretField'
import SelectField from '../SelectField'

interface IsisPasswordFieldsProps {
  /** Tells several of them in a form apart, such as " of the area". */
  suffix?: string
  value: IsisAuthentication
  onChange: (value: Partial<IsisAuthentication>) => void
  submitted: boolean
  /** As it was when the form opened. */
  saved?: IsisAuthentication
  /** The path of the node with the password. */
  path: string[]
  hint: string
  /** Whether this is `domain-password`, for which not all versions accept MD5. */
  isDomain?: boolean
  error?: string
}

/** The password of an interface, an area or a domain. */
export default function IsisPasswordFields({
  suffix = '',
  value,
  onChange,
  submitted,
  saved,
  path,
  hint,
  isDomain,
  error,
}: IsisPasswordFieldsProps) {
  const { authentication, password } = value
  const isSet = !!saved?.methods.includes(authentication)
  const acceptsMd5 = useIsSince(2026, 4) || !isDomain

  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <SelectField
        label={`Protection${suffix}`}
        options={['md5', 'plaintext-password']}
        labels={{ md5: 'Password, sent as MD5', 'plaintext-password': 'Password, not encrypted' }}
        empty="None"
        value={authentication}
        onChange={(method) => onChange({ authentication: method, password: undefined })}
        hint={hint}
        error={error}
        description={authentication === 'md5' && !acceptsMd5 && 'This version of VyOS rejects the commit with MD5 here.'}
        inputWrapperOrder={['label', 'input', 'description', 'error']}
      />
      {authentication && (
        <SecretField
          key={authentication}
          label={`Password${suffix}`}
          required
          value={password}
          onChange={(password) => onChange({ password })}
          isSet={isSet}
          path={[...path, authentication]}
          error={isisPasswordError(password) ?? (submitted && !password && !isSet && 'Enter a password.')}
        />
      )}
    </SimpleGrid>
  )
}
