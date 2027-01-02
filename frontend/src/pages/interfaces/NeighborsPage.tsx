import { Badge, Button } from '@mantine/core'
import { useMemo, useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import { type Column } from '../../components/DataTable'
import FilteredTable from '../../components/FilteredTable'
import { FixedArpForm, type ArpForm } from '../../components/interfaces/FixedArpEntries'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import MacAddress from '../../components/MacAddress'
import RefreshControl from '../../components/RefreshControl'
import QueuedBadge from '../../components/QueuedBadge'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useLiveState } from '../../hooks/useLiveState'
import { useNeighbors } from '../../hooks/useNeighbors'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { sortByAddress } from '../../lib/addressOrder'
import { fixedArpPath, parseFixedArp, type FixedArpEntry } from '../../lib/fixedArpForm'
import { isBridgeInterface } from '../../lib/interfaceType'
import { neighborState, type NeighborState } from '../../lib/neighborState'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import { getBridgeMacs, type BridgeMac, type Neighbor } from '../../lib/vyosApi'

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

/** The devices that the router has found in its networks, on all interfaces,
 * also on those that aren't in the configuration. */
export default function NeighborsPage() {
  const ipv4 = useNeighbors('ipv4')
  const ipv6 = useNeighbors('ipv6')
  const config = useQueuedConfig('protocols')
  const access = useAccessAddresses()
  const [form, setForm] = useState<ArpForm>()
  const hasBridge = !!useInterfaces().data?.some(({ name }) => isBridgeInterface(name))

  const rows = useMemo(() => {
    const all = [...(ipv4.data?.neighbors ?? []), ...(ipv6.data?.neighbors ?? [])]
    // Link-local addresses can be the same on several interfaces.
    return sortByAddress(all.sort((a, b) => compareNames(a.interface, b.interface)))
  }, [ipv4.data, ipv6.data])

  const bothFailed = ipv4.isError && ipv6.isError

  const fixed = config.rows<FixedArpEntry>(parseFixedArp, fixedArpPath)
  const fixedOf = (neighbor: Pick<Neighbor, 'address' | 'interface'>) =>
    fixed.find(({ address, interface: iface }) => address === neighbor.address && iface === neighbor.interface)

  /** Some routing protocols set such entries, which nobody has to take over. */
  const isFromVyos = (neighbor: Neighbor) =>
    config.loaded && neighborState(neighbor.state) === 'fixed' && !fixedOf(neighbor)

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

      {!bothFailed && ipv4.isError && <LoadError>Failed to load the IPv4 neighbors.</LoadError>}
      {!bothFailed && ipv6.isError && <LoadError>Failed to load the IPv6 neighbors.</LoadError>}
      {config.isError && <LoadError>Failed to load the fixed ARP entries.</LoadError>}
      <LoadState
        loaded={!!(ipv4.data || ipv6.data)}
        isError={bothFailed}
        error="Failed to load the neighbors."
      >
        <Section
          title="Neighbors"
          help="Devices in the networks of the router, from ARP and IPv6 neighbor discovery. Idle ones were not needed for a while, which is normal."
        >
          <FilteredTable
            rows={rows}
            rowKey={(neighbor) => `${neighbor.address} ${neighbor.interface}`}
            columns={columns}
            filterBy={(neighbor) => [neighbor.address, neighbor.macAddress, neighbor.vendor ?? '', neighbor.interface]}
            filterPlaceholder="Part of an address, MAC address, vendor or interface"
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
            empty="No neighbors found."
          />
        </Section>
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
          filterBy={({ macAddress, vendor, port, bridge }) => [macAddress, vendor ?? '', port, bridge]}
          filterPlaceholder="Part of a MAC address, vendor, port or bridge"
          empty="No devices found."
        />
      </LoadState>
    </Section>
  )
}
