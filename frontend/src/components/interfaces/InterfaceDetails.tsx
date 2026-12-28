import { Group, Paper, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { useDhcpClientLeases } from '../../hooks/useDHCPLeases'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useLiveState } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { delegatedAddresses } from '../../lib/delegatedPrefix'
import type { PrefixRequest } from '../../lib/interfaceOptions'
import { formatValidity } from '../../lib/interfaceState'
import { getLinkChanges, type NetworkInterface } from '../../lib/vyosApi'
import InfoTooltip from '../InfoTooltip'
import LoadError from '../LoadError'

interface InterfaceDetailsProps {
  iface: NetworkInterface
  /** Whether it gets its address from a DHCP server on the router now, not
   * only after a commit. */
  dhcp: boolean
  /** The prefixes that it asks a provider for now. */
  prefixRequests?: PrefixRequest[]
}

/** The live state of one interface. Render it only while the user looks at
 * it: it costs requests of its own. */
export default function InterfaceDetails({ iface, dhcp, prefixRequests = [] }: InterfaceDetailsProps) {
  const { data: changes, isError } = useLiveState({
    queryKey: ['link-changes', iface.name],
    queryFn: () => getLinkChanges(iface.name),
  })

  return (
    <Paper component="section" aria-label="Live state" withBorder px="sm" py="xs">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
        <Row
          label="Link changes"
          help="Counted since the router started. Commits count too, so only a number that keeps growing points to a bad cable or the other end."
        >
          {changes ? (
            <>
              {changes.ups} × up, {changes.downs} × down
              {changes.lastChange && (
                <Text span inherit c="dimmed" className="block">
                  Last: {changes.lastChange}, router time
                </Text>
              )}
            </>
          ) : isError ? (
            'No information'
          ) : (
            '…'
          )}
        </Row>
      </dl>
      {(dhcp || prefixRequests.length > 0) && (
        <Text size="sm" fw={600} mt="xs" mb={4}>
          From the provider
        </Text>
      )}
      {dhcp && <ProviderLease iface={iface} />}
      {prefixRequests.length > 0 && <DelegatedNetworks requests={prefixRequests} />}
    </Paper>
  )
}

function DelegatedNetworks({ requests }: { requests: PrefixRequest[] }) {
  const { data: live } = useInterfaces()
  const { data: config } = useQueuedConfig('interfaces')
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
      {delegatedAddresses(requests, live ?? [], config?.data).map(({ name, addresses }) => (
        <Row key={name} label={`IPv6 on ${name}`} help="The router's own address in the part of the prefix that this network has got.">
          {addresses.join(', ') || (live ? 'None yet' : '…')}
        </Row>
      ))}
    </dl>
  )
}

function ProviderLease({ iface }: { iface: NetworkInterface }) {
  const { data: leases, isError, isFetching } = useDhcpClientLeases()
  const lease = leases?.find((candidate) => candidate.interface === iface.name)
  const validSeconds = iface.addresses.find(({ address }) => address === lease?.address)?.validSeconds

  function content() {
    if (lease?.active) {
      return (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
          <Row label="Address">{lease.address}</Row>
          <Row label="Router">{lease.routers.join(', ') || 'None'}</Row>
          <Row label="DNS servers">{lease.nameServers.join(', ') || 'None'}</Row>
          {lease.server && <Row label="DHCP server">{lease.server}</Row>}
          <Row label="Lease until">
            {lease.expiry || 'Unknown'}
            {validSeconds !== undefined && (
              <Text span inherit c="dimmed" className="block">
                Valid for another {formatValidity(validSeconds)}
              </Text>
            )}
          </Row>
        </dl>
      )
    }
    if (isError) return
    // The answer can be from before a commit.
    if (!leases || isFetching) return '…'
    if (lease) return `No valid address at the moment. The last one was ${lease.address}.`
    return iface.operState === 'down' ? 'No address, because the link is down.' : 'No DHCP server has answered yet.'
  }

  return (
    <>
      {isError && <LoadError>Failed to load the address from the provider.</LoadError>}
      <Text component="div" size="sm">
        {content()}
      </Text>
    </>
  )
}

function Row({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <>
      <Text component="dt" size="sm" c="dimmed">
        <Group component="span" gap={4} wrap="nowrap">
          {label}
          {help && <InfoTooltip text={help} />}
        </Group>
      </Text>
      <Text component="dd" size="sm" style={{ overflowWrap: 'anywhere' }}>
        {children}
      </Text>
    </>
  )
}
