import { useInterfaces } from './useInterfaces'

/** The addresses that the router has now, to suggest them. */
export function useOwnAddresses(): string[] {
  const addresses = (useInterfaces().data ?? []).flatMap((iface) => iface.addresses)
  return [...new Set(addresses.filter(({ scope }) => scope === 'global').map(({ address }) => address))]
}
