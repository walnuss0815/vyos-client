import { SegmentedControl, Text } from '@mantine/core'
import { useMemo, useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import type { Column } from '../../components/DataTable'
import FilteredTable from '../../components/FilteredTable'
import RefreshControl from '../../components/RefreshControl'
import StatusPanel from '../../components/StatusPanel'
import { useLiveState } from '../../hooks/useLiveState'
import { formatHits } from '../../lib/formatBytes'
import { formatDuration } from '../../lib/formatDuration'
import { translationRows, type TranslationRow } from '../../lib/natTranslations'
import { compareNumbers, compareStrings } from '../../lib/sortable'
import { getNATTranslations, type NATTranslation, type NATTranslations } from '../../lib/vyosApi'

const KINDS = [
  { value: 'all', label: 'All' },
  { value: 'source', label: 'Source' },
  { value: 'destination', label: 'Destination' },
]

const isOfKind = (kind: string, { translatedSource, translatedDestination }: NATTranslation) =>
  kind === 'all' || !!(kind === 'source' ? translatedSource : translatedDestination)

const columns: Column<TranslationRow>[] = [
  {
    label: 'Source',
    render: ({ source, translatedSource }) => <Endpoint before={source} after={translatedSource} />,
    compare: (a, b) => compareNumbers(a.sourceOrder, b.sourceOrder),
    mono: true,
  },
  {
    label: 'Destination',
    render: ({ destination, translatedDestination }) => <Endpoint before={destination} after={translatedDestination} />,
    compare: (a, b) => compareNumbers(a.destinationOrder, b.destinationOrder),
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

const trafficColumns: Column<TranslationRow>[] = [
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

const markColumn: Column<TranslationRow> = {
  label: 'Mark',
  render: ({ mark }) => mark,
  compare: (a, b) => compareNumbers(Number(a.mark ?? 0), Number(b.mark ?? 0)),
  mono: true,
}

const zoneColumn: Column<TranslationRow> = {
  label: 'Zone',
  render: ({ zone }) => zone,
  compare: (a, b) => compareNumbers(Number(a.zone ?? 0), Number(b.zone ?? 0)),
  mono: true,
}

/** The connections that the router translates now, whichever rule does it. */
export default function TranslationsPage() {
  const query = useLiveState({ queryKey: ['nat-translations'], queryFn: getNATTranslations })

  return (
    <>
      <AreaAction>
        <RefreshControl />
      </AreaAction>

      <StatusPanel
        query={query}
        title="Active translations"
        help="The connections that the router translates now. The source is who opened the connection, and an arrow shows the address after NAT. Sent is what the source sent, received are the answers. VyOS doesn't say which rule it was."
        error="Failed to load the NAT translations."
      >
        {(data) => <Translations {...data} />}
      </StatusPanel>
    </>
  )
}

function Translations({ translations, listsTraffic }: NATTranslations) {
  const [kind, setKind] = useState('all')
  const all = useMemo(() => translationRows(translations), [translations])
  const rows = useMemo(() => all.filter((row) => isOfKind(kind, row)), [all, kind])
  const counted = all.some(({ sent }) => sent)

  return (
    <>
      <SegmentedControl aria-label="Kind of NAT" data={KINDS} value={kind} onChange={setKind} mb="xs" />
      {rows.length > 0 && (
        <Text size="xs" c="dimmed" mb="xs">
          {rows.length.toLocaleString('en')} active {rows.length === 1 ? 'translation' : 'translations'}
        </Text>
      )}
      <FilteredTable
        rows={rows}
        rowKey={({ index }) => String(index)}
        columns={[
          ...columns,
          ...(counted ? trafficColumns : []),
          ...(all.some(({ mark }) => mark) ? [markColumn] : []),
          ...(all.some(({ zone }) => zone) ? [zoneColumn] : []),
        ]}
        filterBy={({ source, translatedSource = '', destination, translatedDestination = '', protocol, state }) => [
          source,
          translatedSource,
          destination,
          translatedDestination,
          protocol,
          state,
        ]}
        filterPlaceholder="Part of an address, port, protocol or state"
        empty={kind === 'all' ? 'No active translations now.' : `No active ${kind} translations now.`}
      />
      {all.length > 0 && listsTraffic && !counted && (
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
