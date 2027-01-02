import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { numberError, quotesError, targetError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import {
  ARCHIVE_PROTOCOLS,
  archivePath,
  GIT_TRANSPORTS,
  isLocalRepository,
  isUnencrypted,
  type ArchiveLocation,
} from '../../lib/systemArchiveForm'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import TextField from '../TextField'

interface ArchiveLocationFieldsProps extends FormState<ArchiveLocation> {
  /** Older versions have no names, and less protocols. */
  named: boolean
}

/** Where a copy of the configuration is sent to. */
export default function ArchiveLocationFields({ values, update, submitted, named, hasField }: ArchiveLocationFieldsProps) {
  // The options are below the protocol.
  const field = fieldOf({ values, update, hasField: values.protocol ? hasField : undefined })
  const { name, protocol, transport, server, port, path, username, password } = values
  // The password belongs to the settings of a protocol.
  const [saved] = useState(values)
  const isSet = saved.isSet.password && saved.protocol === protocol
  const isLocal = isLocalRepository(values)
  const hasLogin = protocol !== 'tftp' && !isLocal
  const hasPassword = password ? true : password === undefined && isSet

  return (
    <Stack gap="sm">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Protocol"
          required
          options={named ? ARCHIVE_PROTOCOLS : ARCHIVE_PROTOCOLS.filter((name) => name !== 'ftps')}
          empty="Choose a protocol"
          {...field('protocol')}
          error={submitted && !protocol && 'Choose a protocol.'}
        />
        {protocol === 'git' && (
          <SelectField
            label="Connection"
            options={GIT_TRANSPORTS}
            empty="Default (https)"
            {...field('transport')}
            hint="How to reach the repository. file is one on the router itself."
          />
        )}
      </SimpleGrid>
      {isUnencrypted({ protocol, transport }) && (
        <Alert color="red" py="xs">
          Sends the configuration unencrypted, with all its keys and passwords. Everybody on the way can read them.
        </Alert>
      )}
      {!isLocal && (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Server"
            required
            placeholder="backup.example.com"
            {...field('server')}
            error={targetError(server) ?? (submitted && !server.trim() && 'Enter a server.')}
            hint="Each commit waits up to 10 seconds for a server that doesn't answer."
          />
          <TextField
            label="Port"
            inputMode="numeric"
            placeholder="default"
            {...field('port')}
            error={numberError(port, 1, 65535)}
          />
        </SimpleGrid>
      )}
      <TextField
        label={protocol === 'git' ? 'Repository' : 'Directory'}
        required={isLocal}
        placeholder={protocol === 'git' ? '/team/router.git' : '/backups/router'}
        {...field('path')}
        error={quotesError(path) ?? (submitted && isLocal && !path.trim() && 'Enter the path of the repository.')}
      />
      {hasLogin && (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="User name"
            placeholder="none"
            {...field('username')}
            error={
              quotesError(username) ??
              (named && hasPassword && !username.trim() && !protocol.startsWith('ftp') && 'Needed together with a password.')
            }
          />
          <SecretField
            label="Password"
            placeholder="none"
            {...field('password')}
            isSet={isSet}
            path={archivePath('location', name.trim(), protocol, 'authentication', 'password')}
            error={password && quotesError(password)}
            hint="For git, usually an access token. Without a password, scp, sftp and ssh use the SSH key of root on the router."
          />
        </SimpleGrid>
      )}
    </Stack>
  )
}
