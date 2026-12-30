import { Alert, SimpleGrid, Stack } from '@mantine/core'
import CheckField from '../../components/CheckField'
import Fieldset from '../../components/Fieldset'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import { SshBlocked, SshHostKeys } from '../../components/service/SshState'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useHasOption } from '../../hooks/useHasOption'
import { usePkiNames } from '../../hooks/usePkiNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { useVrfNames } from '../../hooks/useVrfNames'
import { listenAddressError, networkError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  SSH_CIPHERS,
  SSH_KEY_ALGORITHMS,
  SSH_KEY_EXCHANGES,
  SSH_LOG_LEVELS,
  SSH_MACS,
  sshPath,
  sshToOps,
  type SshConfig,
  type SshValues,
} from '../../lib/serviceSshForm'
import { parseUsers, userPath } from '../../lib/systemParse'

const NAME = 'SSH'

export default function SshPage() {
  const { ssh, loaded, isError } = useServiceConfig()

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch
        name={NAME}
        path={sshPath()}
        service={ssh}
        warning="You can't reach the command line of the router over the network any more. This app keeps working."
      >
        {ssh.committed.enabled && <SshHostKeys />}
        {ssh.committed.dynamicProtection && <SshBlocked />}
        <Section title="Settings">
          <SshSettings config={ssh} />
        </Section>
      </ServiceSwitch>
    </LoadState>
  )
}

