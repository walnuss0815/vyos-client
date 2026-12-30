import { useMemo } from 'react'
import { parseDhcpClasses } from '../lib/dhcpClassForm'
import { parseDnsUpdates } from '../lib/dhcpDnsUpdateForm'
import { dhcpServerPath } from '../lib/serviceDhcpServerForm'
import { useDhcpScope } from './useDhcpServer'
import { useQueuedConfig } from './useQueuedConfig'

/** What networks and subnets can use of the DHCP server's other settings,
 * after the commit. */
export function useDhcpServerParts() {
  const { base } = useDhcpScope()
  const { node } = useQueuedConfig(base.join(' '))
  return useMemo(() => {
    const { classNames, dnsUpdates } = node(
      (service) => ({
        classNames: parseDhcpClasses(service).map(({ name }) => name),
        dnsUpdates: parseDnsUpdates(service).enabled,
      }),
      dhcpServerPath(base),
    )
    return { classNames, dnsUpdates }
  }, [node, base])
}
