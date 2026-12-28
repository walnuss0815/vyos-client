import { asString, child } from '../lib/configTree'
import { isPublicAddress } from '../lib/tunnelAddresses'
import { useInterfaces } from './useInterfaces'
import { useQueuedConfig } from './useQueuedConfig'

/** How the router can probably be reached from the internet, best guess
 * first: its public addresses and its full host name. */
export function useRouterAddresses(): string[] {
  const interfaces = useInterfaces().data ?? []
  const system = useQueuedConfig('system').data?.data
  const domain = asString(child(system, 'domain-name'))
  const addresses = interfaces
    .flatMap((iface) => iface.addresses)
    .filter(({ address, scope }) => scope === 'global' && isPublicAddress(address))
    .map(({ address }) => address)
  return [
    ...addresses.filter((address) => !address.includes(':')),
    ...(domain ? [`${asString(child(system, 'host-name')) ?? 'vyos'}.${domain}`] : []),
    ...addresses.filter((address) => address.includes(':')),
  ]
}
