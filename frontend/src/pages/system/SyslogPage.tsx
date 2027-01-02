import { Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import CheckField from '../../components/CheckField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntriesField from '../../components/EntriesField'
import FormDrawer from '../../components/FormDrawer'
import IssuerNote from '../../components/IssuerNote'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { useOps } from '../../hooks/useOps'
import { usePkiNames } from '../../hooks/usePkiNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError, numberError, quotesError } from '../../lib/fieldChecks'
import { fieldOf, type HasField } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import {
  parseSyslogConsole,
  parseSyslogLocal,
  parseSyslogRemote,
  syslogConsolePath,
  syslogLocalPath,
  syslogRemotePath,
} from '../../lib/systemParse'
import {
  blankRemoteFormValues,
  parseSyslogSettings,
  remoteFormToOps,
  remoteToFormValues,
  ruleFormToOps,
  syslogSettingsToOps,
  TLS_AUTH_MODES,
  tlsErrors,
  type SyslogRuleFormValues,
  type SyslogSettings,
} from '../../lib/systemSyslogForm'
import {
  SYSLOG_FACILITIES,
  SYSLOG_LEVELS,
  type SyslogFacilityRule,
  type SyslogRemoteHost,
  type SyslogRemoteOptions,
} from '../../lib/systemTypes'
import { queueChanges } from '../../store/pendingChanges'

const localColumns: Column<SyslogFacilityRule>[] = [
  { label: 'Facility', render: (rule) => rule.facility, compare: (a, b) => compareStrings(a.facility, b.facility), mono: true },
  { label: 'Level', render: (rule) => rule.level ?? 'err', mono: true },
]

const remoteColumns: Column<SyslogRemoteHost>[] = [
  { label: 'Address', render: (host) => host.address, compare: (a, b) => compareStrings(a.address, b.address), mono: true },
  { label: 'Protocol', render: (host) => host.protocol ?? 'udp', mono: true },
  { label: 'Port', render: (host) => host.port ?? '514', mono: true },
  {
    label: 'Messages',
    render: (host) => host.facilities.map(({ facility, level = 'err' }) => `${facility}: ${level}`).join(', ') || 'none',
    mono: true,
  },
]

export default function SyslogPage() {
  const { node, rows, loaded, isError } = useQueuedConfig('system')
  const settings = node(parseSyslogSettings, ['system', 'syslog'])
  const hosts = rows(parseSyslogRemote, (host) => syslogRemotePath(host.address))
  const [hostForm, setHostForm] = useState<{ host?: SyslogRemoteHost }>()

  const addServer = <Button onClick={() => setHostForm({})}>Add server</Button>

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <RuleList
        title="Local logging"
        help="Which messages the router keeps itself, in /var/log/messages."
        noun="local logging rule"
        rules={rows(parseSyslogLocal, (rule) => syslogLocalPath('facility', rule.facility))}
        path={syslogLocalPath('facility')}
      />

      <Section
        title="Remote logging"
        help="Servers that the router sends its messages to."
        action={addServer}
      >
        <DataTable
          rows={hosts}
          rowKey={(host) => host.address}
          columns={remoteColumns}
          actions={(host) => {
            const target = `syslog server ${host.address}`
            return (
              <>
                {host.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setHostForm({ host })} />
                )}
                <DeleteAction row={host} path={syslogRemotePath(host.address)} target={target} />
              </>
            )
          }}
          empty="No syslog servers yet."
          emptyAction={addServer}
        />
      </Section>

      <RuleList
        title="Console logging"
        help="Which messages appear on the screen and the serial console of the router."
        noun="console logging rule"
        rules={rows(parseSyslogConsole, (rule) => syslogConsolePath('facility', rule.facility))}
        path={syslogConsolePath('facility')}
      />

      <Section title="Settings">
        <SettingsForm<SyslogSettings>
          target="Syslog"
          saved={settings}
          committed={settings.committed}
          toOps={syslogSettingsToOps}
        >
          {({ values, update, hasField }) => {
            const field = fieldOf({ values, update, hasField })
            return (
              <Stack gap="xs">
                <CheckField
                  label="Send the full host name"
                  {...field('preserveFqdn')}
                  hint="With the domain name, such as r1.example.com. Both are set at System > General."
                />
                <CheckField
                  label="No marks"
                  {...field('noMarker')}
                  hint="A mark is a regular message that shows that logging works. They only go to rules for the facility mark."
                />
                {!values.noMarker && (
                  <TextField
                    label="A mark every (seconds)"
                    className="max-w-60"
                    inputMode="numeric"
                    placeholder="1200"
                    {...field('markerInterval')}
                    error={numberError(values.markerInterval, 1, 65535)}
                  />
                )}
              </Stack>
            )
          }}
        </SettingsForm>
      </Section>

      {hostForm && <RemoteHostForm host={hostForm.host} hosts={hosts} onClose={() => setHostForm(undefined)} />}
    </LoadState>
  )
}

