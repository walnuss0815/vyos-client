import { Anchor, Group, SegmentedControl, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import DataTable, { type Column } from '../../components/DataTable'
import LoadButton from '../../components/LoadButton'
import Section from '../../components/Section'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import NothingTracked from '../../components/diagnostics/NothingTracked'
import { useOnRequest } from '../../hooks/useOnRequest'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { formatHits } from '../../lib/formatBytes'
import { formatDuration } from '../../lib/formatDuration'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import {
  getNATTranslations,
  type NATTranslation,
  type NATTranslationFilter,
  type NATTranslations,
} from '../../lib/vyosApi'

type Kind = 'all' | 'source' | 'destination'

const KINDS: { value: Kind; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'source', label: 'Source' },
  { value: 'destination', label: 'Destination' },
]

const PROTOCOLS = ['tcp', 'udp', 'icmp', 'gre']

/** ICMP connections can look the same, so `index` is the key. */
type Row = NATTranslation & { index: number }

const columns: Column<Row>[] = [
  {
    label: 'Source',
    render: ({ source, translatedSource }) => <Endpoint before={source} after={translatedSource} />,
    compare: (a, b) => compareNames(a.source, b.source),
    mono: true,
  },
  {
    label: 'Destination',
    render: ({ destination, translatedDestination }) => <Endpoint before={destination} after={translatedDestination} />,
    compare: (a, b) => compareNames(a.destination, b.destination),
    mono: true,
  },
  {
    label: 'Protocol',
    render: ({ protocol }) => protocol,
    compare: (a, b) => compareStrings(a.protocol, b.protocol),
    mono: true,
  },
  {
    label: 'State',
    render: ({ state }) => state,
    compare: (a, b) => compareStrings(a.state, b.state),
    mono: true,
  },
  {
    label: 'Expires in',
    render: ({ expiresSeconds }) => expiresSeconds !== undefined && formatDuration(expiresSeconds),
    compare: (a, b) => compareNumbers(a.expiresSeconds ?? -1, b.expiresSeconds ?? -1),
  },
]

const trafficColumns: Column<Row>[] = [
  {
    label: 'Sent',
    render: ({ sent }) => sent && formatHits(sent),
    compare: (a, b) => compareNumbers(a.sent?.bytes ?? -1, b.sent?.bytes ?? -1),
  },
  {
    label: 'Received',
    render: ({ received }) => received && formatHits(received),
    compare: (a, b) => compareNumbers(a.received?.bytes ?? -1, b.received?.bytes ?? -1),
  },
]

/** The connections that the router translates now, whichever rule does it. */
export default function TranslationsPage() {
  const [kind, setKind] = useState<Kind>('all')
  const [address, setAddress] = useState('')
  const [port, setPort] = useState('')
  const [protocol, setProtocol] = useState('')
  const addressError = ipAddressError(address, 'IPv4')
  const portError = numberError(port, 1, 65535)
  const filter: NATTranslationFilter = {
    kind: kind === 'all' ? undefined : kind,
    address: address.trim() || undefined,
    port: Number(port) || undefined,
    protocol: protocol.trim() || undefined,
  }
  // Another filter needs another answer from VyOS, so it takes away the table.
  const query = useOnRequest(['nat-translations', filter], () => getNATTranslations(filter))

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void query.refetch()
      }}
    >
      <Section
        title="Active translations"
        help="The connections that the router translates now. The source is who opened the connection, and an arrow shows the address after NAT. Sent is what the source sent, received are the answers. VyOS doesn't say which rule it was."
        action={
          <LoadButton
            query={query}
            label="Show translations"
            error="Failed to load the NAT translations."
            disabled={!!(addressError || portError)}
            submits
          />
        }
      >
        <Group align="flex-start" gap="sm" mb="sm">
          <TextField
            label="Address"
            placeholder="192.168.1.20"
            hint="Before or after NAT. Empty for all."
            value={address}
            onChange={setAddress}
            error={addressError}
            w={{ base: '100%', xs: 220 }}
          />
          <TextField
            label="Port"
            placeholder="443"
            hint="Of either end, before or after NAT."
            value={port}
            onChange={setPort}
            error={portError}
            w={{ base: '100%', xs: 130 }}
          />
          <SuggestField
            label="Protocol"
            placeholder="tcp"
            suggestions={PROTOCOLS}
            value={protocol}
            onChange={setProtocol}
            w={{ base: '100%', xs: 130 }}
          />
          <SegmentedControl<Kind>
            aria-label="Kind of NAT"
            data={KINDS}
            value={kind}
            onChange={setKind}
            mt={{ base: 0, xs: 24 }}
          />
        </Group>
        {query.data && <Translations {...query.data} />}
      </Section>
    </form>
  )
}

function Translations({ tracked, total, translations, listsTraffic, countsTraffic }: NATTranslations) {
  if (tracked === 0) return <NothingTracked family="IPv4" />

  return (
    <>
      {total > 0 && (
        <Text size="xs" c="dimmed" mb="xs">
          {total.toLocaleString('en')} active {total === 1 ? 'translation' : 'translations'}
          {total > translations.length &&
            `, only ${translations.length} of them are shown. Use the filters to find others.`}
        </Text>
      )}
      <DataTable
        rows={translations.map((translation, index) => ({ ...translation, index }))}
        rowKey={({ index }) => String(index)}
        columns={countsTraffic ? [...columns, ...trafficColumns] : columns}
        empty="No active translations found."
      />
      {total > 0 && listsTraffic && !countsTraffic && (
        <Text size="xs" c="dimmed" mt="xs">
          The router doesn't count the traffic of connections. To see it, turn that on under{' '}
          <Anchor component={Link} to="/system/more/conntrack" inherit>
            Connection tracking
          </Anchor>
          . It then counts for new connections.
        </Text>
      )}
    </>
  )
}

function Endpoint({ before, after }: { before: string; after?: string }) {
  return (
    <span className="inline-block align-top whitespace-nowrap">
      {before}
      {after && (
        <span className="block text-accent-500">
          <span aria-hidden>→ </span>
          <span className="sr-only">after NAT </span>
          {after}
        </span>
      )}
    </span>
  )
}
