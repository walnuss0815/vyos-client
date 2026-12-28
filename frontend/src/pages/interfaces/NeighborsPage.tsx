import { Badge, Loader, Stack, Text } from '@mantine/core'
import { useMemo, useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import LoadError from '../../components/LoadError'
import RefreshControl from '../../components/RefreshControl'
import Section from '../../components/Section'
import TextField from '../../components/TextField'
import { useLiveState } from '../../hooks/useLiveState'
import { sortByAddress } from '../../lib/addressOrder'
import { neighborState, type NeighborState } from '../../lib/neighborState'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import { getNeighbors, type Neighbor } from '../../lib/vyosApi'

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

const useNeighbors = (family: 'ipv4' | 'ipv6') =>
  useLiveState({ queryKey: ['neighbors', family], queryFn: () => getNeighbors(family) })

/** The devices that the router has found in its networks, on all interfaces,
 * also on those that aren't in the configuration. */
export default function NeighborsPage() {
  const ipv4 = useNeighbors('ipv4')
  const ipv6 = useNeighbors('ipv6')
  const [filter, setFilter] = useState('')

  const rows = useMemo(() => {
    const all = [...(ipv4.data?.neighbors ?? []), ...(ipv6.data?.neighbors ?? [])]
    // Link-local addresses can be the same on several interfaces.
    return sortByAddress(all.sort((a, b) => compareNames(a.interface, b.interface)))
  }, [ipv4.data, ipv6.data])

  const text = filter.trim().toLowerCase()
  const shown = text ? rows.filter((neighbor) => matches(neighbor, text)) : rows
  const count = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'neighbor' : 'neighbors'}`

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
          <Stack gap="xs">
            <TextField
              label="Filter"
              type="search"
              placeholder="Part of an address, MAC address or interface"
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
              rowKey={(neighbor) => `${neighbor.address} ${neighbor.interface}`}
              columns={columns}
              limit={MAX_ROWS}
              empty={text ? 'No neighbor matches the filter.' : 'No neighbors found.'}
            />
          </Stack>
        </Section>
      ) : (
        !(ipv4.isError && ipv6.isError) && <Loader size="sm" role="status" aria-label="Loading" />
      )}
    </>
  )
}

function matches(neighbor: Neighbor, text: string): boolean {
  return [neighbor.address, neighbor.macAddress, neighbor.interface].some((value) => value.toLowerCase().includes(text))
}
