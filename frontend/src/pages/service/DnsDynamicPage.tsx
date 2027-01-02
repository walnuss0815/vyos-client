import { Button, Fieldset, Radio, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import RowAction from '../../components/RowAction'
import SecretField from '../../components/SecretField'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import DynamicDnsStatusPanel from '../../components/service/DynamicDnsStatusPanel'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import { descriptionError, hiddenLoginError, newNameError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import {
  BLANK_DYNAMIC_DNS,
  DYNAMIC_DNS_IP_VERSIONS,
  DYNAMIC_DNS_PROTOCOLS,
  dynamicDnsEntryPath,
  dynamicDnsEntryToOps,
  dynamicDnsSettingsToOps,
  parseDynamicDnsEntries,
  type DynamicDnsEntry,
  type DynamicDnsSettings,
  type DynamicDnsValues,
} from '../../lib/serviceDnsDynamicForm'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<DynamicDnsEntry>[] = [
  { label: 'Name', render: (entry) => entry.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Host names', render: (entry) => entry.hostNames.join(', '), mono: true },
  { label: 'Protocol', render: (entry) => entry.protocol, mono: true },
  { label: 'Address from', render: (entry) => (entry.web ? entry.webUrl || 'a website' : entry.interface), mono: true },
  { label: 'Description', render: (entry) => entry.description },
]

export default function DnsDynamicPage() {
  const { dnsDynamic, rows, data, loaded, isError } = useServiceConfig()
  const entries = rows(
    (service) => parseDynamicDnsEntries(child(child(service, 'dns'), 'dynamic')),
    (entry) => dynamicDnsEntryPath(entry.name),
  )
  const [form, setForm] = useState<{ entry?: DynamicDnsEntry }>()
  const addButton = <Button onClick={() => setForm({})}>Add entry</Button>

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <DynamicDnsStatusPanel entries={parseDynamicDnsEntries(child(child(data?.data, 'dns'), 'dynamic'))} />
      <AreaAction>{addButton}</AreaAction>
      <Section
        title="Entries"
        help="Tells a DNS provider the current address of the router, so that a name always leads to it."
      >
        <DataTable
          rows={entries}
          rowKey={(entry) => entry.name}
          columns={columns}
          actions={(entry) => {
            const target = `dynamic DNS ${entry.name}`
            return (
              <>
                {entry.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setForm({ entry })} />
                )}
                <DeleteAction row={entry} path={dynamicDnsEntryPath(entry.name)} target={target} />
              </>
            )
          }}
          empty="No dynamic DNS entries yet."
          emptyAction={addButton}
        />
      </Section>
      <Section title="Settings">
        <SettingsForm<DynamicDnsSettings>
          target="dynamic DNS"
          saved={dnsDynamic}
          committed={dnsDynamic.committed}
          toOps={dynamicDnsSettingsToOps}
        >
          {({ values, update }) => (
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Check every (seconds)"
                inputMode="numeric"
                placeholder="300"
                value={values.interval}
                onChange={(value) => update('interval', value)}
                error={numberError(values.interval, 60, 3600)}
                hint="How often the router looks whether its address has changed."
              />
              <VrfField value={values.vrf} onChange={(value) => update('vrf', value)} />
            </SimpleGrid>
          )}
        </SettingsForm>
      </Section>
      {form && <EntryForm entry={form.entry} entries={entries} onClose={() => setForm(undefined)} />}
    </LoadState>
  )
}

interface EntryFormProps {
  /** undefined = adding a new entry. */
  entry?: DynamicDnsEntry
  entries: Queued<DynamicDnsEntry>[]
  onClose: () => void
}

