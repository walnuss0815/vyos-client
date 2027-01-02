import { Alert, Badge, SimpleGrid } from '@mantine/core'
import EntriesField from '../../components/EntriesField'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import LoadState from '../../components/LoadState'
import SecretField from '../../components/SecretField'
import SelectField from '../../components/SelectField'
import DhcpServerNeeded from '../../components/service/DhcpServerNeeded'
import DnsUpdateFields from '../../components/service/DnsUpdateFields'
import Section from '../../components/Section'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useDhcpScope, useDhcpServer } from '../../hooks/useDhcpServer'
import {
  base64Error,
  BLANK_DNS_KEY,
  BLANK_DNS_ZONE,
  blankDnsZoneServer,
  DNS_KEY_ALGORITHMS,
  dnsKeyPath,
  dnsKeyToOps,
  dnsUpdatePath,
  dnsUpdateSettingsToOps,
  dnsZonePath,
  dnsZoneToOps,
  parseDnsKeys,
  parseDnsUpdates,
  parseDnsUpdateSettings,
  parseDnsZones,
  zoneName,
  type DnsKey,
  type DnsUpdateValues,
  type DnsZone,
  type DnsZoneKind,
} from '../../lib/dhcpDnsUpdateForm'
import { domainError, ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries, missingError, updateAll, type FormState } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'

export default function DhcpDnsUpdatesPage() {
  const { base, inScope, rows, node, loaded, isError } = useDhcpServer()
  const name = inScope('DNS updates')
  const updates = node(parseDnsUpdates, dnsUpdatePath(base))
  const settings = node(parseDnsUpdateSettings, dnsUpdatePath(base))
  const keys = rows(parseDnsKeys, ({ name }) => dnsKeyPath(base, name))
  const keyNames = keptEntries(keys).map(({ name }) => name)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <DhcpServerNeeded>
        <ServiceSwitch
          name={name}
          help="The DHCP server tells another DNS server the names and addresses of its devices. For the DNS forwarding of this router, use Names of the devices in DNS on the page Networks."
          path={dnsUpdatePath(base)}
          service={updates}
        >
          <ZoneList
            kind="forward-domain"
            title="Zones for names"
            help="The domains that the devices are in, and the DNS servers that are responsible for them. Only names in one of these zones are sent."
            placeholder="lan.example.com"
            rows={rows(
              (service) => parseDnsZones(service, 'forward-domain'),
              ({ name }) => dnsZonePath(base, 'forward-domain', name),
            )}
            keyNames={keyNames}
          />
          <ZoneList
            kind="reverse-domain"
            title="Zones for addresses"
            help="Lets others find the name of an address. The zone of 192.0.2.0/24 is 2.0.192.in-addr.arpa."
            placeholder="2.0.192.in-addr.arpa"
            rows={rows(
              (service) => parseDnsZones(service, 'reverse-domain'),
              ({ name }) => dnsZonePath(base, 'reverse-domain', name),
            )}
            keyNames={keyNames}
          />
          <KeyList keys={keys} />
          <Section
            title="Settings"
            help="A network or subnet can have settings of its own."
          >
            <SettingsForm<DnsUpdateValues>
              target={name}
              saved={settings}
              committed={settings.committed}
              toOps={(before, after) => dnsUpdateSettingsToOps(base, before, after)}
            >
              {({ values, update }) => <DnsUpdateFields values={values} onChange={updateAll<DnsUpdateValues>(update)} />}
            </SettingsForm>
          </Section>
        </ServiceSwitch>
      </DhcpServerNeeded>
    </LoadState>
  )
}

interface ZoneListProps {
  kind: DnsZoneKind
  title: string
  help: string
  placeholder: string
  rows: Queued<DnsZone>[]
  keyNames: string[]
}

