import { isInIpv4Network } from './ipv4'
import { isInIpv6Network } from './ipv6'

/** Asks before a network or subnet of a DHCP server stops serving the user's own
 * device, which then loses its address and with it this app. Nothing if it
 * doesn't serve it. `subnets` are such as 192.0.2.0/24, and `client` is empty
 * if the router couldn't tell where the device is. */
export function dhcpAccessWarning(client: string, subnets: string[]): string | undefined {
  if (subnets.length === 0) return
  if (client === '') {
    return "The router couldn't tell where your own device is. If it gets its address from here, you lose access to this app once its lease ends."
  }
  const isInside = client.includes(':') ? isInIpv6Network : isInIpv4Network
  if (subnets.some((subnet) => isInside(client, subnet))) {
    return `Your own device (${client}) may get its address from here. Without the server, it loses the address once its lease ends, and you lose access to this app.`
  }
}

/** The subnets that give addresses on the router now, by the name of their network: none if the server is
 * off or paused, and not those of a disabled network or disabled themselves. Without them, disabling or
 * deleting changes nothing for the own device. `networks` are as they are on the router, not as queued. */
export function servingSubnets(
  server: { enabled: boolean; disabled: boolean },
  networks: { name: string; disabled: boolean; subnets: { name: string; disabled?: boolean }[] }[],
): Record<string, string[]> {
  if (!server.enabled || server.disabled) return {}
  return Object.fromEntries(
    networks
      .filter(({ disabled }) => !disabled)
      .map(({ name, subnets }) => [name, subnets.filter(({ disabled }) => !disabled).map((subnet) => subnet.name)]),
  )
}
