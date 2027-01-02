import { Badge, Button, Stack, Tooltip } from '@mantine/core'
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
import { ReservationFields } from '../../components/service/Dhcpv6Fields'
import LeaseList from '../../components/service/LeaseList'
import { LEASES_REFRESH_SECONDS, useDhcpv6Leases } from '../../hooks/useDHCPLeases'
import { useDhcpScope, useDhcpv6Server } from '../../hooks/useDhcpServer'
import { isNotConfigured } from '../../hooks/useLiveState'
import { useOps } from '../../hooks/useOps'
import { sortByAddress } from '../../lib/addressOrder'
import { child } from '../../lib/configTree'
import {
  canReserve,
  reservationFor,
  reservationOfLease,
  subnetOfLease,
  type PlacedDhcpv6Reservation,
  type PlacedDhcpv6Subnet,
} from '../../lib/dhcpv6Leases'
import type { Queued } from '../../lib/queuedRows'
import {
  dhcpv6ReservationPath,
  dhcpv6ReservationsToOps,
  dhcpv6SubnetPath,
  parseDhcpv6Networks,
} from '../../lib/serviceDhcpv6ServerForm'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import type { Dhcpv6Lease } from '../../lib/vyosApi'
import { queueChanges } from '../../store/pendingChanges'

type Row = Dhcpv6Lease & { index: number }

const columns: Column<Row>[] = [
  {
    label: 'Address',
    render: ({ address }) => address,
    compare: (a, b) => compareNumbers(a.index, b.index),
    mono: true,
  },
  {
    label: 'Host name',
    render: ({ hostname }) => hostname,
    compare: (a, b) => compareNames(a.hostname, b.hostname),
    mono: true,
  },
  {
    label: 'MAC address or DUID',
    render: ({ device, vendor }) => device && <MacAddress mac={device} vendor={vendor} />,
    compare: (a, b) => compareStrings(a.device, b.device),
    mono: true,
  },
  { label: 'Remaining', render: ({ remaining }) => remaining, mono: true },
]

export default function Dhcpv6LeasesPage() {
  const { base, vrf, dhcpv6Server, rows: configRows, loaded, isError } = useDhcpv6Server()
  const { enabled, disabled } = dhcpv6Server.committed
  const isOn = enabled && !disabled
  // Without the configuration, it isn't known whether the server runs.
  const leases = useDhcpv6Leases(loaded ? isOn : isError, vrf)
  const isOff = (loaded && !isOn) || isNotConfigured(leases.error)
  const rows = useMemo(() => sortByAddress(leases.data ?? []), [leases.data])
  const [form, setForm] = useState<FormTarget>()

  const { subnets, reservations } = useMemo(() => {
    const parse = (service: unknown): PlacedDhcpv6Subnet[] =>
      parseDhcpv6Networks(child(service, 'dhcpv6-server')).flatMap(({ name, subnets }) =>
        subnets.map((subnet) => ({ ...subnet, network: name })),
      )
    return {
      subnets: configRows(parse, ({ network, name }) => dhcpv6SubnetPath(base, network, name)).filter(
        ({ queued }) => queued !== 'deleted',
      ),
      reservations: configRows<PlacedDhcpv6Reservation>(
        (service) =>
          parse(service).flatMap(({ network, name, reservations }) =>
            reservations.map((reservation) => ({ ...reservation, network, subnet: name })),
          ),
        ({ network, subnet, name }) => dhcpv6ReservationPath(base, network, subnet, name),
      ),
    }
  }, [configRows, base])

  function actions(lease: Row) {
    const { reservation, isStatic } = reservationOfLease(lease, reservations)
    if (reservation?.queued === 'deleted') return null
    const subnet = reservation
      ? subnets.find(({ network, name }) => network === reservation.network && name === reservation.subnet)
      : subnetOfLease(lease, subnets)
    if (reservation && isStatic && subnet) {
      return (
        <RowAction
          kind="edit"
          target={`reservation ${reservation.name}`}
          onClick={() => setForm({ subnet, reservation })}
        />
      )
    }
    const problem = !subnet
      ? 'The subnet of this lease is not in the configuration.'
      : !canReserve(lease) && 'VyOS doesn\'t know the ID of this device.'
    return (
      <Tooltip label={problem} disabled={!problem}>
        <Button
          variant="subtle"
          size="compact-xs"
          aria-label={`Make static ${lease.address}`}
          onClick={subnet && !problem ? () => setForm({ lease, subnet, reservation }) : undefined}
          // Not `disabled`, which would also turn off the tooltip.
          {...(problem && { 'data-disabled': true, 'aria-disabled': true })}
        >
          Make static
        </Button>
      </Tooltip>
    )
  }

  function staticBadges(lease: Row) {
    const { reservation, isStatic } = reservationOfLease(lease, reservations)
    if (!reservation || !isStatic) return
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
        loaded={leases.data !== undefined || isOff}
        isError={leases.isError && !isOff}
        error="Failed to load the DHCPv6 leases."
      >
        <LeaseList
          leases={isOff ? [] : rows}
          rowKey={({ address }) => address}
          columns={columns}
          actions={actions}
          badges={({ delegated, state, ...lease }) => (
            <>
              {staticBadges({ delegated, state, ...lease })}
              {delegated && (
                <Badge color="blue" ff="text">
                  Delegated prefix
                </Badge>
              )}
              {state !== 'active' && (
                <Badge color="gray" ff="text">
                  {state || 'Unknown'}
                </Badge>
              )}
            </>
          )}
          filterBy={({ address, hostname, device, vendor }) => [address, hostname, device, vendor ?? '']}
          filterPlaceholder="Part of an address, host name, MAC address, vendor or DUID"
          empty="No leases found."
          notRunning={isOff ? `The DHCPv6 server${vrf && ` of VRF ${vrf}`} is not running.` : undefined}
        />
      </LoadState>

      {form && (
        <ReservationForm
          {...form}
          names={reservations
            .filter(({ network, subnet }) => network === form.subnet.network && subnet === form.subnet.name)
            .map(({ name }) => name)}
          onClose={() => setForm(undefined)}
        />
      )}
    </>
  )
}

interface FormTarget {
  /** What to reserve. undefined = editing the reservation. */
  lease?: Dhcpv6Lease
  subnet: PlacedDhcpv6Subnet
  /** What the device already has. */
  reservation?: Queued<PlacedDhcpv6Reservation>
}

function ReservationForm({ lease, subnet, reservation, names, onClose }: FormTarget & { names: string[]; onClose: () => void }) {
  const { base, inScope } = useDhcpScope('dhcpv6-server')
  const [initial] = useState(() => (lease ? reservationFor(lease, reservation) : reservation!))
  const [values, setValues] = useState(initial)

  const name = values.name.trim()
  const { ops, hasField } = useOps(
    () =>
      dhcpv6ReservationsToOps(base, subnet.network, subnet.name, reservation ? [reservation] : [], [values]),
    (clean) => setValues((v) => clean(v, reservation)),
  )

  return (
    <FormDrawer
      title={lease ? `Make ${lease.address} static` : `Edit reservation ${name}`}
      dirty={lease ? values !== initial : ops.length > 0}
      onSubmit={() =>
        queueChanges(ops, {
          kind: reservation ? 'changed' : 'new',
          text: inScope(`reservation ${name} in DHCPv6 network ${subnet.network}`),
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
            hasField={hasField}
            names={reservation ? names : [...names, values.name]}
            subnet={subnet.name}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}
