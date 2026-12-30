import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import CheckField from '../../components/CheckField'
import CommitProblems from '../../components/CommitProblems'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import SecretField from '../../components/SecretField'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError, numberError, onePerFamilyError, quotesError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import { loginPath } from '../../lib/systemLoginForm'
import {
  blankLoginServer,
  parseRemoteLogin,
  remoteLoginToOps,
  serversError,
  type RemoteLogin,
  type RemoteLoginKind,
  type RemoteLoginValues,
} from '../../lib/systemRemoteLoginForm'

const NAMES: Record<RemoteLoginKind, string> = { radius: 'RADIUS', tacacs: 'TACACS+' }

export default function RemoteLoginPage() {
  const { node, loaded, isError } = useQueuedConfig('system')
  const radius = node((system) => parseRemoteLogin(system, 'radius'), loginPath('radius'))
  const tacacs = node((system) => parseRemoteLogin(system, 'tacacs'), loginPath('tacacs'))

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <Text size="sm" c="dimmed" mb="md">
        A server that checks who can sign in with SSH and at the console, so that not every router needs all users.
        These users can&apos;t sign in to this app: it only knows those at System &gt; Users.
      </Text>
      <CommitProblems
        problems={radius.enabled && tacacs.enabled ? ['VyOS uses either RADIUS or TACACS+. Remove one of them.'] : []}
      />
      <Stack gap="lg">
        <RemoteLoginSwitch kind="radius" login={radius} />
        <RemoteLoginSwitch kind="tacacs" login={tacacs} />
      </Stack>
    </LoadState>
  )
}

interface RemoteLoginProps {
  kind: RemoteLoginKind
  login: QueuedNode<RemoteLogin>
}

function RemoteLoginSwitch({ kind, login }: RemoteLoginProps) {
  return (
    <ServiceSwitch
      name={NAMES[kind]}
      path={loginPath(kind)}
      service={login}
      start={(onClose) => <RemoteLoginForm kind={kind} login={login} onClose={onClose} />}
      warning={`Users that are only known to the ${NAMES[kind]} server can't sign in to the router any more.`}
    >
      <RemoteLoginForm kind={kind} login={login} />
    </ServiceSwitch>
  )
}

function RemoteLoginForm({ kind, login, onClose }: RemoteLoginProps & { onClose?: () => void }) {
  const isRadius = kind === 'radius'
  const name = NAMES[kind]

  return (
    <SettingsForm<RemoteLoginValues>
      target={name}
      saved={login}
      committed={login.committed}
      toOps={(before, after) => remoteLoginToOps(kind, before, after)}
      onClose={onClose}
    >
      {({ values, update, submitted, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        const { servers, mode, vrf, sourceAddress, sourceAddresses, timeout } = values
        return (
          <Stack gap="sm">
            <EntriesField
              legend="Servers"
              entryName={`${name} server`}
              entries={servers}
              onChange={(servers) => update('servers', servers)}
              blank={blankLoginServer}
              error={submitted && serversError(kind, servers)}
            >
              {(server, change, isNew) => (
                <Stack gap="xs">
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <EntryNameField
                      label="Address"
                      names={servers.map((other) => other.address)}
                      value={server.address}
                      onChange={(address) => change({ address })}
                      isNew={isNew}
                      submitted={submitted}
                      placeholder="192.0.2.9"
                      check={(address) => ipAddressError(address, isRadius ? undefined : 'IPv4')}
                    />
                    <SecretField
                      label="Key"
                      required
                      value={server.key}
                      onChange={(key) => change({ key })}
                      isSet={server.isSet.key}
                      path={loginPath(kind, 'server', server.address.trim(), 'key')}
                      error={
                        (server.key && quotesError(server.key)) ||
                        (submitted && !server.isSet.key && !server.key?.trim() && 'Enter the key.')
                      }
                      hint={`The same as on the ${name} server, without spaces.`}
                    />
                  </SimpleGrid>
                  <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                    <TextField
                      label="Port"
                      inputMode="numeric"
                      placeholder={isRadius ? '1812' : '49'}
                      value={server.port}
                      onChange={(port) => change({ port })}
                      error={numberError(server.port, 1, 65535)}
                    />
                    {isRadius && (
                      <>
                        <TextField
                          label="Wait (seconds)"
                          inputMode="numeric"
                          placeholder="2"
                          value={server.timeout}
                          onChange={(timeout) => change({ timeout })}
                          error={numberError(server.timeout, 1, 240)}
                          hint="How long to wait for an answer before the next server is asked."
                        />
                        <TextField
                          label="Priority"
                          inputMode="numeric"
                          placeholder="255"
                          value={server.priority}
                          onChange={(priority) => change({ priority })}
                          error={numberError(server.priority, 1, 255)}
                          hint="The server with the lowest number is asked first."
                        />
                      </>
                    )}
                  </SimpleGrid>
                  <CheckField
                    label="Disabled"
                    value={server.disabled}
                    onChange={(disabled) => change({ disabled })}
                  />
                </Stack>
              )}
            </EntriesField>
            <SelectField
              label="If the server refuses a login"
              options={['mandatory']}
              empty="Try the users of the router (optional)"
              value={mode === 'optional' ? '' : mode}
              onChange={(mode) => update('mode', mode)}
            />
            {mode === 'mandatory' && (
              <Alert color="red" py="xs">
                Users of the router that the server doesn&apos;t know can&apos;t sign in with SSH or at the console any
                more, only with an SSH key. Only if no server answers, VyOS checks the passwords of the router, after
                it has waited. This app still accepts its users. Use Safe apply, and try to sign in before you keep the
                change.
              </Alert>
            )}
            <OptionalFieldset
              legend="Other options"
              empty={vrf === '' && sourceAddress === '' && sourceAddresses.length === 0 && timeout === ''}
            >
              <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                <VrfField {...field('vrf')} />
                {isRadius ? (
                  <ListField
                    label="Source addresses"
                    placeholder="automatic"
                    {...field('sourceAddresses')}
                    check={ipAddressError}
                    error={onePerFamilyError(sourceAddresses)}
                    hint="The addresses of the router that the server is asked from, one for IPv4 and one for IPv6."
                  />
                ) : (
                  <>
                    <TextField
                      label="Source address"
                      placeholder="automatic"
                      {...field('sourceAddress')}
                      error={ipAddressError(sourceAddress, 'IPv4')}
                      hint="The address of the router that the server is asked from."
                    />
                    <TextField
                      label="Wait (seconds)"
                      inputMode="numeric"
                      placeholder="2"
                      {...field('timeout')}
                      error={numberError(timeout, 1, 240)}
                      hint="How long to wait for an answer of each server."
                    />
                  </>
                )}
              </SimpleGrid>
            </OptionalFieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
