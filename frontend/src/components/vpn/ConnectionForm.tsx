import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { descriptionError, newNameError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { blankVpnUser, USERS_NODE, type RadiusServer } from '../../lib/vpnAuthForm'
import type { EspGroup, IkeGroup } from '../../lib/vpnCryptoForm'
import { fieldOf, type VpnFormProps } from '../../lib/vpnFields'
import {
  blankConnection,
  connectionPath,
  connectionToOps,
  usesSecret,
  usesX509,
  type Connection,
  type RemoteAccessPool,
} from '../../lib/vpnRemoteAccessForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import ListField from '../ListField'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import TextField from '../TextField'
import { EspGroupField, IkeGroupField } from './CryptoGroupFields'
import LocalAddressField from './LocalAddressField'
import VpnEntryDrawer from './VpnEntryDrawer'
import { UserPasswordField } from './VpnUserList'
import X509Fields from './X509Fields'

interface ConnectionFormProps {
  /** undefined = adding a new connection. */
  connection?: Connection
  connections: Queued<Connection>[]
  /** What will exist after the commit. */
  ikeGroups: IkeGroup[]
  espGroups: EspGroup[]
  pools: RemoteAccessPool[]
  radiusServers: RadiusServer[]
  hasDhcpServer: boolean
  onClose: () => void
}

/** The drawer to add or edit a way in for IKEv2 clients. */
export default function ConnectionForm(props: ConnectionFormProps) {
  const { connection, connections, ikeGroups, espGroups, onClose } = props

  function ikeGroupError({ values, submitted }: VpnFormProps<Connection>) {
    const group = ikeGroups.find(({ name }) => name === values.ikeGroup)
    if (group && group.keyExchange !== 'ikev2') return `Clients need ikev2 as the IKE version of ${group.name}.`
    if (submitted && !values.ikeGroup) return 'Choose a group.'
  }

  return (
    <VpnEntryDrawer
      noun="connection"
      area="IPsec"
      namePlaceholder="staff"
      checkName={(name) =>
        /^[a-zA-Z][0-9a-zA-Z_-]+$/.test(name)
          ? undefined
          : 'Use at least two letters, digits, - or _, and start with a letter.'
      }
      entry={connection}
      blank={blankConnection()}
      rows={connections}
      toOps={connectionToOps}
      onClose={onClose}
    >
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        return (
          <>
            <TextField
              label="Description"
              {...field('description')}
              error={descriptionError(values.description)}
            />
            <CheckField label="Disabled" {...field('disabled')} />
            <LocalAddressField
              {...field('localAddress')}
              submitted={submitted}
              hasDhcpInterface={values.isSet.dhcpInterface}
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <IkeGroupField groups={ikeGroups} {...field('ikeGroup')} error={ikeGroupError(form)} />
              <EspGroupField
                required
                groups={espGroups}
                {...field('espGroup')}
                error={submitted && !values.espGroup && 'Choose a group.'}
              />
            </SimpleGrid>
            <RouterFields {...form} />
            <ClientFields {...form} radiusServers={props.radiusServers} />
            <SessionFields {...form} {...props} />
          </>
        )
      }}
    </VpnEntryDrawer>
  )
}

/** How the router proves to the clients who it is. */
function RouterFields(form: VpnFormProps<Connection>) {
  const { values, submitted } = form
  const field = fieldOf(form)
  const path = connectionPath(values.name.trim(), 'authentication')

  return (
    <Fieldset legend="This router">
      <Stack gap="xs">
        <SelectField
          label="Proves who it is with"
          options={['x509', 'pre-shared-secret']}
          empty="Default (x509)"
          {...field('serverMode')}
          hint="x509 is a certificate that the clients check. A pre-shared secret is known to all clients."
        />
        {usesSecret(values) && (
          <SecretField
            label="Pre-shared secret"
            required
            {...field('preSharedSecret')}
            isSet={values.isSet.preSharedSecret}
            path={[...path, 'pre-shared-secret']}
            error={
              submitted && !values.isSet.preSharedSecret && !values.preSharedSecret?.trim() && 'Enter the secret.'
            }
          />
        )}
        {usesX509(values) && (
          <X509Fields
            {...field('x509')}
            path={[...path, 'x509']}
            submitted={submitted}
            caRequired
            caHint="The CA of this certificate, and those that signed the certificates of the clients. Add them under PKI."
          />
        )}
      </Stack>
    </Fieldset>
  )
}

