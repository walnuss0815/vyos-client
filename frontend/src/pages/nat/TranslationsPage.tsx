import { Group, SegmentedControl, Text } from '@mantine/core'
import { useState } from 'react'
import DataTable, { type Column } from '../../components/DataTable'
import LoadButton from '../../components/LoadButton'
import Section from '../../components/Section'
import TextField from '../../components/TextField'
import NothingTracked from '../../components/diagnostics/NothingTracked'
import { useOnRequest } from '../../hooks/useOnRequest'
import { ipAddressError } from '../../lib/fieldChecks'
import { formatHits } from '../../lib/formatBytes'
import { formatDuration } from '../../lib/formatDuration'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import { getNATTranslations, type NATTranslation, type NATTranslations } from '../../lib/vyosApi'

type Kind = 'all' | 'source' | 'destination'

const KINDS: { value: Kind; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'source', label: 'Source' },
  { value: 'destination', label: 'Destination' },
]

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
  const [input, setInput] = useState('')
  const address = input.trim()
  const addressError = ipAddressError(input, 'IPv4')
  // Another filter needs another answer from VyOS, so it takes away the table.
  const query = useOnRequest(['nat-translations', kind, address], () =>
    getNATTranslations({ kind: kind === 'all' ? undefined : kind, address: address || undefined }),
  )

  return (
    <Section
      title="Active translations"
      help="The connections that the router translates now. The source is who opened the connection, and an arrow shows the address after NAT. Sent is what the source sent, received are the answers. VyOS doesn't say which rule it was."
      action={
        <LoadButton
          query={query}
          label="Show translations"
          error="Failed to load the NAT translations."
          disabled={!!addressError}
        />
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!addressError && !query.isFetching) void query.refetch()
        }}
      >
        <Group align="flex-start" gap="sm" mb="sm">
          <TextField
            label="Address"
            placeholder="192.168.1.20"
            hint="Before or after NAT. Empty for all."
            value={input}
            onChange={setInput}
            error={addressError}
            w={{ base: '100%', xs: 300 }}
          />
          <SegmentedControl<Kind>
            aria-label="Kind of NAT"
            data={KINDS}
            value={kind}
            onChange={setKind}
            mt={{ base: 0, xs: 24 }}
          />
        </Group>
      </form>
      {query.data && <Translations {...query.data} />}
    </Section>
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
            `, only ${translations.length} of them are shown. Enter an address to find others.`}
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
          The router doesn't count the traffic of connections. To see it, set "system conntrack flow-accounting" in the
          Config Tree. It then counts for new connections.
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
