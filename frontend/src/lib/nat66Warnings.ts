import { isInIpv6Network } from './ipv6'
import { natKind } from './natParse'
import type { NATRuleFormValues } from './natRuleForm'
import type { NATRuleKind } from './natTypes'

/** What a NAT66 rule would do that is hardly meant, although VyOS accepts it.
 * `location` is the address of this app in the browser. */
export function nat66Warnings(
  kind: NATRuleKind,
  values: NATRuleFormValues,
  location: Pick<Location, 'hostname' | 'port'>,
): string[] {
  const { source, destination, disabled, exclude, interfaceName } = values
  if (disabled || exclude) return []
  const isSource = natKind(kind).side === 'source'
  const address = values.translationAddress.trim()
  const port = values.translationPort.trim()
  const from = (isSource ? source : destination).address.trim()
  const [length, newLength] = [prefixLength(from), prefixLength(address)]
  const warnings: string[] = []

  if (length !== undefined && newLength !== undefined && newLength > length) {
    warnings.push(
      `${address} is smaller than ${from}, so several devices can end up with the same address. Use a prefix with /${length}.`,
    )
  }
  if (newLength !== undefined && port) warnings.push('VyOS ignores the translation port together with a prefix.')

  const isLimited = [source, destination].some((match) => match.address || match.addressGroup || match.networkGroup)
  if (isSource && address && address !== 'masquerade' && !interfaceName.trim() && !isLimited) {
    warnings.push(
      'Without an outbound interface, the rule also changes connections within the router: commits can take minutes, and this app can lose its connection to VyOS.',
    )
  }
  if (!isSource && (address || port) && canCatchApp(values, location)) {
    warnings.push(
      'If you reach this app over IPv6, the rule can also forward your own connection, and you lose access. Limit it to other addresses or ports, or use Safe apply for the commit.',
    )
  }
  return warnings
}

/** Whether a destination rule can match the connection to this app. Groups
 * and names of hosts can stand for any address, so they count. */
function canCatchApp({ protocol, destination }: NATRuleFormValues, location: Pick<Location, 'hostname' | 'port'>) {
  if (!['', 'all', 'tcp', 'tcp_udp', '6'].includes(protocol.trim())) return false
  if (destination.port.trim() && !matchesPort(destination.port.trim(), Number(location.port || 443))) return false

  const host = location.hostname.replace(/^\[|\]$/g, '')
  const address = destination.address.trim()
  if (!address || !host.includes(':')) return true
  const network = address.replace(/^!/, '')
  return isInIpv6Network(host, network.includes('/') ? network : `${network}/128`) !== address.startsWith('!')
}

/** Whether a list of ports as VyOS writes it contains `port`. The numbers of
 * other names than these are only known on the router. */
function matchesPort(list: string, port: number): boolean {
  const names: Record<string, number> = { http: 80, https: 443 }
  const isListed = list
    .replace(/^!/, '')
    .split(',')
    .some((part) => {
      const [from, to = from] = part.split('-').map((end) => names[end] ?? Number(end))
      return port >= from && port <= to
    })
  return isListed !== list.startsWith('!')
}

function prefixLength(text: string): number | undefined {
  const length = /^[^!/][^/]*\/(\d+)$/.exec(text)?.[1]
  return length === undefined ? undefined : Number(length)
}
