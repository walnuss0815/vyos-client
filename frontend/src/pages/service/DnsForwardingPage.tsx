import { Button, Fieldset, Paper, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import CheckField from '../../components/CheckField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import FormDrawer from '../../components/FormDrawer'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import DnsForwardingOptions from '../../components/service/DnsForwardingOptions'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import StatusPanel from '../../components/StatusPanel'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { useDnsForwardingStatus } from '../../hooks/useServiceStatus'
import { child } from '../../lib/configTree'
import { ipAddressError, listenAddressError, newNameError, numberError, prefixError } from '../../lib/fieldChecks'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import {
  BLANK_DNS_DOMAIN,
  dnsDomainPath,
  dnsDomainToOps,
  dnsForwardingPath,
  dnsForwardingToOps,
  DNSSEC_MODES,
  parseDnsDomains,
  type DnsDomain,
  type DnsDomainValues,
  type DnsForwardingConfig,
  type DnsForwardingValues,
  type NameServer,
} from '../../lib/serviceDnsForwardingForm'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const NAME = 'DNS forwarding'

const columns: Column<DnsDomain>[] = [
  { label: 'Domain', render: (domain) => domain.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  {
    label: 'Name servers',
    render: (domain) => domain.nameServers.map(({ address, port }) => address + (port && ` port ${port}`)).join(', '),
    mono: true,
  },
  { label: 'DNSSEC', render: (domain) => (domain.noDnssec ? 'not expected' : '') },
]

export default function DnsForwardingPage() {
  const { dnsForwarding, rows, loaded, isError } = useServiceConfig()
  const domains = rows(
    (service) => parseDnsDomains(child(child(service, 'dns'), 'forwarding')),
    (domain) => dnsDomainPath(domain.name),
  )
  const [form, setForm] = useState<{ domain?: DnsDomain }>()
  const status = useDnsForwardingStatus(dnsForwarding.committed.enabled)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch
        name={NAME}
        path={dnsForwardingPath()}
        service={dnsForwarding}
        start={(onClose) => <ForwardingForm config={dnsForwarding} onClose={onClose} />}
      >
        {dnsForwarding.committed.enabled && (
          <StatusPanel title="Cache" query={status} error="Failed to load the state of the cache.">
            {({ entries, maxEntries, size }) => (
              <Paper withBorder px="md" py="xs">
                <Text size="sm">
                  {entries.toLocaleString('en')} of at most {maxEntries.toLocaleString('en')} entries
                  {size && `, ${size}`}
                </Text>
              </Paper>
            )}
          </StatusPanel>
        )}
        <Section title="Settings">
          <ForwardingForm config={dnsForwarding} />
        </Section>
        <Section
          title="Forwarded domains"
          help="Questions about these domains go to servers of their own, such as those of a company network."
          action={<Button onClick={() => setForm({})}>Add domain</Button>}
        >
          <DataTable
            rows={domains}
            rowKey={(domain) => domain.name}
            columns={columns}
            actions={(domain) => {
              const target = `DNS domain ${domain.name}`
              return (
                <>
                  {domain.queued !== 'deleted' && (
                    <RowAction kind="edit" target={target} onClick={() => setForm({ domain })} />
                  )}
                  <DeleteAction row={domain} path={dnsDomainPath(domain.name)} target={target} />
                </>
              )
            }}
            empty="No domains yet."
          />
        </Section>
      </ServiceSwitch>
      {form && <DomainForm domain={form.domain} domains={domains} onClose={() => setForm(undefined)} />}
    </LoadState>
  )
}

interface DomainFormProps {
  /** undefined = adding a new domain. */
  domain?: DnsDomain
  domains: Queued<DnsDomain>[]
  onClose: () => void
}

function DomainForm({ domain, domains, onClose }: DomainFormProps) {
  const [nameInput, setNameInput] = useState(domain?.name ?? '')
  const [values, setValues] = useState<DnsDomainValues>(domain ?? BLANK_DNS_DOMAIN)

  const name = nameInput.trim()
  const ops = dnsDomainToOps(name, domain, values)

  return (
    <FormDrawer
      title={domain ? `Edit DNS domain ${name}` : 'Add DNS domain'}
      dirty={ops.length > 0 || (!domain && name !== '')}
      onSubmit={() => queueChanges(ops, { kind: domain ? 'changed' : 'new', text: `DNS domain ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Domain"
            required={!domain}
            disabled={!!domain}
            data-autofocus={domain ? undefined : true}
            placeholder="corp.example.com"
            value={nameInput}
            onChange={setNameInput}
            error={
              !domain &&
              (submitted || name) &&
              (newNameError(name, domains) ??
                (!/^[A-Za-z0-9][-.A-Za-z0-9]*$/.test(name) && 'Enter a domain like corp.example.com.'))
            }
          />
          <NameServersField
            entries={values.nameServers}
            onChange={(nameServers) => setValues((v) => ({ ...v, nameServers }))}
            submitted={submitted}
            error={submitted && values.nameServers.length === 0 && 'Add at least one name server.'}
          />
          <CheckField
            label="Domain has no DNSSEC"
            value={values.noDnssec}
            onChange={(noDnssec) => setValues((v) => ({ ...v, noDnssec }))}
            hint="Needed for internal domains that aren't signed. Otherwise their answers can be rejected as forged."
          />
          <CheckField
            label="Servers look up the whole answer"
            value={values.recursionDesired}
            onChange={(recursionDesired) => setValues((v) => ({ ...v, recursionDesired }))}
            hint="For servers that forward questions themselves. Leave it off if they are responsible for the domain."
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

interface NameServersFieldProps {
  entries: NameServer[]
  onChange: (entries: NameServer[]) => void
  submitted: boolean
  error?: string | false
}

function NameServersField({ entries, onChange, submitted, error }: NameServersFieldProps) {
  return (
    <EntriesField
      legend="Name servers"
      entryName="name server"
      entries={entries}
      onChange={onChange}
      blank={() => ({ address: '', port: '' })}
      error={error}
    >
      {({ address, port }, change, isNew) => (
        <SimpleGrid cols={2} spacing="xs">
          <EntryNameField
            label="Address"
            names={entries.map((entry) => entry.address)}
            value={address}
            onChange={(address) => change({ address })}
            isNew={isNew}
            submitted={submitted}
            placeholder="192.0.2.53"
            check={ipAddressError}
          />
          <TextField
            label="Port"
            inputMode="numeric"
            placeholder="53"
            value={port}
            onChange={(port) => change({ port })}
            error={numberError(port, 1, 65535)}
          />
        </SimpleGrid>
      )}
    </EntriesField>
  )
}

function ForwardingForm({ config, onClose }: { config: QueuedNode<DnsForwardingConfig>; onClose?: () => void }) {
  const interfaceNames = useInterfaceNames()

  return (
    <SettingsForm<DnsForwardingValues>
      target={NAME}
      saved={config}
      committed={config.committed}
      toOps={dnsForwardingToOps}
      onClose={onClose}
      long
    >
      {({ values, update, submitted, hasField }) => {
        const field = <K extends keyof DnsForwardingValues>(key: K) => ({
          value: values[key],
          onChange: (value: DnsForwardingValues[K]) => update(key, value),
        })
        return (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
              <ListField
                label="Listen addresses"
                required
                placeholder="192.0.2.1"
                {...field('listenAddresses')}
                check={listenAddressError}
                error={submitted && values.listenAddresses.length === 0 && 'Enter an address of the router.'}
                hint="Addresses of the router that devices ask."
              />
              <ListField
                label="Allowed networks"
                required
                placeholder="192.0.2.0/24"
                {...field('allowFrom')}
                check={(value) => prefixError(value, value.includes(':'))}
                error={submitted && values.allowFrom.length === 0 && 'Enter the network of your devices.'}
                hint="Only your own networks. If the whole internet may ask, the router can be abused for attacks on others."
              />
              <TextField
                label="Port"
                inputMode="numeric"
                placeholder="53"
                {...field('port')}
                error={numberError(values.port, 1, 65535)}
              />
            </SimpleGrid>
            <NameServersField
              entries={values.nameServers}
              onChange={field('nameServers').onChange}
              submitted={submitted}
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <ListField
                label="Name servers from DHCP on"
                placeholder="none"
                suggestions={interfaceNames}
                {...field('dhcpInterfaces')}
                hint="Interfaces that get their address with DHCP. The servers that come with it, such as those of your provider, are asked too."
              />
              <ListField
                label="Source addresses"
                placeholder="automatic"
                {...field('sourceAddresses')}
                check={ipAddressError}
                hint="Addresses of the router that it asks the name servers from."
              />
            </SimpleGrid>
            <CheckField
              label="Also use the name servers of the router"
              {...field('useSystem')}
              hint="Those from System > General. If there are no name servers at all, the router finds the answers on its own, starting at the root servers."
            />
            <Fieldset legend="Answers">
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                  <SelectField
                    label="DNSSEC"
                    options={DNSSEC_MODES}
                    empty="Default (process-no-validate)"
                    {...field('dnssec')}
                    hint="validate rejects forged answers for everyone, process only for devices that ask for it, and log-fail also logs them. process-no-validate checks nothing."
                  />
                  <TextField
                    label="Cache entries"
                    inputMode="numeric"
                    placeholder="10000"
                    {...field('cacheSize')}
                    error={numberError(values.cacheSize, 0, 2147483647)}
                    hint="How many answers are remembered."
                  />
                  <TextField
                    label="Missing names (seconds)"
                    inputMode="numeric"
                    placeholder="3600"
                    {...field('negativeTtl')}
                    error={numberError(values.negativeTtl, 0, 7200)}
                    hint="How long the answer that a name doesn't exist is remembered."
                  />
                </SimpleGrid>
                <CheckField
                  label="Ignore the router's own host names"
                  {...field('ignoreHostsFile')}
                  hint="Otherwise, the static host names from System > General are answered too."
                />
                <CheckField
                  label="Forward questions about private addresses"
                  {...field('noServeRfc1918')}
                  hint="Looks up names for addresses like 192.168.1.10 at the name servers. Otherwise, the router says itself that there are none."
                />
              </Stack>
            </Fieldset>
            <DnsForwardingOptions values={values} update={update} submitted={submitted} hasField={hasField} />
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
