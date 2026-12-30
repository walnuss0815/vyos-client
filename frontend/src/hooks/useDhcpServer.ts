import { useMemo } from 'react'
import { useOutletContext } from 'react-router-dom'
import { child, childEntries } from '../lib/configTree'
import { parseDhcpServer } from '../lib/serviceDhcpServerForm'
import { parseDhcpv6Server } from '../lib/serviceDhcpv6ServerForm'
import { useQueuedConfig } from './useQueuedConfig'

export interface DhcpScope {
  /** Where the services are in the configuration, see VrfScope. */
  base: string[]
  /** Empty for the router itself. */
  vrf: string
}

type DhcpService = 'dhcp-server' | 'dhcpv6-server'

const ROUTER: DhcpScope = { base: ['service'], vrf: '' }

/** Which DHCP server the page shows: that of the router itself or of a VRF. */
export function useDhcpScope(service: DhcpService = 'dhcp-server') {
  const { base, vrf } = useOutletContext<DhcpScope | undefined>() ?? ROUTER
  return {
    base,
    vrf,
    /** What the names of its parts begin with, such as "VRF red". */
    area: vrf && `VRF ${vrf}`,
    /** The same name, with the VRF before it if there is one. */
    inScope: (name: string) => (vrf ? `VRF ${vrf} ${name}` : name),
    /** The address of another page of the same server, such as "leases". */
    pageOf: (page: string) => `/service/${service}/${page}${vrf && `?vrf=${encodeURIComponent(vrf)}`}`,
  }
}

/** `server` is the one that the page shows, as it will be after the commit. The
 * configuration of all services is next to it. */
function useServer<T extends object>(service: DhcpService, parse: (node: unknown) => T) {
  const scope = useDhcpScope(service)
  const { base } = scope
  const { node, ...config } = useQueuedConfig(base.join(' '))
  const server = useMemo(
    () => node((services) => parse(child(services, service)), [...base, service]),
    [node, base, service, parse],
  )
  return { ...scope, ...config, node, server }
}

export function useDhcpServer() {
  const { server: dhcpServer, ...rest } = useServer('dhcp-server', parseDhcpServer)
  return { ...rest, dhcpServer }
}

export function useDhcpv6Server() {
  const { server: dhcpv6Server, ...rest } = useServer('dhcpv6-server', parseDhcpv6Server)
  return { ...rest, dhcpv6Server }
}

/** The servers of all VRFs by their name, that of the router itself under '',
 * and the interfaces that they need, after the commit. */
export function useAllDhcpServers(service: DhcpService) {
  const router = useQueuedConfig('service').node((services) => ({ server: child(services, service) }), ['service'])
  const { vrfs } = useQueuedConfig('vrf').node((tree) => ({ vrfs: childEntries(tree, 'name') }), ['vrf'])
  const { interfaces } = useQueuedConfig('interfaces').node((interfaces) => ({ interfaces }), ['interfaces'])
  const servers: Record<string, unknown> = Object.fromEntries([
    ['', router.server],
    ...vrfs.map(([name, tree]) => [name, child(child(tree, 'service'), service)]),
  ])
  return { servers, interfaces }
}