function SshSettings({ config }: { config: QueuedNode<SshConfig> }) {
  const vrfNames = useVrfNames()
  const { opensshKeys } = usePkiNames()
  const { rows } = useQueuedConfig('system')
  const userNames = rows(parseUsers, (user) => userPath(user.username))
    .filter((user) => user.queued !== 'deleted')
    .map((user) => user.username)

  const cipher = useHasOption([...sshPath(), 'cipher'], 2026, 2) ? 'cipher' : 'ciphers'

  return (
    <SettingsForm<SshValues>
      target={NAME}
      long
      saved={config}
      committed={config.committed}
      toOps={(before, after) => sshToOps(before, after, cipher)}
    >
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        return (
          <Stack gap="sm">
            <Alert color="yellow" py="xs">
              SSH is the access to the command line of the router. Wrong settings here can lock you out of it, so use
              Safe apply for the commit. This app doesn't use SSH and keeps working.
            </Alert>
            <Fieldset legend="Reachable at">
              <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                <ListField
                  label="Ports"
                  placeholder="22"
                  {...field('ports')}
                  check={(value) => numberError(value, 1, 65535)}
                />
                <ListField
                  label="Listen addresses"
                  placeholder="all"
                  {...field('listenAddresses')}
                  check={listenAddressError}
                  hint="Addresses of the router. Without any, SSH is open on all of them."
                />
                <ListField
                  label="VRFs"
                  placeholder="default"
                  suggestions={['default', ...vrfNames]}
                  {...field('vrfs')}
                  hint="If you enter any, add default too, unless SSH should only be reachable in the others."
                />
              </SimpleGrid>
            </Fieldset>
            <Fieldset legend="Login">
              <Stack gap="xs">
                <CheckField
                  label="Only with a key, not with a password"
                  {...field('disablePasswordAuthentication')}
                  hint="Users without a key can't log in with SSH any more. You add keys at System > Users."
                />
                <SuggestField
                  label="Trusted user CA"
                  placeholder="none"
                  suggestions={opensshKeys}
                  {...field('trustedUserCA')}
                  hint="The name of an OpenSSH key at PKI > Key Material. Users can log in with certificates that are signed with it."
                />
                <CheckField
                  label="Security keys need their PIN"
                  {...field('fidoPinRequired')}
                  hint="Only for logins with a FIDO2 key, such as a YubiKey."
                />
                <CheckField
                  label="Security keys need a touch"
                  {...field('fidoTouchRequired')}
                  hint="Only for logins with a FIDO2 key, such as a YubiKey."
                />
              </Stack>
            </Fieldset>
            <OptionalFieldset
              legend="Who can log in"
              empty={[values.allowUsers, values.allowGroups, values.denyUsers, values.denyGroups].every(
                (names) => names.length === 0,
              )}
            >
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <ListField
                  label="Allowed users"
                  placeholder="all"
                  suggestions={userNames}
                  {...field('allowUsers')}
                  check={userError}
                  hint="As soon as you enter one, nobody else can log in."
                />
                <ListField
                  label="Allowed groups"
                  placeholder="all"
                  {...field('allowGroups')}
                  check={groupError}
                  hint="Groups of the Linux system. As soon as you enter one, only its members can log in."
                />
                <ListField
                  label="Denied users"
                  placeholder="none"
                  suggestions={userNames}
                  {...field('denyUsers')}
                  check={userError}
                />
                <ListField label="Denied groups" placeholder="none" {...field('denyGroups')} check={groupError} />
              </SimpleGrid>
            </OptionalFieldset>
            <Fieldset legend="Protection against guessing">
              <Stack gap="xs">
                <CheckField
                  label="Block addresses after failed logins"
                  {...field('dynamicProtection')}
                  hint="Each failed attempt gives the address points. With too many, it is blocked for a while."
                />
                {values.dynamicProtection && (
                  <>
                    <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                      <TextField
                        label="Points until blocked"
                        inputMode="numeric"
                        placeholder="30"
                        {...field('threshold')}
                        error={numberError(values.threshold, 1, 65535)}
                        hint="Most failed attempts count 10 points."
                      />
                      <TextField
                        label="Block for (seconds)"
                        inputMode="numeric"
                        placeholder="120"
                        {...field('blockTime')}
                        error={numberError(values.blockTime, 1, 65535)}
                        hint="Every further block takes 1.5 times as long."
                      />
                      <TextField
                        label="Forget after (seconds)"
                        inputMode="numeric"
                        placeholder="1800"
                        {...field('detectTime')}
                        error={numberError(values.detectTime, 1, 65535)}
                        hint="How long the points of an address are remembered."
                      />
                    </SimpleGrid>
                    <ListField
                      label="Never block"
                      placeholder="none"
                      {...field('allowFrom')}
                      check={networkError}
                      hint="Addresses and networks, such as the one you manage the router from."
                    />
                  </>
                )}
              </Stack>
            </Fieldset>
            <OptionalFieldset
              legend="Encryption"
              empty={[
                values.ciphers,
                values.keyExchanges,
                values.macs,
                values.hostkeyAlgorithms,
                values.pubkeyAlgorithms,
                values.rekeyData,
                values.rekeyTime,
              ].every((value) => value.length === 0)}
            >
              <Stack gap="xs">
                <ListField
                  label="Ciphers"
                  placeholder="default"
                  suggestions={SSH_CIPHERS}
                  {...field('ciphers')}
                />
                <ListField
                  label="Key exchange"
                  placeholder="default"
                  suggestions={SSH_KEY_EXCHANGES}
                  {...field('keyExchanges')}
                />
                <ListField
                  label="Message authentication (MAC)"
                  placeholder="default"
                  suggestions={SSH_MACS}
                  {...field('macs')}
                />
                <ListField
                  label="Host key algorithms"
                  placeholder="default"
                  suggestions={SSH_KEY_ALGORITHMS}
                  {...field('hostkeyAlgorithms')}
                  hint="How the router proves who it is."
                />
                <ListField
                  label="User key algorithms"
                  placeholder="default"
                  suggestions={SSH_KEY_ALGORITHMS}
                  {...field('pubkeyAlgorithms')}
                  hint="Which kinds of keys users can log in with."
                />
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="New session key after (MB)"
                    inputMode="numeric"
                    placeholder="automatic"
                    {...field('rekeyData')}
                    error={
                      numberError(values.rekeyData, 1, 65535) ??
                      (submitted &&
                        values.rekeyTime.trim() &&
                        !values.rekeyData.trim() &&
                        'Needed together with the minutes.')
                    }
                  />
                  <TextField
                    label="New session key after (minutes)"
                    inputMode="numeric"
                    placeholder="no limit"
                    {...field('rekeyTime')}
                    error={numberError(values.rekeyTime, 1, 65535)}
                  />
                </SimpleGrid>
              </Stack>
            </OptionalFieldset>
            <Fieldset legend="Connections and log">
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Keepalive (seconds)"
                    inputMode="numeric"
                    placeholder="off"
                    {...field('keepaliveInterval')}
                    error={numberError(values.keepaliveInterval, 1, 65535)}
                    hint="How often the router checks whether a quiet client is still there."
                  />
                  <SelectField
                    label="Log level"
                    options={SSH_LOG_LEVELS}
                    empty="Default (info)"
                    {...field('loglevel')}
                    hint="verbose also logs failed logins."
                  />
                </SimpleGrid>
                <CheckField
                  label="Don't look up the names of clients"
                  {...field('disableHostValidation')}
                  hint="Without the DNS lookup, logging in doesn't hang when no DNS server answers."
                />
              </Stack>
            </Fieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

const userError = (name: string) =>
  /^[-_a-zA-Z0-9.]{1,100}$/.test(name) ? undefined : 'Use only letters, digits, dots, - and _.'

const groupError = (name: string) =>
  /^[a-z_][a-z0-9_-]{1,31}\$?$/.test(name) ? undefined : 'Enter the name of a Linux group, like admins.'
