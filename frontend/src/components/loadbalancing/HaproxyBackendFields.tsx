import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import type { ReactNode } from 'react'
import { usePkiNames } from '../../hooks/usePkiNames'
import { descriptionError, ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, type FormState, type PartialForm } from '../../lib/formFields'
import {
  haproxyUriError,
  isWrongMode,
  newHaproxyServer,
  servicesUsing,
  type HaproxyBackend,
  type HaproxyServer,
  type HaproxyService,
} from '../../lib/loadBalancingHaproxyForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'
import { HeadersField, LogsField, RulesField } from './HaproxyListFields'

interface HaproxyBackendFieldsProps extends FormState<HaproxyBackend> {
  services: HaproxyService[]
}

/** What a backend needs, and what most people set at once. */
export function HaproxyBackendMainFields({ services, ...form }: HaproxyBackendFieldsProps) {
  const { values, update, submitted } = form
  const field = fieldOf(form)

  function modeError() {
    const users = servicesUsing(values.name, services).filter((service) => isWrongMode(service, values))
    if (users.length > 0) return `Service ${users.map(({ name }) => name).join(', ')} uses http mode. Change it first.`
  }

  return (
    <>
      <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Mode"
          options={['http', 'tcp']}
          empty="Default (http)"
          {...field('mode')}
          error={modeError()}
          hint="Has to be the same as that of the services."
        />
        <SelectField
          label="Balancing"
          options={['round-robin', 'least-connection', 'source-address']}
          empty="Default (round-robin)"
          {...field('balance')}
          hint="source-address always sends a client to the same server."
        />
      </SimpleGrid>
      <EntriesField
        legend="Servers"
        entryName="server"
        entries={values.servers}
        onChange={(servers) => update('servers', servers)}
        blank={newHaproxyServer}
        error={submitted && values.servers.length === 0 && 'Add at least one server.'}
      >
        {(server, change, isNew) => (
          <ServerFields
            server={server}
            change={change}
            isNew={isNew}
            submitted={submitted}
            names={values.servers.map(({ name }) => name)}
          />
        )}
      </EntriesField>
    </>
  )
}

interface ServerFieldsProps {
  server: HaproxyServer
  change: (values: Partial<HaproxyServer>) => void
  isNew: boolean
  submitted: boolean
  names: string[]
}

function ServerFields({ server, change, isNew, submitted, names }: ServerFieldsProps) {
  const field = <K extends keyof HaproxyServer>(key: K) => ({
    value: server[key],
    onChange: (value: HaproxyServer[K]) => change({ [key]: value }),
  })

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <EntryNameField
          names={names}
          {...field('name')}
          isNew={isNew}
          submitted={submitted}
          placeholder="web1"
          check={(name) => !/^[-\w.:]+$/.test(name) && 'Use only letters, digits, dots, - and _.'}
        />
        <TextField
          label="Address"
          required
          placeholder="192.168.1.10"
          {...field('address')}
          error={(submitted && !server.address.trim() && 'Enter an address.') || ipAddressError(server.address)}
        />
        <TextField
          label="Port"
          required
          inputMode="numeric"
          placeholder="8080"
          {...field('port')}
          error={(submitted && !server.port.trim() && 'Enter a port.') || numberError(server.port, 1, 65535)}
        />
      </SimpleGrid>
      <CheckField label="Backup" {...field('backup')} hint="Only used when all other servers have failed." />
      <CheckField
        label="Check the server"
        {...field('check')}
        hint="Requests only go to the server while it answers. Without this, it is always used, also with a health check below."
      />
      {server.check && (
        <TextField
          label="Port for the check"
          inputMode="numeric"
          placeholder="the same"
          {...field('checkPort')}
          error={numberError(server.checkPort, 1, 65535)}
        />
      )}
      <SelectField
        label="PROXY protocol"
        options={['version 1', 'version 2']}
        empty="Off"
        value={server.sendProxyV2 ? 'version 2' : server.sendProxy ? 'version 1' : ''}
        onChange={(version) => change({ sendProxy: version === 'version 1', sendProxyV2: version === 'version 2' })}
        hint="Tells the server the address of the client. The server has to expect it."
      />
    </Stack>
  )
}

