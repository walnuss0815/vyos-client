import { useMemo } from 'react'
import { useOutletContext } from 'react-router-dom'
import { child } from '../lib/configTree'
import { dhcpServerPath, parseDhcpServer } from '../lib/serviceDhcpServerForm'
import { useQueuedConfig } from './useQueuedConfig'

export interface DhcpScope {
  /** Where the services are in the configuration, see VrfScope. */
  base: string[]
  /** Empty for the router itself. */
  vrf: string
}

const ROUTER: DhcpScope = { base: ['service'], vrf: '' }

/** Which DHCP server the page shows: that of the router itself or of a VRF. */
export function useDhcpScope() {
  const { base, vrf } = useOutletContext<DhcpScope | undefined>() ?? ROUTER
  return {
    base,
    vrf,
    /** What the names of its parts begin with, such as "VRF red". */
    area: vrf && `VRF ${vrf}`,
    /** The same name, with the VRF before it if there is one. */
    inScope: (name: string) => (vrf ? `VRF ${vrf} ${name}` : name),
    /** The address of another page of the same server, such as "leases". */
    pageOf: (page: string) => `/service/dhcp-server/${page}${vrf && `?vrf=${encodeURIComponent(vrf)}`}`,
  }
}

/** The DHCP server that the page shows, as it will be after the commit, with
 * the configuration of all services next to it. */
export function useDhcpServer() {
  const scope = useDhcpScope()
  const { base } = scope
  const { node, ...config } = useQueuedConfig(base.join(' '))
  const dhcpServer = useMemo(
    () => node((service) => parseDhcpServer(child(service, 'dhcp-server')), dhcpServerPath(base)),
    [node, base],
  )
  return { ...scope, ...config, node, dhcpServer }
}
