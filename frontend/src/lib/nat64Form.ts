import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { isInIpv4Network } from './ipv4'
import { ipv6ToInt } from './ipv6'
import type { ConfigOp } from './vyosApi'

/** IPv4 addresses and ports that a NAT64 rule can use. */
export interface Nat64Pool {
  number: string
  address: string
  port: string
  /** None of them means all of them. */
  tcp: boolean
  udp: boolean
  icmp: boolean
  description: string
  disabled: boolean
}

export interface Nat64Values {
  description: string
  prefix: string
  mark: string
  disabled: boolean
  pools: Nat64Pool[]
}

export interface Nat64Rule extends Nat64Values {
  number: string
}

/** The prefix that is reserved for NAT64 everywhere. */
export const WELL_KNOWN_PREFIX = '64:ff9b::/96'

/** Those that Linux leaves alone, both for itself and for services. */
export const FREE_PORTS = '61001-65535'

const BLANK: Nat64Values = { description: '', prefix: '', mark: '', disabled: false, pools: [] }

const PATHS: FieldPaths<Nat64Values> = {
  description: ['description'],
  prefix: ['source', 'prefix'],
  mark: ['match', 'mark'],
  disabled: ['disable'],
}

const POOL = {
  id: 'number' as const,
  blank: { address: '', port: '', tcp: false, udp: false, icmp: false, description: '', disabled: false },
  fields: {
    address: ['address'],
    port: ['port'],
    tcp: ['protocol', 'tcp'],
    udp: ['protocol', 'udp'],
    icmp: ['protocol', 'icmp'],
    description: ['description'],
    disabled: ['disable'],
  },
  nodes: [['protocol']],
}

export const blankNat64Rule = (): Nat64Values => ({ ...BLANK, prefix: WELL_KNOWN_PREFIX })
export const blankNat64Pool = (number: string): Nat64Pool => ({ ...POOL.blank, number, port: FREE_PORTS })

export const nat64RulePath = (number: string) => ['nat64', 'source', 'rule', number]

export function parseNat64Rules(nat64: unknown): Nat64Rule[] {
  return childEntries(child(nat64, 'source'), 'rule').map(([number, rule]) => ({
    ...readFields(rule, BLANK, PATHS),
    number,
    pools: readEntries<Nat64Pool, 'number'>(child(child(rule, 'translation'), 'pool'), POOL),
  }))
}

/** `before` is undefined for a new rule. */
export function nat64RuleToOps(number: string, before: Nat64Values | undefined, after: Nat64Values): ConfigOp[] {
  const path = nat64RulePath(number)
  const old = before ?? BLANK
  return [
    ...fieldOps(path, old, after, PATHS, [['match']]),
    ...entryOps<Nat64Pool, 'number'>({
      path: [...path, 'translation', 'pool'],
      before: old.pools,
      after: after.pools,
      ...POOL,
    }),
  ]
}

/** What is wrong with the prefix of a rule. */
export function nat64PrefixError(input: string): string | undefined {
  const [address, length] = input.trim().split('/')
  const value = ipv6ToInt(address)
  if (value === undefined || length !== '96' || value & 0xffffffffn) return `Enter a prefix with the length /96, like ${WELL_KNOWN_PREFIX}.`
  if ((value >> 56n) & 0xffn) return 'The first two digits of the fifth group have to be 0.'
}

/** What is wrong with the ports of a pool. Names of services don't work. */
export function poolPortError(input: string): string | undefined {
  const range = portRange(input)
  if (!range || range[0] < 1 || range[0] > range[1] || range[1] > 65535) {
    return `Enter a port from 1 to 65535 or a range like ${FREE_PORTS}.`
  }
}

/** Whether two prefixes are the same, however they are written. */
export function isSamePrefix(a: string, b: string): boolean {
  const [[start, length], [otherStart, otherLength]] = [a, b].map((prefix) => prefix.trim().split('/'))
  const value = ipv6ToInt(start)
  return value !== undefined && value === ipv6ToInt(otherStart) && length === otherLength
}

const BELONGS_TO_ROUTER = 'belongs to the router'
const MAY_BELONG = 'can take ports of the router'

/** Whether a warning of nat64Warnings is about losing access to this app. */
export const isLockoutWarning = (warning: string) =>
  warning.includes(BELONGS_TO_ROUTER) || warning.includes(MAY_BELONG)

/** What a rule would do that is hardly meant. `ownAddresses` are the IPv4
 * addresses of the router, or undefined if they couldn't be loaded, and `isOld` tells whether VyOS
 * is from before 2026.11. */
export function nat64Warnings(
  { pools, mark, disabled }: Nat64Values,
  ownAddresses: string[] | undefined,
  isOld: boolean,
): string[] {
  const warnings: string[] = []
  const active = pools.filter((pool) => !pool.disabled)

  // VyOS checks this also for what is disabled.
  if (pools.some(({ port }) => overlaps(port, 32768, 60999))) {
    warnings.push(
      `The router uses the ports from 32768 to 60999 for its own connections. ${isOld ? 'With a pool that has them too, both can disturb each other.' : 'VyOS rejects a pool with them.'}`,
    )
  }
  const low = active.filter(({ port, tcp, udp, icmp }) => overlaps(port, 1, 32767) && (tcp || udp || !icmp))
  const taken = low.flatMap(({ address }) => {
    const network = address.includes('/') ? address : `${address}/32`
    return (ownAddresses ?? []).filter((own) => isInIpv4Network(own, network))
  })
  if (!disabled && ownAddresses === undefined && low.length > 0) {
    warnings.push(
      `The app can't tell which addresses the router has. A pool with these ports ${MAY_BELONG}, and its services, such as SSH or this app, can't be reached there anymore. Use ${FREE_PORTS}, or Safe apply for the commit.`,
    )
  }
  if (!disabled && taken.length > 0) {
    warnings.push(
      `${[...new Set(taken)].join(' and ')} ${BELONGS_TO_ROUTER}: its services on the ports of the pool, such as SSH or this app, can't be reached there anymore. Use ${FREE_PORTS}, or Safe apply for the commit.`,
    )
  }
  if (mark.trim() && active.length === 0) {
    warnings.push('Without a pool, VyOS ignores the mark and translates all traffic.')
  }
  return warnings
}

function portRange(input: string): [number, number] | undefined {
  const match = /^(\d+)(?:-(\d+))?$/.exec(input.trim())
  return match ? [Number(match[1]), Number(match[2] ?? match[1])] : undefined
}

function overlaps(port: string, from: number, to: number): boolean {
  const range = portRange(port)
  return range !== undefined && range[0] <= to && range[1] >= from
}