/** Everything else. */
export function HaproxyBackendMoreFields(form: HaproxyBackendFieldsProps) {
  const { values, submitted } = form
  const { cas } = usePkiNames()
  const field = fieldOf(form)
  const usesTcp = values.mode === 'tcp'

  return (
    <>
      <Fieldset legend="Health check">
        <Stack gap="xs">
          <CheckField
            label="Send an HTTP request"
            {...field('httpCheck')}
            hint="Without this or another protocol below, a check only opens a connection. Only affects servers with “Check the server”."
          />
          {values.httpCheck && (
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="Method"
                options={['options', 'head', 'get', 'post', 'put']}
                empty="Default (options)"
                {...field('httpCheckMethod')}
              />
              <TextField
                label="Path"
                placeholder="/"
                {...field('httpCheckUri')}
                error={haproxyUriError(values.httpCheckUri)}
              />
              <TextField
                label="Expected status"
                inputMode="numeric"
                placeholder="200 to 399"
                {...field('httpCheckStatus')}
                error={numberError(values.httpCheckStatus, 200, 399)}
              />
              <TextField
                label="Expected text"
                placeholder="any"
                {...field('httpCheckString')}
                error={
                  (values.httpCheckString.trim() &&
                    values.httpCheckStatus.trim() &&
                    'Expect either a status or a text.') ||
                  descriptionError(values.httpCheckString)
                }
                hint="Has to be in the answer."
              />
            </SimpleGrid>
          )}
          <SelectField
            label="Other protocol"
            options={['ldap', 'mysql', 'pgsql', 'redis', 'smtp']}
            empty="None"
            {...field('healthCheck')}
            error={
              values.healthCheck &&
              ((!usesTcp && 'Only possible in tcp mode.') ||
                (values.httpCheck && "Can't be combined with an HTTP request."))
            }
          />
        </Stack>
      </Fieldset>
      <Fieldset legend="Encryption to the servers">
        <Stack gap="xs">
          <SelectField
            label="CA certificate"
            options={cas}
            empty="None"
            {...field('caCertificate')}
            error={values.caCertificate && values.noVerify && "Can't be combined with the option below."}
            hint="From PKI. With one, the connections to the servers are encrypted, and their certificates have to be signed by it."
          />
          <CheckField label="Encrypt without checking the certificates" {...field('noVerify')} />
          {values.noVerify && (
            <Alert color="yellow" py="xs">
              Someone between the router and the servers could read and change the traffic without being noticed.
            </Alert>
          )}
          {(values.caCertificate || values.noVerify) && (
            <CheckField
              label="Only for the health checks"
              {...field('checksOnly')}
              error={
                values.checksOnly && !values.servers.some(({ check }) => check)
                  ? 'Switch on “Check the server” for at least one server.'
                  : undefined
              }
              hint="The requests go to the servers as they are. For clients that already encrypt them up to the server, in tcp mode. Older versions of VyOS don't have this option."
            />
          )}
        </Stack>
      </Fieldset>
      <RulesField
        kind="server"
        targets={values.servers.map(({ name }) => name.trim()).filter(Boolean)}
        {...field('rules')}
        submitted={submitted}
      />
      <HeadersField {...field('headers')} submitted={submitted} usesTcp={usesTcp} />
      <OptionalFieldset
        legend="Connections"
        empty={
          !values.closeServer &&
          [values.checkTimeout, values.connectTimeout, values.serverTimeout, values.tunnelTimeout].every((t) => !t)
        }
      >
        <Stack gap="xs">
          <TimeoutFields form={form} placeholder="from the settings" />
          {!usesTcp && (
            <CheckField
              label="Close the connection to the server after each answer"
              {...field('closeServer')}
              hint="Older versions of VyOS don't have this option."
            />
          )}
        </Stack>
      </OptionalFieldset>
      <LogsField {...field('logs')} submitted={submitted} />
    </>
  )
}

interface Timeouts {
  checkTimeout: string
  connectTimeout: string
  serverTimeout: string
  tunnelTimeout: string
}

const TIMEOUTS = [
  {
    key: 'checkTimeout',
    label: 'Check (seconds)',
    max: 3600,
    hint: 'How long a health check can take after the server accepted the connection.',
  },
  {
    key: 'connectTimeout',
    label: 'Connect (seconds)',
    max: 3600,
    hint: 'How long a server can take to accept a connection.',
  },
  {
    key: 'serverTimeout',
    label: 'Server (seconds)',
    max: 3600,
    hint: 'How long a server can be silent before it is disconnected.',
  },
  {
    key: 'tunnelTimeout',
    label: 'Tunnel (seconds)',
    max: 86400,
    hint: "How long both sides of a WebSocket or a similar long connection can be silent. Older versions of VyOS don't have this option.",
  },
] as const

interface TimeoutFieldsProps {
  form: PartialForm<Timeouts>
  /** What applies without a value. */
  placeholder: string | Record<keyof Timeouts, string>
  /** More fields in front. */
  children?: ReactNode
}

export function TimeoutFields({ form, placeholder, children }: TimeoutFieldsProps) {
  const field = fieldOf(form)
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      {children}
      {TIMEOUTS.map(({ key, label, max, hint }) => (
        <TextField
          key={key}
          label={label}
          inputMode="numeric"
          placeholder={typeof placeholder === 'string' ? placeholder : placeholder[key]}
          {...field(key)}
          error={numberError(form.values[key], 1, max)}
          hint={hint}
        />
      ))}
    </SimpleGrid>
  )
}