function ZoneList({ kind, title, help, placeholder, rows, keyNames }: ZoneListProps) {
  const { base, area } = useDhcpScope()
  const noun = kind === 'forward-domain' ? 'zone for names' : 'zone for addresses'
  const ignored = keptEntries(rows).filter(({ name }) => !name.endsWith('.'))

  return (
    <>
      <EntryList
        title={title}
        help={help}
        noun={noun}
        area={area}
        rows={rows}
        path={(name) => dnsZonePath(base, kind, name)}
        columns={[
          { label: 'Zone', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
          {
            label: 'DNS servers',
            render: ({ servers }) =>
              servers.map(({ address, port }) => address + (port && ` port ${port}`)).join(', ') || 'none',
            mono: true,
          },
          { label: 'Key', render: ({ keyName }) => keyName || 'none', mono: true },
        ]}
        badges={({ name }) => !name.endsWith('.') && <Badge color="yellow">Never used</Badge>}
        form={(zone, onClose) => (
          <EntryDrawer
            noun={noun}
            area={area}
            entry={zone}
            blank={BLANK_DNS_ZONE}
            rows={rows}
            toOps={(before, after) => dnsZoneToOps(base, kind, before, after)}
            nameLabel="Zone"
            namePlaceholder={placeholder}
            checkName={(name) =>
              domainError(name) ?? (rows.some((row) => row.name === zoneName(name)) ? `${name} already exists. Enter another one.` : undefined)
            }
            onClose={onClose}
          >
            {(form) => <ZoneFields {...form} keyNames={keyNames} />}
          </EntryDrawer>
        )}
      />
      {ignored.length > 0 && (
        <Alert color="yellow" py="xs" mb="md">
          The server ignores zones without a dot at the end. Delete {ignored.map(({ name }) => name).join(', ')} and add it
          again: the app adds the dot.
        </Alert>
      )}
    </>
  )
}

function ZoneFields({ keyNames, ...form }: FormState<DnsZone> & { keyNames: string[] }) {
  const { values, update, submitted } = form
  const { vrf } = useDhcpScope()
  return (
    <>
      <SuggestField
        label="Key"
        placeholder="none"
        suggestions={keyNames}
        {...fieldOf(form)('keyName')}
        error={missingError(values.keyName.trim(), keyNames, 'key')}
        hint="Proves to the DNS server that the updates come from this router. Without one, the DNS server has to accept updates from its address."
      />
      <EntriesField
        legend="DNS servers"
        help={vrf ? 'They have to be reachable in the VRF.' : undefined}
        entryName="server"
        entries={values.servers}
        onChange={(servers) => update('servers', servers)}
        blank={() => blankDnsZoneServer(values.servers)}
      >
        {({ address, port }, change) => (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Address"
              required
              placeholder="192.0.2.53"
              value={address}
              onChange={(address) => change({ address })}
              error={ipAddressError(address) ?? (submitted && !address.trim() && 'Enter an address.')}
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
      {values.servers.length === 0 && (
        <Alert color="yellow" py="xs">
          VyOS accepts a zone without a DNS server, but then sends no updates at all, also not for the other zones.
        </Alert>
      )}
    </>
  )
}

function KeyList({ keys }: { keys: Queued<DnsKey>[] }) {
  const { base, inScope } = useDhcpScope()
  return (
    <EntryList
      title="Keys"
      help="A key (TSIG) has the same name, algorithm and secret here and on the DNS server."
      noun="key"
      area={inScope('DNS update')}
      rows={keys}
      path={(name) => dnsKeyPath(base, name)}
      columns={[
        { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
        { label: 'Algorithm', render: ({ algorithm }) => algorithm },
      ]}
      form={(key, onClose) => (
        <EntryDrawer
          noun="key"
          area={inScope('DNS update')}
          entry={key}
          blank={BLANK_DNS_KEY}
          rows={keys}
          toOps={(before, after) => dnsKeyToOps(base, before, after)}
          namePlaceholder="dhcp-updates"
          nameHint="Exactly as on the DNS server."
          checkName={(name) => (/^[\w-]+$/.test(name) ? undefined : 'Use only letters, digits, - and _.')}
          onClose={onClose}
        >
          {(form) => {
            const { algorithm, secret, hasSecret, name } = form.values
            const field = fieldOf(form)
            return (
              <>
                <SelectField
                  label="Algorithm"
                  required
                  options={DNS_KEY_ALGORITHMS}
                  empty="not chosen"
                  {...field('algorithm')}
                  error={form.submitted && !algorithm && 'Choose an algorithm.'}
                  hint="md5 and sha1 are outdated. Use them only if the DNS server knows nothing else."
                />
                <SecretField
                  label="Secret"
                  required
                  {...field('secret')}
                  isSet={hasSecret}
                  path={[...dnsKeyPath(base, name.trim()), 'secret']}
                  error={base64Error(secret ?? '') ?? (form.submitted && !hasSecret && !secret?.trim() && 'Enter the secret.')}
                  hint="The key itself, in Base64."
                />
              </>
            )
          }}
        </EntryDrawer>
      )}
    />
  )
}
