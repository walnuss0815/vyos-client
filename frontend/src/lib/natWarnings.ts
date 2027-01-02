import { addressBar } from './addressBar'
import { isInIpv4Network, isIpv4InRange } from './ipv4'
import { isInIpv6Network } from './ipv6'
import { natKind } from './natParse'
import { ruleToFormValues, type NATRuleFormValues } from './natRuleForm'
import type { NATRule, NATRuleKind } from './natTypes'

/** What a rule would do that is hardly meant, although VyOS accepts it.
 * `location` is the address of this app in the browser, and `isOld` whether VyOS
 * is from before 2026.11. */
export function natWarnings(
  kind: NATRuleKind,
  values: NATRuleFormValues,
  location: Pick<Location, 'hostname' | 'port'>,
  isOld: boolean,
): string[] {
  const { source, destination, disabled, exclude, interfaceName } = values
  if (disabled || exclude) return []
  const { isIpv6, side } = natKind(kind)
  const isSource = side === 'source'
  const address = values.translationAddress.trim()
  const port = values.translationPort.trim()
  const lockout = !isSource && translates(values) && canCatchApp(isIpv6, values, location) && lockoutWarning(isIpv6)
  if (!isIpv6) return [lockout, balanceWarning(values, isOld)].filter((warning) => typeof warning === 'string')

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
    warnings.push(NO_OUTBOUND)
  }
  if (lockout) warnings.push(lockout)
  return warnings
}

const NO_OUTBOUND =
  'Without an outbound interface, the rule also changes connections within the router: commits can take minutes, and this app can lose its connection to VyOS.'

const translates = ({ translationAddress, translationPort, redirectPort, backends }: NATRuleFormValues) =>
  backends.length > 0 || [translationAddress, translationPort, redirectPort].some((value) => value.trim())

/** What a rule of NAT does that can cost the user the access to this app. */
const LOCKOUTS = ['If you reach this app over', 'Without an outbound interface', 'If you reach this app through this rule', 'This rule keeps the connection']

/** Whether a warning of natWarnings or natQuestions is about lost access. */
export const isNatLockout = (warning: string) => LOCKOUTS.some((start) => warning.startsWith(start))

/** Whether the rule sends the connection to this app somewhere, or keeps it away from the rules after it. */
export function carriesApp(kind: NATRuleKind, values: NATRuleFormValues, location: Pick<Location, 'hostname' | 'port'>) {
  const { isIpv6, side } = natKind(kind)
  return (
    side === 'destination' && !values.disabled && (values.exclude || translates(values)) && canCatchApp(isIpv6, values, location)
  )
}

/** Whether the external address of a static rule is the one that the user reached this app with. With a name
 * or a tunnel, it can be any of them. */
export function staticCarriesApp(destinationAddress: string | undefined, location: Pick<Location, 'hostname'>) {
  const bar = addressBar(location.hostname)
  if (bar.kind !== 'address') return true
  if (bar.address.includes(':')) return false
  const address = destinationAddress?.trim()
  return !address || address === bar.address
}

/** For what ends or changes a rule that carries the app, such as "delete". */
export const cutsWarning = (verb: string, exclude: boolean) =>
  exclude
    ? `This rule keeps the connection to this app out of the rules after it. If you ${verb} it, a later rule can forward the connection to another host, and you lose access. Use Safe apply for the commit.`
    : `If you reach this app through this rule, you lose access if you ${verb} it. Use Safe apply for the commit.`

/** What the buttons of a row ask before they queue something. The form asks the
 * same, see natWarnings. */
export function natQuestions(kind: NATRuleKind, rule: NATRule, location: Pick<Location, 'hostname' | 'port'>) {
  const values = ruleToFormValues(rule)
  const cuts = (verb: string) => (carriesApp(kind, values, location) ? cutsWarning(verb, values.exclude) : undefined)
  return {
    disable: cuts('disable'),
    delete: cuts('delete'),
    enable: natWarnings(kind, { ...values, disabled: false }, location, false).filter(isNatLockout).join(' ') || undefined,
  }
}

export const lockoutWarning = (isIpv6: boolean) =>
  `If you reach this app over ${isIpv6 ? 'IPv6' : 'IPv4'}, the rule can also forward your own connection, and you lose access. Limit it to other addresses or ports, or use Safe apply for the commit.`

/** Versions before 2026.11 write a rule that nftables rejects then. */
function balanceWarning(values: NATRuleFormValues, isOld: boolean) {
  if (values.backends.length === 0) return
  const broken = 'If there was no NAT before, it then rejects all NAT rules until a restart.'
  if (values.translationAddress.trim() || values.redirectPort.trim()) {
    return isOld
      ? `This version of VyOS rejects load balancing with a translation address or a redirect. ${broken}`
      : 'Next to load balancing, VyOS ignores the translation address and the redirect.'
  }
  if (!isOld) return
  if (values.translationPort.trim() || values.addressMapping === 'persistent' || values.portMapping === 'random') {
    return `This version of VyOS rejects load balancing with a translation port or a mapping. ${broken}`
  }
}

/** The port of this app in the browser.
 * shortcut: a tunnel can use another port on the router, ask about all ports if that locks somebody out. */
export const appPort = ({ port }: Pick<Location, 'port'>) => Number(port || 443)

/** Whether a destination rule can match the connection to this app. Groups
 * and names of hosts can stand for any address, so they count. */
function canCatchApp(
  isIpv6: boolean,
  { protocol, destination }: NATRuleFormValues,
  location: Pick<Location, 'hostname' | 'port'>,
) {
  if (!['', 'all', 'tcp', 'tcp_udp', '6'].includes(protocol.trim())) return false
  if (destination.port.trim() && !matchesPort(destination.port.trim(), appPort(location))) return false

  const bar = addressBar(location.hostname)
  if (bar.kind !== 'address') return true
  const host = bar.address
  const address = destination.address.trim()
  // A user who is connected over IPv4 isn't affected by the NAT of IPv6, and the other way around.
  if (isIpv6 !== host.includes(':')) return false
  if (!address) return true
  const isInNetwork = isIpv6 ? isInIpv6Network : isInIpv4Network
  const [start, end] = address.replace(/^!/, '').split('-')
  const network = start.includes('/') ? start : `${start}/${isIpv6 ? 128 : 32}`
  return (end ? isIpv4InRange(host, start, end) : isInNetwork(host, network)) !== address.startsWith('!')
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
