import { Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntriesField from '../../components/EntriesField'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { parseSyslogLocal, parseSyslogRemote, syslogLocalPath, syslogRemotePath } from '../../lib/systemParse'
import {
  localRuleFormToOps,
  remoteFormToOps,
  remoteToFormValues,
  type SyslogRuleFormValues,
} from '../../lib/systemSyslogForm'
import { SYSLOG_FACILITIES, SYSLOG_LEVELS, type SyslogFacilityRule, type SyslogRemoteHost } from '../../lib/systemTypes'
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
  const { rows, loaded, isError } = useQueuedConfig('system')
  const rules = rows(parseSyslogLocal, (rule) => syslogLocalPath('facility', rule.facility))
  const hosts = rows(parseSyslogRemote, (host) => syslogRemotePath(host.address))
  const [ruleForm, setRuleForm] = useState<{ rule?: SyslogFacilityRule }>()
  const [hostForm, setHostForm] = useState<{ host?: SyslogRemoteHost }>()

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <Section
        title="Local logging"
        help="Which messages the router keeps itself, in /var/log/messages."
        action={<Button onClick={() => setRuleForm({})}>Add rule</Button>}
      >
        <DataTable
          rows={rules}
          rowKey={(rule) => rule.facility}
          columns={localColumns}
          actions={(rule) => {
            const target = `local logging rule ${rule.facility}`
            return (
              <>
                {rule.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setRuleForm({ rule })} />
                )}
                <DeleteAction row={rule} path={syslogLocalPath('facility', rule.facility)} target={target} />
              </>
            )
          }}
          empty="No local logging rules yet."
        />
      </Section>

      <Section
        title="Remote logging"
        help="Servers that the router sends its messages to."
        action={<Button onClick={() => setHostForm({})}>Add server</Button>}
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
        />
      </Section>

      {ruleForm && <LocalRuleForm rule={ruleForm.rule} rules={rules} onClose={() => setRuleForm(undefined)} />}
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
    <SimpleGrid cols={2} spacing="xs">
      <SelectField
        label="Facility"
        required={isNew}
        disabled={!isNew}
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

interface LocalRuleFormProps {
  /** undefined = adding a new rule. */
  rule?: SyslogFacilityRule
  rules: Queued<SyslogFacilityRule>[]
  onClose: () => void
}

function LocalRuleForm({ rule, rules, onClose }: LocalRuleFormProps) {
  const [values, setValues] = useState({ facility: rule?.facility ?? '', level: rule?.level ?? '' })
  const { facility } = values
  const ops = localRuleFormToOps(rule, values)

  function facilityError(submitted: boolean) {
    if (!facility) return submitted && 'Choose a facility.'
    const existing = rules.find((other) => other.facility === facility)
    if (existing?.queued === 'deleted') return `Commit the deletion of ${facility} before you add it again.`
    if (existing) return `There already is a rule for ${facility}.`
  }

  return (
    <FormDrawer
      title={rule ? `Edit local logging rule ${facility}` : 'Add local logging rule'}
      dirty={rule ? ops.length > 0 : facility !== '' || values.level !== ''}
      onSubmit={() =>
        queueChanges(ops, {
          kind: rule ? 'changed' : 'new',
          text: `local logging rule ${facility}: ${values.level || 'err'}`,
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
  const [values, setValues] = useState(host ? remoteToFormValues(host) : { protocol: '', port: '', rules: [] })

  const address = addressInput.trim()
  const ops = remoteFormToOps(address, host, values)

  function addressError() {
    if (!address) return 'Enter an address.'
    if (!/^[A-Za-z0-9][-.A-Za-z0-9]*$/.test(address) && ipAddressError(address)) {
      return 'Enter an IP address or a host name.'
    }
    const existing = hosts.find((other) => other.address === address)
    if (existing?.queued === 'deleted') return `Commit the deletion of ${address} before you add it again.`
    if (existing) return `${address} already exists.`
  }

  function ruleError(facility: string, submitted: boolean) {
    if (!facility) return submitted && 'Choose a facility.'
    return values.rules.filter((rule) => rule.facility === facility).length > 1 && 'Already in the list.'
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
            disabled={!!host}
            placeholder="192.0.2.20"
            value={addressInput}
            onChange={setAddressInput}
            error={!host && (submitted || address) && addressError()}
          />
          <SimpleGrid cols={2} spacing="xs">
            <SelectField
              label="Protocol"
              data-autofocus={host ? true : undefined}
              options={['udp', 'tcp']}
              empty="Default (udp)"
              value={values.protocol}
              onChange={(protocol) => setValues((v) => ({ ...v, protocol }))}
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
        </Stack>
      )}
    </FormDrawer>
  )
}
