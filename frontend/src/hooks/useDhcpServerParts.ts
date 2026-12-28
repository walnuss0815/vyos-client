import { useMemo } from 'react'
import { parseDhcpClasses } from '../lib/dhcpClassForm'
import { parseDnsUpdates } from '../lib/dhcpDnsUpdateForm'
import { useQueuedConfig } from './useQueuedConfig'

/** What networks and subnets can use of the DHCP server's other settings,
 * after the commit. */
export function useDhcpServerParts() {
  const { node } = useQueuedConfig('service')
  return useMemo(() => {
    const { classNames, dnsUpdates } = node(
      (service) => ({
        classNames: parseDhcpClasses(service).map(({ name }) => name),
        dnsUpdates: parseDnsUpdates(service).enabled,
      }),
      ['service', 'dhcp-server'],
    )
    return { classNames, dnsUpdates }
  }, [node])
}
