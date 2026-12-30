import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import { ipAddressError, ipv4Error, prefixError } from './fieldChecks'
import { ipv4ToInt } from './ipv4'
import { policyRulePath, type PolicyRule } from './policyParse'
import type { ConfigOp } from './vyosApi'

export type AccessListNode = 'access-list' | 'access-list6'

/** What a rule compares: any value, a single address or a range of them. */
export interface AccessListEnd {
  kind: '' | 'any' | 'host' | 'network'
  host: string
  /** With a prefix length instead of a mask, if the user prefers that. */
  network: string
  /** IPv4 only: the bits that don't matter. */
  inverseMask: string
  /** IPv6 only: without the smaller networks inside. */
  exact: boolean
}

export interface AccessListRuleValues {
  action: string
  description: string
  source: AccessListEnd
  destination: AccessListEnd
}

const blankEnd = (): AccessListEnd => ({ kind: '', host: '', network: '', inverseMask: '', exact: false })

export const blankAccessListRule = (): AccessListRuleValues => ({
  action: '',
  description: '',
  source: blankEnd(),
  destination: blankEnd(),
})

const BLANK_OPTIONS = { any: false, host: '', network: '', inverseMask: '', exact: false }
type EndOptions = typeof BLANK_OPTIONS

const END_PATHS: FieldPaths<EndOptions> = {
  any: ['any'],
  host: ['host'],
  network: ['network'],
  inverseMask: ['inverse-mask'],
  exact: ['exact-match'],
}

function parseEnd(node: unknown): AccessListEnd {
  const { any, ...options } = readFields(node, BLANK_OPTIONS, END_PATHS)
  // If several are set, VyOS takes the first of them.
  return { ...options, kind: any ? 'any' : options.host ? 'host' : options.network ? 'network' : '' }
}

export function parseAccessListRule(rule: unknown): AccessListRuleValues {
  return {
    ...readFields(rule, { action: '', description: '' }, { action: ['action'], description: ['description'] }),
    source: parseEnd(child(rule, 'source')),
    destination: parseEnd(child(rule, 'destination')),
  }
}

/** The options for what was entered, without what belongs to another kind. */
function endOptions({ kind, host, exact, ...end }: AccessListEnd): EndOptions {
  if (kind === 'any') return { ...BLANK_OPTIONS, any: true }
  if (kind === 'host') return { ...BLANK_OPTIONS, host }
  if (kind === 'network') return { ...BLANK_OPTIONS, ...splitNetwork(end), exact }
  return BLANK_OPTIONS
}

/** `raw` is the rule as it is now, or undefined for a new one. */
export function accessListRuleToOps(
  node: AccessListNode,
  rule: PolicyRule,
  raw: unknown,
  values: AccessListRuleValues,
): ConfigOp[] {
  const path = policyRulePath(node, rule)
  const before = parseAccessListRule(raw)

  const endOps = (side: 'source' | 'destination') => {
    // Untouched, options that VyOS ignores stay as they are.
    if (JSON.stringify(before[side]) === JSON.stringify(values[side])) return []
    const old = readFields(child(raw, side), BLANK_OPTIONS, END_PATHS)
    return fieldOps([...path, side], old, endOptions(values[side]), END_PATHS)
  }

  return [
    ...fieldOps(path, before, values, { action: ['action'], description: ['description'] } as FieldPaths<AccessListRuleValues>),
    ...endOps('source'),
    ...endOps('destination'),
  ]
}

// --- numbers of the lists ---------------------------------------------

/** Whether the rules of an IPv4 list also compare the netmask. */
export function isExtendedList(name: string): boolean {
  const number = Number(name)
  return (number >= 100 && number <= 199) || (number >= 2000 && number <= 2699)
}

export function accessListNumberError(name: string): string | undefined {
  if (!/^\d+$/.test(name)) return 'Enter a number: VyOS has no names for IPv4 access lists.'
}

// --- what an address and an inverse mask match ------------------------

/** 192.0.2.0/24 as 192.0.2.0 and 0.0.0.255. IPv6 networks stay as they are. */
export function splitNetwork({ network, inverseMask }: Pick<AccessListEnd, 'network' | 'inverseMask'>) {
  const [address, length] = network.trim().split('/')
  if (length === undefined || address.includes(':')) return { network, inverseMask }
  return { network: address, inverseMask: toAddress(2 ** (32 - Number(length)) - 1) }
}

