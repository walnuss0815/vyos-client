import { Badge } from '@mantine/core'
import { useMemo } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import type { Column } from '../../components/DataTable'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import RefreshControl from '../../components/RefreshControl'
import LeaseList from '../../components/service/LeaseList'
import { LEASES_REFRESH_SECONDS, useDhcpv6Leases } from '../../hooks/useDHCPLeases'
import { isNotConfigured } from '../../hooks/useLiveState'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { sortByAddress } from '../../lib/addressOrder'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import type { Dhcpv6Lease } from '../../lib/vyosApi'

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
    render: ({ device }) => device,
    compare: (a, b) => compareStrings(a.device, b.device),
    mono: true,
  },
  { label: 'Remaining', render: ({ remaining }) => remaining, mono: true },
]

export default function Dhcpv6LeasesPage() {
  const { dhcpv6Server, loaded, isError } = useServiceConfig()
  const { enabled, disabled } = dhcpv6Server.committed
  const isOn = enabled && !disabled
  // Without the configuration, it isn't known whether the server runs.
  const leases = useDhcpv6Leases(loaded ? isOn : isError)
  const isOff = (loaded && !isOn) || isNotConfigured(leases.error)
  const rows = useMemo(() => sortByAddress(leases.data ?? []), [leases.data])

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
          badges={({ delegated, state }) => (
            <>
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
          filterBy={({ address, hostname, device }) => [address, hostname, device]}
          filterPlaceholder="Part of an address, host name, MAC address or DUID"
          empty={isOff ? 'The DHCPv6 server is not running.' : 'No leases yet.'}
        />
      </LoadState>
    </>
  )
}
