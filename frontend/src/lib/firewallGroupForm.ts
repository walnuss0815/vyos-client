import { fieldOps } from './configOps'
import { hostAddressError, ipv4Error, portError, prefixError, quotesError } from './fieldChecks'
import { groupPath } from './firewallParse'
import { GROUP_MEMBER_LEAF, isDynamicType, type FirewallGroup, type GroupType } from './firewallTypes'
import { MASK_PLACEHOLDER } from './masking'
import type { ConfigOp } from './vyosApi'

export type GroupValues = Omit<FirewallGroup, 'type' | 'name'>

export const blankGroupValues = (): GroupValues => ({ description: '', members: [], includes: [], url: '', interval: '' })

export const canInclude = (type: GroupType) => type in GROUP_MEMBER_LEAF && type !== 'domain-group'

/** What of `values` a group of this type has. */
function usable(type: GroupType, values: GroupValues): GroupValues {
  const { description, members, includes, url, interval } = values
  if (type === 'remote-group') return { ...blankGroupValues(), description, url, interval }
  return {
    ...blankGroupValues(),
    description,
    members: isDynamicType(type) ? [] : members,
    includes: canInclude(type) ? includes : [],
  }
}

/** `before` is undefined for a new group. */
export function groupToOps(
  type: GroupType,
  name: string,
  before: GroupValues | undefined,
  after: GroupValues,
): ConfigOp[] {
  const ops = fieldOps<GroupValues>(groupPath(type, name), before ?? blankGroupValues(), usable(type, after), {
    description: ['description'],
    members: [GROUP_MEMBER_LEAF[type] ?? ''],
    includes: ['include'],
    url: ['url'],
    interval: ['interval'],
  })
  return !before && ops.length === 0 ? [{ op: 'set', path: groupPath(type, name) }] : ops
}

/** What is wrong with including `other` in the group `name`, if anything.
 * `groups` are those of the same type that will exist. */
export function includeError(
  name: string,
  other: string,
  groups: Pick<FirewallGroup, 'name' | 'includes'>[],
): string | undefined {
  if (!groups.some((group) => group.name === other)) return 'There is no such group of this type.'
  const seen = new Set<string>()
  const next = [other]
  while (next.length > 0) {
    const current = next.pop()!
    if (current === name) return 'It would include itself.'
    if (seen.has(current)) continue
    seen.add(current)
    next.push(...(groups.find((group) => group.name === current)?.includes ?? []))
  }
}

export function urlError(input: string): string | undefined {
  const url = input.trim()
  if (url.includes(MASK_PLACEHOLDER)) return 'Enter the user name and password again, or remove them with the @.'
  if (url && !/^https?:\/\/./i.test(url)) return 'Enter an address like https://example.com/list.txt.'
  return quotesError(url)
}

const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 }

/** How often a remote group is loaded, in seconds or with units like 1h30m. */
export function intervalError(input: string): string | undefined {
  const value = input.trim()
  if (value === '') return
  const parts = [...value.matchAll(/(\d+)([smhdw])/g)]
  const seconds = /^\d+$/.test(value) ? Number(value) : parts.reduce((sum, [, n, unit]) => sum + Number(n) * UNIT_SECONDS[unit], 0)
  if (!/^(\d+|(\d+[smhdw])+)$/.test(value) || seconds < 60 || seconds > 2419200) return 'Enter a time from 1m to 4w, like 4h.'
}

export function groupNameError(type: GroupType, name: string): string | undefined {
  if (type === 'domain-group') {
    return /^[a-zA-Z_][\w\-.]*$/.test(name) ? undefined : 'Use only letters, digits, -, _ and ., not starting with a digit.'
  }
  if (type === 'dynamic-ipv6-address-group' && /^[-_]/.test(name)) return 'Start with a letter or digit.'
  // VyOS also accepts "+", but then can't load the firewall.
  return /^[-_a-zA-Z0-9][\w\-.]*$/.test(name) ? undefined : 'Use only letters, digits, -, _ and .'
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
      return /\s/.test(value) ? 'Leave out the spaces.' : undefined
  }
}

export const isMacAddress = (value: string) => MAC.test(value)