interface RuleFieldsProps {
  value: SyslogRuleFormValues
  onChange: (values: Partial<SyslogRuleFormValues>) => void
  isNew: boolean
  /** What is wrong with the facility. */
  error?: string | false
  autoFocus?: boolean
}

function RuleFields({ value, onChange, isNew, error, autoFocus }: RuleFieldsProps) {
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <SelectField
        label="Facility"
        required={isNew}
        locked={!isNew}
        data-autofocus={(autoFocus && isNew) || undefined}
        options={SYSLOG_FACILITIES}
        empty="Choose a facility"
        value={value.facility}
        onChange={(facility) => onChange({ facility })}
        error={error}
        hint="The part of the system that a message comes from. A rule for all applies to those without a rule of their own."
      />
      <SelectField
        label="Level"
        data-autofocus={(autoFocus && !isNew) || undefined}
        options={SYSLOG_LEVELS}
        empty="Default (err)"
        value={value.level}
        onChange={(level) => onChange({ level })}
        hint="Messages of this level and the more severe ones. The most severe is emerg, the least severe is debug."
      />
    </SimpleGrid>
  )
}

interface RuleListProps {
  title: string
  help: string
  /** What one rule is, such as "local logging rule". */
  noun: string
  rules: Queued<SyslogFacilityRule>[]
  /** The full config path of the list. */
  path: string[]
}

function RuleList({ title, help, noun, rules, path }: RuleListProps) {
  const [form, setForm] = useState<{ rule?: SyslogFacilityRule }>()

  // Both lists have the same text, so screen readers need the list in the name.
  const addButton = (
    <Button aria-label={`Add ${noun}`} onClick={() => setForm({})}>
      Add rule
    </Button>
  )

  return (
    <Section title={title} help={help} action={addButton}>
      <DataTable
        rows={rules}
        rowKey={(rule) => rule.facility}
        columns={localColumns}
        actions={(rule) => {
          const target = `${noun} ${rule.facility}`
          return (
            <>
              {rule.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ rule })} />
              )}
              <DeleteAction row={rule} path={[...path, rule.facility]} target={target} />
            </>
          )
        }}
        empty={`No ${noun}s yet.`}
        emptyAction={addButton}
      />
      {form && (
        <RuleForm noun={noun} path={path} rule={form.rule} rules={rules} onClose={() => setForm(undefined)} />
      )}
    </Section>
  )
}

interface RuleFormProps extends Pick<RuleListProps, 'noun' | 'rules' | 'path'> {
  /** undefined = adding a new rule. */
  rule?: SyslogFacilityRule
  onClose: () => void
}

function RuleForm({ noun, path, rule, rules, onClose }: RuleFormProps) {
  const [values, setValues] = useState({ facility: rule?.facility ?? '', level: rule?.level ?? '' })
  const { facility } = values
  const ops = ruleFormToOps(path, rule, values)

  function facilityError(submitted: boolean) {
    if (!facility) return submitted && 'Choose a facility.'
    const existing = rules.find((other) => other.facility === facility)
    if (existing?.queued === 'deleted') return `Commit the deletion of ${facility} before you add it again.`
    if (existing) return `There already is a rule for ${facility}.`
  }

  return (
    <FormDrawer
      title={rule ? `Edit ${noun} ${facility}` : `Add ${noun}`}
      dirty={rule ? ops.length > 0 : facility !== '' || values.level !== ''}
      onSubmit={() =>
        queueChanges(ops, {
          kind: rule ? 'changed' : 'new',
          text: `${noun} ${facility}: ${values.level || 'err'}`,
        })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <RuleFields
          value={values}
          onChange={(next) => setValues((v) => ({ ...v, ...next }))}
          isNew={!rule}
          error={!rule && facilityError(submitted)}
          autoFocus
        />
      )}
    </FormDrawer>
  )
}

interface RemoteHostFormProps {
  /** undefined = adding a new server. */
  host?: SyslogRemoteHost
  hosts: Queued<SyslogRemoteHost>[]
  onClose: () => void
}

