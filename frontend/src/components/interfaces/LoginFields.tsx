import { SimpleGrid } from '@mantine/core'
import { loginErrors, type LoginValues } from '../../lib/pppoeForm'
import SecretField from '../SecretField'
import TextField from '../TextField'

interface LoginFieldsProps {
  values: LoginValues
  update: (changed: Partial<LoginValues>) => void
  submitted: boolean
  /** The config path of the interface. */
  path: string[]
  usernameHint: string
}

/** User name and password of a connection that dials up. */
export default function LoginFields({ values, update, submitted, path, usernameHint }: LoginFieldsProps) {
  const { username, password, isSet } = values
  const login = submitted ? loginErrors(values) : {}
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="User name"
        value={username}
        onChange={(username) => update({ username })}
        error={/^\p{ASCII}{0,128}$/u.test(username) ? login.username : 'Use at most 128 characters without accents.'}
        hint={usernameHint}
      />
      <SecretField
        label="Password"
        value={password}
        onChange={(password) => update({ password })}
        isSet={isSet.password}
        path={[...path, 'authentication', 'password']}
        error={/^[ -~]{0,512}$/.test(password ?? '') ? login.password : 'Use at most 512 characters without accents.'}
      />
    </SimpleGrid>
  )
}
