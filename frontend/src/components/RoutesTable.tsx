import { Badge, Stack, Text } from '@mantine/core'
import { useMemo, useState } from 'react'
import { compareNumbers, compareStrings } from '../lib/sortable'
import type { Route } from '../lib/vyosApi'
import DataTable, { type Column } from './DataTable'
import TextField from './TextField'

/** Routers can have many thousand routes. */
const MAX_ROWS = 100

const PROTOCOL_COLORS: Record<string, string> = {
  connected: 'green',
  static: 'blue',
  bgp: 'yellow',
  ospf: 'yellow',
  ospf6: 'yellow',
  rip: 'yellow',
}

/** A prefix can have several routes, so its place in the list is the key. */
type Row = Route & { index: number }

const columns: Column<Row>[] = [
  {
    label: 'Prefix',
    render: (route) => (
      <span>
        {route.prefix}
        {route.selected && <span> *</span>}
      </span>
    ),
    compare: (a, b) => compareNumbers(a.index, b.index),
    mono: true,
  },
  {
    label: 'Protocol',
    render: ({ protocol }) => <Badge color={PROTOCOL_COLORS[protocol] ?? 'gray'}>{protocol}</Badge>,
    compare: (a, b) => compareStrings(a.protocol, b.protocol),
  },
  {
    label: 'Distance/Metric',
    render: (route) => `${route.distance}/${route.metric}`,
    compare: (a, b) => compareNumbers(a.distance, b.distance) || compareNumbers(a.metric, b.metric),
    mono: true,
  },
  {
    label: 'Next hop',
    render: ({ nexthops }) =>
      nexthops.length > 0
        ? nexthops.map(({ ip, interfaceName, directlyConnected }, i) => (
            <span key={i} className="block">
              {directlyConnected ? 'directly connected' : (ip ?? '—')}
              {interfaceName && ` via ${interfaceName}`}
            </span>
          ))
        : '—',
    mono: true,
  },
  {
    label: 'Uptime',
    render: (route) => route.uptime || '—',
    compare: (a, b) => compareNumbers(uptimeSeconds(a.uptime), uptimeSeconds(b.uptime)),
    mono: true,
  },
]

/** The live routes of one address family. */
export default function RoutesTable({ routes }: { routes: Route[] }) {
  const [filter, setFilter] = useState('')

  // The backend doesn't return them in a fixed order.
  const rows = useMemo(() => {
    const { compare } = new Intl.Collator(undefined, { numeric: true })
    return [...routes].sort((a, b) => compare(a.prefix, b.prefix)).map((route, index) => ({ ...route, index }))
  }, [routes])

  const text = filter.trim().toLowerCase()
  const shown = text ? rows.filter((route) => matches(route, text)) : rows
  const count = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'route' : 'routes'}`

  return (
    <Stack gap="xs">
      <TextField
        label="Filter"
        type="search"
        placeholder="Part of a prefix, protocol, next hop or interface"
        value={filter}
        onChange={setFilter}
        maw={400}
      />
      <Text size="xs" c="dimmed" role="status">
        {text ? `${shown.length.toLocaleString('en')} of ${count(rows.length)}` : count(rows.length)}
        {shown.length > MAX_ROWS && `, only the first ${MAX_ROWS} are shown. Use the filter to find the others.`}
      </Text>
      <DataTable
        rows={shown}
        rowKey={(route) => String(route.index)}
        columns={columns}
        sortedBy="Protocol"
        limit={MAX_ROWS}
        empty={text ? 'No route matches the filter.' : 'No routes found.'}
      />
    </Stack>
  )
}

function matches({ prefix, protocol, nexthops }: Route, text: string): boolean {
  return [prefix, protocol, ...nexthops.flatMap(({ ip, interfaceName }) => [ip, interfaceName])].some((value) =>
    value?.toLowerCase().includes(text),
  )
}

const UNIT_SECONDS: Record<string, number> = { y: 31536000, w: 604800, d: 86400, h: 3600, m: 60, s: 1 }

/** FRR writes 00:12:34, 1d02h34m, 3w2d05h or 1y02w3d. */
function uptimeSeconds(uptime = ''): number {
  const clock = /^(\d+):(\d+):(\d+)$/.exec(uptime)
  if (clock) return Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
  return [...uptime.matchAll(/(\d+)([ywdhms])/g)].reduce((sum, [, n, unit]) => sum + Number(n) * UNIT_SECONDS[unit], 0)
}