function ClientFields({ radiusServers, ...form }: VpnFormProps<Connection> & { radiusServers: RadiusServer[] }) {
  const { values, submitted } = form
  const field = fieldOf(form)
  const { clientMode, users } = values
  const usersPath = connectionPath(values.name.trim(), 'authentication', ...USERS_NODE)
  const hasPasswords = ['', 'eap-mschapv2'].includes(clientMode)

  return (
    <Fieldset legend="Clients">
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SelectField
            label="Sign in with"
            options={['eap-mschapv2', 'eap-radius', 'eap-tls', 'x509']}
            empty="Default (eap-mschapv2)"
            {...field('clientMode')}
            error={
              clientMode === 'eap-radius' && radiusServers.length === 0 && 'Add a RADIUS server below first.'
            }
            hint="eap-mschapv2 is a user name and password from the list below, eap-radius asks a RADIUS server, and the others need a certificate on each client."
          />
          <TextField
            label="EAP ID"
            placeholder="any"
            {...field('eapId')}
            error={/[^ -~]/.test(values.eapId) && 'Use only letters without accents, digits and signs.'}
            hint="Which name clients have to give. With any, every name is accepted."
          />
        </SimpleGrid>
        {(hasPasswords || users.length > 0) && (
          <EntriesField
            legend="Users"
            entryName="user"
            entries={users}
            onChange={(users) => form.update('users', users)}
            blank={blankVpnUser}
          >
            {(user, change, isNew) => {
              const others = users.filter((other) => other !== user)
              return (
                <Stack gap="xs">
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <TextField
                      label="User name"
                      required={isNew}
                      disabled={!isNew}
                      value={user.name}
                      onChange={(name) => change({ name })}
                      error={isNew && (submitted || user.name) && newNameError(user.name, others)}
                    />
                    <UserPasswordField
                      values={user}
                      update={(key, value) => change({ [key]: value })}
                      submitted={submitted}
                      path={[...usersPath, user.name.trim()]}
                      required
                    />
                  </SimpleGrid>
                  <CheckField label="Disabled" value={user.disabled} onChange={(disabled) => change({ disabled })} />
                </Stack>
              )
            }}
          </EntriesField>
        )}
      </Stack>
    </Fieldset>
  )
}

function SessionFields({
  pools,
  radiusServers,
  hasDhcpServer,
  ...form
}: VpnFormProps<Connection> & Pick<ConnectionFormProps, 'pools' | 'radiusServers' | 'hasDhcpServer'>) {
  const { values } = form
  const field = fieldOf(form)
  const poolNames = pools.map((pool) => pool.name)

  function poolError(pool: string) {
    if (['dhcp', 'radius'].includes(pool) && values.pools.length > 1) return "Can't be combined with others."
    if (pool === 'dhcp') return hasDhcpServer ? undefined : 'Set the DHCP server in the Config Tree first.'
    if (pool === 'radius') {
      return values.clientMode === 'eap-radius' && radiusServers.length > 0
        ? undefined
        : 'Only possible if clients sign in with eap-radius.'
    }
    return poolNames.includes(pool) ? undefined : 'There is no such pool.'
  }

  return (
    <Fieldset legend="Sessions">
      <Stack gap="xs">
        <ListField
          label="Address pools"
          suggestions={[...poolNames, 'dhcp', 'radius']}
          {...field('pools')}
          check={poolError}
          hint="Where clients get their addresses from: pools from below, a DHCP server or the RADIUS server."
        />
        {values.pools.length === 0 && (
          <Alert color="yellow" py="xs">
            Most clients can't connect without a pool, because they don't get an address.
          </Alert>
        )}
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Disconnect after (seconds)"
            inputMode="numeric"
            placeholder="28800"
            {...field('timeout')}
            error={numberError(values.timeout, 0, 86400)}
            hint="Without any traffic. 0 never disconnects."
          />
          <SelectField
            label="Second session of a client"
            options={['never', 'keep', 'replace']}
            empty="Not set"
            {...field('unique')}
            hint="never allows any number of sessions, keep rejects the new one, and replace ends the old one."
          />
        </SimpleGrid>
      </Stack>
    </Fieldset>
  )
}