/** 192.0.2.0/24 for 192.0.2.0 and 0.0.0.255, or undefined if the mask leaves
 * out other bits than the last ones, or the address has some of them. */
export function networkPrefix(end: Pick<AccessListEnd, 'network' | 'inverseMask'>): string | undefined {
  const { network, inverseMask } = splitNetwork(end)
  const [address, mask] = [ipv4ToInt(network), ipv4ToInt(inverseMask || '0.0.0.0')]
  if (address === undefined || mask === undefined || !Number.isInteger(Math.log2(mask + 1))) return
  if (address % (mask + 1) !== 0) return
  return `${network.trim()}/${32 - Math.log2(mask + 1)}`
}

/** The address that a rule needs to match anything: FRR ignores the bits of
 * the mask in the route, but not in the rule. */
export function neededNetwork(end: Pick<AccessListEnd, 'network' | 'inverseMask'>): string | undefined {
  const { network, inverseMask } = splitNetwork(end)
  const [address, mask] = [ipv4ToInt(network), ipv4ToInt(inverseMask || '0.0.0.0')]
  if (address === undefined || mask === undefined) return
  const needed = (address & ~mask) >>> 0
  return needed === address ? undefined : toAddress(needed)
}

/** The lengths of the routes that the destination of an extended list
 * matches: FRR compares it with their netmask. */
export function matchedLengths(end: AccessListEnd): number[] {
  const { network, inverseMask } = splitNetwork(end)
  const wanted = end.kind === 'host' ? ipv4ToInt(end.host) : end.kind === 'network' ? ipv4ToInt(network) : 0
  const mask = end.kind === 'any' ? 2 ** 32 - 1 : end.kind === 'network' ? ipv4ToInt(inverseMask || '0.0.0.0') : 0
  if (end.kind === '' || wanted === undefined || mask === undefined) return []
  return Array.from({ length: 33 }, (_, length) => length).filter((length) => {
    const netmask = length === 0 ? 0 : (-1 << (32 - length)) >>> 0
    return (netmask & ~mask) >>> 0 === wanted
  })
}

/** Such as "/24" or "/16 to /24", or undefined if no length matches. */
export function describeLengths(lengths: number[]): string | undefined {
  const [first, last] = [lengths[0], lengths.at(-1)]
  if (first === undefined || last === undefined) return
  if (first === last) return `/${first}`
  return last - first === lengths.length - 1 ? `/${first} to /${last}` : lengths.map((length) => `/${length}`).join(', ')
}

function toAddress(value: number): string {
  return [24, 16, 8, 0].map((bits) => (value >>> bits) & 255).join('.')
}

/** The routes that a rule matches, for the list of rules. */
export function describeEnd(end: AccessListEnd): string {
  if (end.kind === 'any') return 'any'
  if (end.kind === 'host') return end.host
  if (end.kind === '') return '?'
  if (end.network.includes(':')) return end.network
  return networkPrefix(end) ?? [end.network, end.inverseMask].filter(Boolean).join(' ')
}

// --- checks -----------------------------------------------------------

export function hostError(end: AccessListEnd): string | undefined {
  return ipAddressError(end.host, 'IPv4')
}

export function accessListNetworkError(end: AccessListEnd, ipv6: boolean): string | undefined {
  if (ipv6) return prefixError(end.network, true)
  if (end.network.includes('/')) return ipv4Error(end.network)
  return ipAddressError(end.network, 'IPv4') && 'Enter an address like 192.0.2.0, or with its length, 192.0.2.0/24.'
}

/** VyOS rejects a rule of an `extended` list without a mask. In others, it then
 * stands for one address. */
export function inverseMaskError(end: AccessListEnd, extended: boolean): string | undefined {
  if (end.network.includes('/')) return end.inverseMask.trim() ? 'Leave this empty: the network has its length already.' : undefined
  if (ipAddressError(end.inverseMask, 'IPv4')) return 'Enter an inverse mask like 0.0.0.255.'
  if (extended && !end.inverseMask.trim()) return 'Enter an inverse mask. 0.0.0.0 stands for exactly this one.'
}
