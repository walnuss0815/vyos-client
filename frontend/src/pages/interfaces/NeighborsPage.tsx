import { Badge, Button, Loader, Stack, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type ReactNode } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import FixedArpEntries, { FixedArpForm, type ArpForm } from '../../components/interfaces/FixedArpEntries'
import NeighborProxies from '../../components/interfaces/NeighborProxies'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import MacAddress from '../../components/MacAddress'
import RefreshControl from '../../components/RefreshControl'
import QueuedBadge from '../../components/QueuedBadge'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import TextField from '../../components/TextField'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useLiveState } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { sortByAddress } from '../../lib/addressOrder'
import { ipv6ToInt } from '../../lib/ipv6'
import { fixedArpPath, neighborProxyPath, parseFixedArp, parseNeighborProxies, type FixedArpEntry } from '../../lib/fixedArpForm'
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
    render: ({ macAddress, vendor }) => macAddress && <MacAddress mac={macAddress} vendor={vendor} />,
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
    render: ({ macAddress, vendor }) => <MacAddress mac={macAddress} vendor={vendor} />,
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
  const config = useQueuedConfig('protocols')
  const access = useAccessAddresses()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<ArpForm>()
  const hasBridge = !!useInterfaces().data?.some(({ name }) => isBridgeInterface(name))

  const rows = useMemo(() => {
    const all = [...(ipv4.data?.neighbors ?? []), ...(ipv6.data?.neighbors ?? [])]
    // Link-local addresses can be the same on several interfaces.
    return sortByAddress(all.sort((a, b) => compareNames(a.interface, b.interface)))
  }, [ipv4.data, ipv6.data])

  const fixed = config.rows<FixedArpEntry>(parseFixedArp, fixedArpPath)
  const proxies = config.rows(parseNeighborProxies, ({ address }) => neighborProxyPath(address))
  const fixedOf = (neighbor: Pick<Neighbor, 'address' | 'interface'>) =>
    fixed.find(({ address, interface: iface }) => address === neighbor.address && iface === neighbor.interface)

  /** Some routing protocols set such entries, which nobody has to take over. */
  const isFromVyos = (neighbor: Neighbor) =>
    config.loaded && neighborState(neighbor.state) === 'fixed' && !fixedOf(neighbor)

  // After a commit, the last answer is from before it.
  const isOutdated = ipv4.isFetching && queryClient.getQueryState(['neighbors', 'ipv4'])?.isInvalidated
  const isMissing = (entry: Queued<FixedArpEntry>) =>
    !entry.queued &&
    !ipv4.isError &&
    !isOutdated &&
    ipv4.data !== undefined &&
    !ipv4.data.neighbors.some(
      (neighbor) =>
        neighbor.address === entry.address &&
        neighbor.interface === entry.interface &&
        neighborState(neighbor.state) === 'fixed',
    )

  const isNeighbor = (address: string, iface: string) =>
    rows.some(
      (neighbor) =>
        neighbor.interface === iface &&
        neighbor.macAddress !== '' &&
        (ipv6ToInt(neighbor.address) ?? neighbor.address) === (ipv6ToInt(address) ?? address),
    )

  function actions(neighbor: Neighbor) {
    const entry = fixedOf(neighbor)
    if (entry?.queued === 'deleted') return
    if (entry) {
      return (
        <RowAction
          kind="edit"
          target={`${neighbor.address} on ${neighbor.interface}`}
          onClick={() => setForm({ entry })}
        />
      )
    }
    if (!config.loaded || neighbor.address.includes(':') || !neighbor.macAddress || isFromVyos(neighbor)) return
    return (
      <Button
        variant="subtle"
        size="compact-xs"
        aria-label={`Make fixed ${neighbor.address} on ${neighbor.interface}`}
        onClick={() =>
          setForm({
            suggested: {
              address: neighbor.address,
              interface: neighbor.interface,
              mac: neighbor.macAddress,
              description: '',
            },
          })
        }
      >
        Make fixed
      </Button>
    )
  }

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
            texts={(neighbor) => [neighbor.address, neighbor.macAddress, neighbor.vendor ?? '', neighbor.interface]}
            kind={['neighbor', 'neighbors']}
            placeholder="Part of an address, MAC address, vendor or interface"
            badges={(neighbor) => {
              const queued = fixedOf(neighbor)?.queued
              return (
                <>
                  {queued && <QueuedBadge kind={queued} />}
                  {isFromVyos(neighbor) && <Badge color="gray">Set by VyOS</Badge>}
                </>
              )
            }}
            actions={actions}
          />
        </Section>
      ) : (
        !(ipv4.isError && ipv6.isError) && <Loader size="sm" role="status" aria-label="Loading" />
      )}
      <LoadState loaded={config.loaded} isError={config.isError} error="Failed to load the fixed ARP entries.">
        <FixedArpEntries entries={fixed} isMissing={isMissing} onOpen={setForm} />
        <NeighborProxies proxies={proxies} isNeighbor={isNeighbor} />
      </LoadState>
      {hasBridge && <BridgeDevices />}
      {form && <FixedArpForm {...form} entries={fixed} access={access} onClose={() => setForm(undefined)} />}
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
          texts={({ macAddress, vendor, port, bridge }) => [macAddress, vendor ?? '', port, bridge]}
          kind={['device', 'devices']}
          placeholder="Part of a MAC address, vendor, port or bridge"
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
  badges?: (row: T) => ReactNode
  actions?: (row: T) => ReactNode
}

function FilteredTable<T>({
  rows,
  texts,
  kind: [one, many],
  placeholder,
  ...tableProps
}: FilteredTableProps<T>) {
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
        {...tableProps}
        limit={MAX_ROWS}
        empty={text ? `No ${one} matches the filter.` : `No ${many} found.`}
      />
    </Stack>
  )
}