function RemoteHostForm({ host, hosts, onClose }: RemoteHostFormProps) {
  const [addressInput, setAddressInput] = useState(host?.address ?? '')
  const [values, setValues] = useState(host ? remoteToFormValues(host) : blankRemoteFormValues())
  const errors = tlsErrors(values)

  const address = addressInput.trim()
  const { ops, hasField } = useOps(
    () => remoteFormToOps(address, host, values),
    (clean) => setValues((v) => clean(v, host && remoteToFormValues(host))),
  )

  function addressError() {
    if (!address) return 'Enter an address.'
    if (!/^[A-Za-z0-9][-.A-Za-z0-9]*$/.test(address) && ipAddressError(address)) {
      return 'Enter an IP address or a host name.'
    }
    const existing = hosts.find((other) => other.address === address)
    if (existing?.queued === 'deleted') return `Commit the deletion of ${address} before you add it again.`
    if (existing) return `${address} already exists. Enter another one.`
  }

  function ruleError(facility: string, submitted: boolean) {
    if (!facility) return submitted && 'Choose a facility.'
    return values.rules.filter((rule) => rule.facility === facility).length > 1 && 'Already in the list. Enter another one.'
  }

  return (
    <FormDrawer
      title={host ? `Edit syslog server ${address}` : 'Add syslog server'}
      dirty={host ? ops.length > 0 : address !== '' || ops[0].path.length > 4}
      onSubmit={() => queueChanges(ops, { kind: host ? 'changed' : 'new', text: `syslog server ${address}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Address"
            required={!host}
            data-autofocus={host ? undefined : true}
            locked={!!host}
            placeholder="192.0.2.20"
            value={addressInput}
            onChange={setAddressInput}
            error={!host && (submitted || address) && addressError()}
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="Protocol"
              data-autofocus={host ? true : undefined}
              options={['udp', 'tcp']}
              empty="Default (udp)"
              value={values.protocol}
              onChange={(protocol) => setValues((v) => ({ ...v, protocol }))}
              error={errors.protocol}
              hint="With udp, messages can get lost unnoticed."
            />
            <TextField
              label="Port"
              inputMode="numeric"
              placeholder="514"
              value={values.port}
              onChange={(port) => setValues((v) => ({ ...v, port }))}
              error={numberError(values.port, 1, 65535)}
            />
          </SimpleGrid>
          <EntriesField
            legend="Messages to send"
            entryName="rule"
            entries={values.rules}
            onChange={(rules) => setValues((v) => ({ ...v, rules }))}
            blank={() => ({ facility: values.rules.length === 0 ? 'all' : '', level: '' })}
            error={submitted && !host && values.rules.length === 0 && 'Add a rule, or nothing is sent.'}
          >
            {(rule, updateRule, isNew) => (
              <RuleFields
                value={rule}
                onChange={updateRule}
                isNew={isNew}
                error={ruleError(rule.facility, submitted)}
              />
            )}
          </EntriesField>
          <RemoteOptions
            values={values.options}
            onChange={(options) => setValues((v) => ({ ...v, options: { ...v.options, ...options } }))}
            hasField={hasField}
            errors={errors}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

interface RemoteOptionsProps {
  values: SyslogRemoteOptions
  onChange: (values: Partial<SyslogRemoteOptions>) => void
  hasField: HasField
  errors: ReturnType<typeof tlsErrors>
}

function RemoteOptions({ values, onChange, hasField, errors }: RemoteOptionsProps) {
  const { cas, certificates } = usePkiNames()
  const field = fieldOf({ values, update: (key, value) => onChange({ [key]: value }), hasField })
  const { sourceAddress, vrf, includeTimezone, octetCounted, tls, authMode } = values

  return (
    <>
      <OptionalFieldset legend="Encryption (TLS)" empty={!tls}>
        <Stack gap="xs">
          <CheckField
            label="Encrypt the messages"
            {...field('tls')}
            hint="Needs the protocol tcp, and a server that supports it, usually on port 6514."
          />
          {tls && (
            <>
              <SelectField
                label="Check of the server"
                options={TLS_AUTH_MODES.slice(1)}
                empty="Default (none)"
                {...field('authMode')}
                value={authMode === 'anon' ? '' : authMode}
                hint="certvalid needs a certificate of the CA below, name and fingerprint also look at whose it is. Without a check, somebody else can pretend to be the server."
              />
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <SuggestField
                  label="CA"
                  placeholder="none"
                  suggestions={cas}
                  {...field('caCertificate')}
                  error={errors.caCertificate}
                  hint="The certificate authority in the PKI that has signed the certificate of the server."
                />
                <SuggestField
                  label="Certificate"
                  placeholder="none"
                  suggestions={certificates}
                  {...field('certificate')}
                  hint="Proves to the server who this router is, if it asks for it."
                />
              </SimpleGrid>
              {authMode && authMode !== 'anon' && (
                <IssuerNote cas={[values.caCertificate.trim()]}>
                  the router trusts no server and sends nothing. Choose a CA that no other CA has signed.
                </IssuerNote>
              )}
              <ListField
                label="Expected names or fingerprints"
                placeholder="logs.example.com"
                {...field('permittedPeers')}
                check={quotesError}
                error={errors.permittedPeers}
                hint="Only used with name or fingerprint. A fingerprint looks like SHA1:E1:FA:…"
              />
            </>
          )}
        </Stack>
      </OptionalFieldset>
      <OptionalFieldset
        legend="Other options"
        empty={sourceAddress === '' && vrf === '' && !includeTimezone && !octetCounted}
      >
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Source address"
              placeholder="automatic"
              {...field('sourceAddress')}
              error={ipAddressError(sourceAddress)}
              hint="The address of the router that messages are sent from. Has to be set on an interface."
            />
            <VrfField {...field('vrf')} />
          </SimpleGrid>
          <CheckField
            label="Send the time with year and time zone"
            {...field('includeTimezone')}
            hint="In the newer format of RFC 5424, which the server has to know."
          />
          <CheckField
            label="Send the length of each message"
            {...field('octetCounted')}
            hint="Keeps messages with several lines together. Only useful with tcp, and the server has to know it."
          />
        </Stack>
      </OptionalFieldset>
    </>
  )
}
