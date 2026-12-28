import { asArray, child } from './configTree'
import { ipv6Groups } from './fieldChecks'
import type { PrefixRequest } from './interfaceOptions'
import { interfaceNode } from './interfaceParse'
import type { NetworkInterface } from './vyosApi'

/**
 * The addresses that the router took from the delegated prefixes, for each of
 * the networks that get a part. VyOS has no command for the prefix, but these
 * are the addresses that nobody has configured. `interfaces` is the
 * configuration on the router now.
 */
export function delegatedAddresses(
  requests: PrefixRequest[],
  live: NetworkInterface[],
  interfaces: unknown,
): { name: string; addresses: string[] }[] {
  const names = new Set(requests.flatMap(({ networks }) => networks.map(({ name }) => name)))
  return [...names].map((name) => {
    const node = interfaceNode(name, interfaces)
    const configured = asArray(child(node, 'address')).map((address) => groupsOf(address).join())
    const ownPrefixes = asArray(child(child(child(node, 'ipv6'), 'address'), 'eui64')).map(networkOf)
    const addresses = live
      .find((iface) => iface.name === name)
      ?.addresses.filter(
        ({ family, scope, prefixLen, address, validSeconds }) =>
          family === 'inet6' &&
          scope === 'global' &&
          prefixLen === 64 &&
          // Those from router advertisements have a time limit.
          validSeconds === undefined &&
          !configured.includes(groupsOf(address).join()) &&
          !ownPrefixes.includes(networkOf(address)),
      )
    return { name, addresses: addresses?.map(({ address, prefixLen }) => `${address}/${prefixLen}`) ?? [] }
  })
}

const groupsOf = (address: string) => ipv6Groups(address.split('/')[0]) ?? []
const networkOf = (address: string) => groupsOf(address).slice(0, 4).join()