function EntryForm({ entry, entries, onClose }: EntryFormProps) {
  const [nameInput, setNameInput] = useState(entry?.name ?? '')
  const [values, setValues] = useState<DynamicDnsValues>(entry ?? BLANK_DYNAMIC_DNS)

  const name = nameInput.trim()
  const ops = dynamicDnsEntryToOps(name, entry, values)
  const usesKey = values.protocol.trim() === 'nsupdate'
  const { password, key, ttl, waitTime, expiryTime } = values
  const hasPassword = entry?.hasPassword ?? false
  const hasKey = entry?.hasKey ?? false

  function field<K extends keyof DynamicDnsValues>(key: K) {
    return {
      value: values[key],
      onChange: (value: DynamicDnsValues[K]) => setValues((v) => ({ ...v, [key]: value })),
    }
  }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: entry ? 'changed' : 'new',
      text: `dynamic DNS ${name}${description && `: ${description}`}`,
    })
  }

  return (
    <FormDrawer
      title={entry ? `Edit dynamic DNS ${name}` : 'Add dynamic DNS entry'}
      dirty={ops.length > 0 || (!entry && name !== '')}
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Name"
              required={!entry}
              locked={!!entry}
              data-autofocus={entry ? undefined : true}
              placeholder="home"
              value={nameInput}
              onChange={setNameInput}
              error={
                !entry &&
                (submitted || name) &&
                (newNameError(name, entries) ??
                  (!/^[-_a-zA-Z0-9]+$/.test(name) && 'Use only letters, digits, - and _.'))
              }
            />
            <TextField
              label="Description"
              data-autofocus={entry ? true : undefined}
              {...field('description')}
              error={descriptionError(values.description)}
            />
          </SimpleGrid>
          <ListField
            label="Host names"
            required
            placeholder="home.example.com"
            {...field('hostNames')}
            check={hostNameError}
            error={submitted && values.hostNames.length === 0 && 'Enter at least one host name.'}
          />

          <Fieldset legend="Provider">
            <Stack gap="xs">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <SuggestField
                  label="Protocol"
                  required
                  placeholder="cloudflare"
                  suggestions={DYNAMIC_DNS_PROTOCOLS}
                  {...field('protocol')}
                  error={submitted && !values.protocol.trim() && 'Enter a protocol.'}
                  hint="Mostly the name of the provider. Many others use dyndns2, and your own DNS server nsupdate."
                />
                <TextField
                  label="Server"
                  required={usesKey}
                  placeholder={usesKey ? 'ns1.example.com' : 'of the provider'}
                  {...field('server')}
                  error={submitted && usesKey && !values.server.trim() && 'Enter a server.'}
                  hint="Only if the provider doesn't use the usual server for its protocol."
                />
                <TextField
                  label="Zone"
                  placeholder="example.com"
                  {...field('zone')}
                  hint="The domain that the host names are in. Only some protocols need it, such as cloudflare, and others don't allow it."
                />
                <TextField
                  label="User name"
                  {...field('username')}
                  hint="Not needed by providers that only use a token."
                />
              </SimpleGrid>
              {!usesKey && (
                <SecretField
                  label="Password or token"
                  required
                  {...field('password')}
                  isSet={hasPassword}
                  path={[...dynamicDnsEntryPath(name), 'password']}
                  error={submitted && !hasPassword && !password?.trim() && 'Enter a password or token.'}
                />
              )}
              {(usesKey || hasKey) && (
                <SecretField
                  label="Key file"
                  required={usesKey}
                  readable
                  revealable
                  {...field('key')}
                  isSet={hasKey}
                  path={[...dynamicDnsEntryPath(name), 'key']}
                  placeholder="/config/auth/dns.key"
                  error={submitted && usesKey && !hasKey && !key?.trim() && 'Enter a path.'}
                  hint="The path of a file with the TSIG key on the router, below /config/auth."
                />
              )}
            </Stack>
          </Fieldset>

          <Fieldset legend="Address">
            <Stack gap="xs">
              <Radio.Group
                size="xs"
                label="Take it from"
                value={values.web ? 'web' : 'interface'}
                onChange={(value) => setValues((v) => ({ ...v, web: value === 'web' }))}
              >
                <Stack gap={6} mt={4}>
                  <Radio size="xs" value="interface" label="an interface of the router" />
                  <Radio size="xs" value="web" label="a website, if another router does NAT in front of this one" />
                </Stack>
              </Radio.Group>
              {values.web ? (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Website"
                    required={!!values.webSkip.trim()}
                    placeholder="automatic"
                    {...field('webUrl')}
                    error={hiddenLoginError(values.webUrl, entry?.webUrl) ?? webUrlError(values, submitted)}
                    hint="It has to answer with the address that the request came from."
                  />
                  <TextField
                    label="Skip until"
                    placeholder="nothing"
                    {...field('webSkip')}
                    hint="A text in the answer that comes right before the address."
                  />
                </SimpleGrid>
              ) : (
                <InterfaceField
                  label="Interface"
                  required
                  placeholder="eth0"
                  {...field('interface')}
                  error={submitted && !values.interface.trim() && 'Enter an interface.'}
                />
              )}
              <SelectField
                label="IP version"
                options={DYNAMIC_DNS_IP_VERSIONS}
                empty="Default (ipv4)"
                {...field('ipVersion')}
                hint="Not every protocol can do both at once."
              />
            </Stack>
          </Fieldset>

          <OptionalFieldset legend="Times" empty={[ttl, waitTime, expiryTime].every((text) => !text.trim())}>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="TTL (seconds)"
                inputMode="numeric"
                placeholder="of the provider"
                {...field('ttl')}
                error={numberError(ttl, 0, 2147483647)}
                hint="How long others remember the address. Only some protocols allow it."
              />
              <TextField
                label="Pause after an update (seconds)"
                inputMode="numeric"
                placeholder="automatic"
                {...field('waitTime')}
                error={numberError(waitTime, 60, 86400)}
              />
              <TextField
                label="Update at least every (seconds)"
                inputMode="numeric"
                placeholder="automatic"
                {...field('expiryTime')}
                error={
                  numberError(expiryTime, 300, 2160000) ??
                  (waitTime.trim() &&
                    expiryTime.trim() &&
                    Number(expiryTime) < Number(waitTime) &&
                    "Can't be shorter than the pause.")
                }
                hint="Even if the address stays the same."
              />
            </SimpleGrid>
          </OptionalFieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

function hostNameError(name: string) {
  if (/^([A-Za-z0-9][-.A-Za-z0-9]*[A-Za-z0-9]|[@*][-.A-Za-z0-9]*)$/.test(name)) return
  return 'Enter a name like home.example.com.'
}

function webUrlError({ webUrl, webSkip }: DynamicDnsValues, submitted: boolean) {
  const url = webUrl.trim()
  if (url) return !/^https?:\/\//.test(url) && 'Enter an address with http:// or https://.'
  return submitted && webSkip.trim() !== '' && 'Needed if you skip a part of the answer.'
}
