import { Badge, Loader, Stack, Text } from '@mantine/core'
import { useMemo, useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import RefreshControl from '../../components/RefreshControl'
import Section from '../../components/Section'
import TextField from '../../components/TextField'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useLiveState } from '../../hooks/useLiveState'
import { sortByAddress } from '../../lib/addressOrder'
import { isBridgeInterface } from '../../lib/interfaceType'
import { neighborState, type NeighborState } from '../../lib/neighborState'
import type { Queued } from '../../lib/queuedRows'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import { getBridgeMacs, getNeighbors, type BridgeMac, type Neighbor } from '../../lib/vyosApi'

/** A router can know thousands of devices. */
const MAX_ROWS = 200

const STATES: Record<NeighborState, { label: string; color: string }> = {
  reachable: { label: 'Reachable', color: 'green' },
  checking: { label: 'Checking', color: 'gray' },
  idle: { label: 'Idle', color: 'gray' },
  fixed: { label: 'Fixed', color: 'gray' },
  noAnswer: { label: 'No answer', color: 'yellow' },
  unknown: { label: 'Unknown', color: 'gray' },
}

type Row = Neighbor & { index: number }

const stateOf = (neighbor: Neighbor) => STATES[neighborState(neighbor.state)]

const columns: Column<Row>[] = [
  {
    label: 'Address',
    render: ({ address }) => address,
    compare: (a, b) => compareNumbers(a.index, b.index),
    mono: true,
  },
  {
    label: 'Interface',
    render: (neighbor) => neighbor.interface,
    compare: (a, b) => compareNames(a.interface, b.interface),
    mono: true,
  },
  {
    label: 'MAC address',
    render: ({ macAddress }) => macAddress,
    compare: (a, b) => compareStrings(a.macAddress, b.macAddress),
    mono: true,
  },
  {
    label: 'State',
    render: (neighbor) => <Badge color={stateOf(neighbor).color}>{stateOf(neighbor).label}</Badge>,
    compare: (a, b) => compareStrings(stateOf(a).label, stateOf(b).label),
  },
]

const macColumns: Column<BridgeMac>[] = [
  {
    label: 'MAC address',
    render: ({ macAddress }) => macAddress,
    compare: (a, b) => compareStrings(a.macAddress, b.macAddress),
    mono: true,
  },
  { label: 'Port', render: ({ port }) => port, compare: (a, b) => compareNames(a.port, b.port), mono: true },
  { label: 'Bridge', render: ({ bridge }) => bridge, compare: (a, b) => compareNames(a.bridge, b.bridge), mono: true },
]

const useNeighbors = (family: 'ipv4' | 'ipv6') =>
  useLiveState({ queryKey: ['neighbors', family], queryFn: () => getNeighbors(family) })

/** The devices that the router has found in its networks, on all interfaces,
 * also on those that aren't in the configuration. */
export default function NeighborsPage() {
  const ipv4 = useNeighbors('ipv4')
  const ipv6 = useNeighbors('ipv6')
  const hasBridge = !!useInterfaces().data?.some(({ name }) => isBridgeInterface(name))

  const rows = useMemo(() => {
    const all = [...(ipv4.data?.neighbors ?? []), ...(ipv6.data?.neighbors ?? [])]
    // Link-local addresses can be the same on several interfaces.
    return sortByAddress(all.sort((a, b) => compareNames(a.interface, b.interface)))
  }, [ipv4.data, ipv6.data])

  return (
    <>
      <AreaAction>
        <RefreshControl />
      </AreaAction>

      {ipv4.isError && <LoadError>Failed to load the IPv4 neighbors.</LoadError>}
      {ipv6.isError && <LoadError>Failed to load the IPv6 neighbors.</LoadError>}
      {ipv4.data || ipv6.data ? (
        <Section
          title="Neighbors"
          help="The devices in the networks of the router, from ARP and IPv6 neighbor discovery. Idle ones were not needed for a while, which is normal. If there is no answer, the device is off or the address isn't used."
        >
          <FilteredTable
            rows={rows}
            rowKey={(neighbor) => `${neighbor.address} ${neighbor.interface}`}
            columns={columns}
            texts={(neighbor) => [neighbor.address, neighbor.macAddress, neighbor.interface]}
            kind={['neighbor', 'neighbors']}
            placeholder="Part of an address, MAC address or interface"
          />
        </Section>
      ) : (
        !(ipv4.isError && ipv6.isError) && <Loader size="sm" role="status" aria-label="Loading" />
      )}
      {hasBridge && <BridgeDevices />}
    </>
  )
}

function BridgeDevices() {
  const { data, isError } = useLiveState({ queryKey: ['bridge-macs'], queryFn: getBridgeMacs })

  return (
    <Section
      title="Devices behind bridge ports"
      help="The port of a bridge that each device was last seen on. The bridge forgets devices that are quiet for a few minutes."
    >
      <LoadState loaded={data !== undefined} isError={isError} error="Failed to load the devices behind bridge ports.">
        <FilteredTable
          rows={data?.macs ?? []}
          rowKey={({ macAddress, port }) => `${macAddress} ${port}`}
          columns={macColumns}
          texts={({ macAddress, port, bridge }) => [macAddress, port, bridge]}
          kind={['device', 'devices']}
          placeholder="Part of a MAC address, port or bridge"
        />
      </LoadState>
    </Section>
  )
}

interface FilteredTableProps<T> {
  rows: Queued<T>[]
  rowKey: (row: T) => string
  columns: Column<T>[]
  /** What the filter looks at. */
  texts: (row: T) => string[]
  /** What a row is, for one and for several. */
  kind: [string, string]
  placeholder: string
}

function FilteredTable<T>({ rows, rowKey, columns, texts, kind: [one, many], placeholder }: FilteredTableProps<T>) {
  const [filter, setFilter] = useState('')
  const text = filter.trim().toLowerCase()
  const shown = text ? rows.filter((row) => texts(row).some((value) => value.toLowerCase().includes(text))) : rows
  const count = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`

  return (
    <Stack gap="xs">
      <TextField label="Filter" type="search" placeholder={placeholder} value={filter} onChange={setFilter} maw={400} />
      <Text size="xs" c="dimmed" role="status">
        {text ? `${shown.length.toLocaleString('en')} of ${count(rows.length)}` : count(rows.length)}
        {shown.length > MAX_ROWS && `, only the first ${MAX_ROWS} are shown. Use the filter to find the others.`}
      </Text>
      <DataTable
        rows={shown}
        rowKey={rowKey}
        columns={columns}
        limit={MAX_ROWS}
        empty={text ? `No ${one} matches the filter.` : `No ${many} found.`}
      />
    </Stack>
  )
}
