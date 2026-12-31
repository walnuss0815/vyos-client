import { Badge, Button, Stack, Text, Tooltip } from '@mantine/core'
import { useMemo, useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import type { Column } from '../../components/DataTable'
import FormDrawer from '../../components/FormDrawer'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import MacAddress from '../../components/MacAddress'
import QueuedBadge from '../../components/QueuedBadge'
import RefreshControl from '../../components/RefreshControl'
import RowAction from '../../components/RowAction'
import { ReservationFields } from '../../components/service/DhcpFields'
import LeaseList from '../../components/service/LeaseList'
import { LEASES_REFRESH_SECONDS, useDHCPLeases } from '../../hooks/useDHCPLeases'
import { useDhcpScope, useDhcpServer } from '../../hooks/useDhcpServer'
import { child } from '../../lib/configTree'
import {
  placedReservations,
  reservationFinder,
  suggestReservationName,
  type PlacedReservation,
} from '../../lib/dhcpLeases'
import { ipv4ToInt } from '../../lib/ipv4'
import type { Queued } from '../../lib/queuedRows'
import {
  blankDhcpReservation,
  dhcpReservationPath,
  dhcpReservationsToOps,
  dhcpSubnetPath,
  parseDhcpNetworks,
  type DhcpSubnet,
} from '../../lib/serviceDhcpServerForm'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import type { DHCPLease } from '../../lib/vyosApi'
import { queueChanges } from '../../store/pendingChanges'

const STATE_COLORS: Record<string, string> = { active: 'green', rejected: 'red', abandoned: 'red' }

const columns: Column<DHCPLease>[] = [
  {
    label: 'Address',
    render: (lease) => lease.ipAddress,
    compare: (a, b) => compareNumbers(ipv4ToInt(a.ipAddress) ?? 0, ipv4ToInt(b.ipAddress) ?? 0),
    mono: true,
  },
  {
    label: 'Host name',
    render: (lease) => lease.hostname.replace(/^-$/, ''),
    compare: (a, b) => compareNames(a.hostname, b.hostname),
    mono: true,
  },
  {
    label: 'MAC address',
    render: (lease) => lease.macAddress && <MacAddress mac={lease.macAddress} vendor={lease.vendor} />,
    compare: (a, b) => compareStrings(a.macAddress, b.macAddress),
    mono: true,
  },
  {
    label: 'State',
    render: ({ state }) => <Badge color={STATE_COLORS[state] ?? 'gray'}>{state}</Badge>,
    compare: (a, b) => compareStrings(a.state, b.state),
  },
  {
    label: 'Expires',
    render: (lease) => lease.leaseEnd,
    compare: (a, b) => compareStrings(a.leaseEnd, b.leaseEnd),
    mono: true,
  },
  { label: 'Remaining', render: (lease) => lease.remaining, mono: true },
]

type PlacedSubnet = DhcpSubnet & { network: string }

export default function DhcpLeasesPage() {
  const { base, vrf, dhcpServer, rows, loaded, isError } = useDhcpServer()
  const { enabled, disabled } = dhcpServer.committed
  const isRunning = enabled && !disabled
  // Without the configuration, it isn't known whether the server runs.
  const leases = useDHCPLeases(loaded ? isRunning : isError, vrf)
  const [form, setForm] = useState<{
    lease: DHCPLease
    subnet: PlacedSubnet
    reservation?: Queued<PlacedReservation>
  }>()

  const { subnets, reservations, findReservation } = useMemo(() => {
    const networks = (service: unknown) => parseDhcpNetworks(child(service, 'dhcp-server'))
    const reservations = rows(
      (service) => placedReservations(networks(service)),
      ({ network, subnet, name }) => dhcpReservationPath(base, network, subnet, name),
    )
    const subnets = rows<PlacedSubnet>(
      (service) => networks(service).flatMap(({ name, subnets }) => subnets.map((s) => ({ ...s, network: name }))),
      ({ network, name }) => dhcpSubnetPath(base, network, name),
    ).filter((subnet) => subnet.queued !== 'deleted')
    return { subnets, reservations, findReservation: reservationFinder(reservations) }
  }, [rows, base])

  const all = isRunning || !loaded ? (leases.data ?? []) : []

  function actions(lease: DHCPLease) {
    const reservation = findReservation(lease)
    if (reservation?.queued === 'deleted') return null
    const subnet = subnets.find(({ network, name }) => network === lease.pool && name === lease.subnet)
    if (reservation && subnet) {
      return (
        <RowAction
          kind="edit"
          target={`reservation ${reservation.name}`}
          onClick={() => setForm({ lease, subnet, reservation })}
        />
      )
    }
    // Not `disabled`, which would also turn off the tooltip.
    const inactive = subnet ? {} : { 'data-disabled': true, 'aria-disabled': true }
    return (
      <Tooltip label="The subnet of this lease is not in the configuration." disabled={!!subnet}>
        <Button
          variant="subtle"
          size="compact-xs"
          aria-label={`Make static ${lease.ipAddress}`}
          onClick={subnet && (() => setForm({ lease, subnet }))}
          {...inactive}
        >
          Make static
        </Button>
      </Tooltip>
    )
  }

  function badges(lease: DHCPLease) {
    const reservation = findReservation(lease)
    if (!reservation) return
    return (
      <>
        <Badge color="blue" ff="text">
          Static
        </Badge>
        {reservation.queued && <QueuedBadge kind={reservation.queued} />}
      </>
    )
  }

  return (
    <>
      <AreaAction>
        <RefreshControl fixedSeconds={LEASES_REFRESH_SECONDS} />
      </AreaAction>

      {isError && <LoadError>Failed to load service configuration.</LoadError>}
      <LoadState
        loaded={leases.data !== undefined || (loaded && !isRunning)}
        isError={leases.isError}
        error="Failed to load the DHCP leases."
      >
        <LeaseList
          leases={all}
          rowKey={(lease) => `${lease.ipAddress} ${lease.macAddress}`}
          columns={columns}
          badges={badges}
          actions={actions}
          filterBy={({ ipAddress, hostname, macAddress, vendor }) => [ipAddress, hostname, macAddress, vendor ?? '']}
          filterPlaceholder="Part of an address, host name, MAC address or vendor"
          empty={isRunning ? 'No leases yet.' : `The DHCP server${vrf && ` of VRF ${vrf}`} is not running.`}
        />
      </LoadState>

      {form && (
        <ReservationForm
          {...form}
          others={reservations.filter(
            ({ network, subnet, name }) =>
              network === form.subnet.network && subnet === form.subnet.name && name !== form.reservation?.name,
          )}
          onClose={() => setForm(undefined)}
        />
      )}
    </>
  )
}

interface ReservationFormProps {
  lease: DHCPLease
  subnet: PlacedSubnet
  /** undefined = making the lease static. */
  reservation?: PlacedReservation
  /** The other reservations of the subnet. */
  others: Queued<PlacedReservation>[]
  onClose: () => void
}

function ReservationForm({ lease, subnet, reservation, others, onClose }: ReservationFormProps) {
  const { base, inScope } = useDhcpScope()
  const [initial] = useState(
    () =>
      reservation ?? {
        ...blankDhcpReservation(),
        name: suggestReservationName(lease),
        mac: lease.macAddress,
        address: lease.ipAddress,
      },
  )
  const [values, setValues] = useState(initial)

  const name = values.name.trim()
  const ops = dhcpReservationsToOps(base, subnet.network, subnet.name, reservation ? [reservation] : [], [values])

  return (
    <FormDrawer
      title={reservation ? `Edit reservation ${name}` : `Make ${lease.ipAddress} static`}
      dirty={reservation ? ops.length > 0 : values !== initial}
      onSubmit={() =>
        queueChanges(ops, {
          kind: reservation ? 'changed' : 'new',
          text: inScope(`reservation ${name} in DHCP network ${subnet.network}`),
        })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <ReservationFields
            reservation={values}
            change={(changed) => setValues({ ...values, ...changed })}
            isNew={!reservation}
            submitted={submitted}
            others={others}
            subnet={subnet}
            autoFocus
          />
          <Text size="xs" c="dimmed">
            The device only uses another address after it has renewed its lease. To speed that up, reconnect or restart
            it.
          </Text>
        </Stack>
      )}
    </FormDrawer>
  )
}
