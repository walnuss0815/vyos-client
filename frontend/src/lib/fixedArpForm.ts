import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { ipAddressError } from './fieldChecks'
import type { AccessAddresses, ConfigOp } from './vyosApi'

export interface FixedArpEntry {
  address: string
  interface: string
  mac: string
  description: string
}

const FIELDS: FieldPaths<Pick<FixedArpEntry, 'mac' | 'description'>> = {
  mac: ['mac'],
  description: ['description'],
}

export const BLANK_ARP_ENTRY: FixedArpEntry = { address: '', interface: '', mac: '', description: '' }

/** Also delete an entry by this path, not the empty node above it: VyOS 2025.11
 * goes on using the entries of a node that is deleted as a whole. */
export const fixedArpPath = ({ interface: iface, address }: Pick<FixedArpEntry, 'interface' | 'address'>) => [
  ...['protocols', 'static', 'arp', 'interface', iface.trim()],
  ...['address', address.trim()],
]

/** Reads the entries from the configuration below `protocols`. */
export function parseFixedArp(protocols: unknown): FixedArpEntry[] {
  return childEntries(child(child(protocols, 'static'), 'arp'), 'interface').flatMap(([iface, node]) =>
    childEntries(node, 'address').map(([address, entry]) => ({
      ...readFields(entry, BLANK_ARP_ENTRY, FIELDS),
      address,
      interface: iface,
    })),
  )
}

export const fixedArpToOps = (before: FixedArpEntry | undefined, after: FixedArpEntry): ConfigOp[] =>
  fieldOps(fixedArpPath(after), before ?? BLANK_ARP_ENTRY, after, FIELDS)

/** What a wrong MAC address for `address` would cut off. `host` is where the
 * browser finds this app. */
export function arpWarning(
  address: string,
  { client, clientGateways, gateways, host, incomplete }: Pick<AccessAddresses, 'client' | 'clientGateways' | 'gateways' | 'incomplete'> & { host: string },
): string | undefined {
  const wanted = address.trim()
  if (!wanted) return
  if (wanted === client) {
    return 'This is the address of your own device. With a wrong MAC address, you lose access to this app. Use Safe apply for the commit.'
  }
  if (wanted === host) {
    return 'This app runs at this address. With a wrong MAC address, it loses the connection to the router. Use Safe apply for the commit.'
  }
  if (gateways.includes(wanted)) {
    return 'This is the gateway of the default route. With a wrong MAC address, or when the gateway is replaced, the router loses its internet access, and you can lose access to this app. Use Safe apply for the commit.'
  }
  if (clientGateways.includes(wanted)) {
    return 'The router reaches your own device through this address. With a wrong MAC address, you lose access to this app. Use Safe apply for the commit.'
  }
  if (incomplete && !ipAddressError(wanted, 'IPv4')) {
    return 'It is not known whether your access depends on this address. If it is your own device or a gateway, a wrong MAC address cuts off the access to this app. Use Safe apply for the commit.'
  }
}

export interface NeighborProxy {
  address: string
  interfaces: string[]
}

export const neighborProxyPath = (address: string) => [
  ...['protocols', 'static', 'neighbor-proxy'],
  address.includes(':') ? 'nd' : 'arp',
  address.trim(),
]

const PROXY_FIELDS: FieldPaths<Omit<NeighborProxy, 'address'>> = { interfaces: ['interface'] }

export const parseNeighborProxies = (protocols: unknown): NeighborProxy[] =>
  ['arp', 'nd'].flatMap((family) =>
    childEntries(child(child(protocols, 'static'), 'neighbor-proxy'), family).map(([address, node]) => ({
      ...readFields(node, { interfaces: [] as string[] }, PROXY_FIELDS),
      address,
    })),
  )

export const neighborProxyToOps = (before: NeighborProxy | undefined, after: NeighborProxy): ConfigOp[] =>
  fieldOps(neighborProxyPath(after.address), before ?? { interfaces: [] }, after, PROXY_FIELDS)
