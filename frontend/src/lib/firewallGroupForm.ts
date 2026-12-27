import { fieldOps } from './configOps'
import { hostAddressError, ipv4Error, portError, prefixError } from './fieldChecks'
import { groupPath } from './firewallParse'
import { GROUP_MEMBER_LEAF, type FirewallGroup, type GroupType } from './firewallTypes'
import type { ConfigOp } from './vyosApi'

type GroupValues = Pick<FirewallGroup, 'description' | 'members'>

/** `before` is undefined for a new group. */
export function groupToOps(
  type: GroupType,
  name: string,
  before: GroupValues | undefined,
  after: GroupValues,
): ConfigOp[] {
  return fieldOps<GroupValues>(groupPath(type, name), before ?? { description: '', members: [] }, after, {
    description: ['description'],
    members: [GROUP_MEMBER_LEAF[type]],
  })
}

export function groupNameError(type: GroupType, name: string): string | undefined {
  if (type === 'domain-group') {
    return /^[a-zA-Z_][\w\-.]*$/.test(name) ? undefined : 'Use only letters, digits, -, _ and ., not starting with a digit.'
  }
  return /^[-_a-zA-Z0-9][\w\-.+]*$/.test(name) ? undefined : 'Use only letters, digits, -, _ and .'
}

/** An IPv6 address, with a prefix length only if `prefix` is allowed, or a
 * range of addresses. */
export function isIpv6Match(value: string, prefix: boolean): boolean {
  const ends = value.split('-')
  const isIpv6 = (text: string) => text.includes(':') && !hostAddressError(text)
  if (ends.length === 1 && prefix) return isIpv6(value)
  return ends.length <= 2 && ends.every((end) => isIpv6(end) && !end.includes('/'))
}

const MAC = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i

/** What is wrong with one member of a group, if anything. */
export function memberError(type: GroupType, member: string): string | undefined {
  const value = member.trim()
  switch (type) {
    case 'address-group':
      if (value.includes('/') || ipv4Error(value, { range: true })) return 'Enter an IPv4 address or a range of them.'
      return
    case 'ipv6-address-group':
      return isIpv6Match(value, false) ? undefined : 'Enter an IPv6 address or a range of them.'
    case 'network-group':
      return prefixError(value, false)
    case 'ipv6-network-group':
      return prefixError(value, true)
    case 'port-group':
      return portError(value)
    case 'mac-group':
      return MAC.test(value) ? undefined : 'Enter an address like 00:11:22:33:44:55.'
    case 'domain-group':
      return /^[A-Za-z0-9][-.A-Za-z0-9]*$/.test(value) ? undefined : 'Enter a domain like example.com.'
    case 'interface-group':
      return /\s/.test(value) ? "Can't contain spaces." : undefined
  }
}

export const isMacAddress = (value: string) => MAC.test(value)
