import { entryOps, fieldOps, multiValueDiffOps, readEntries, readFields, type FieldPaths } from './configOps'
import { asArray, child, childEntries } from './configTree'
import { ipv4Error } from './fieldChecks'
import { missingError } from './formFields'
import { ipv4ToInt } from './ipv4'
import type { NATRule } from './natTypes'
import type { ConfigOp } from './vyosApi'

// `nat cgnat`. The CGNAT inside of VPP is something else, see vppNatForm.ts.

export const cgnatPath = (...rest: string[]) => ['nat', 'cgnat', ...rest]

const cgnatNode = (nat: unknown) => child(nat, 'cgnat')

// --- public addresses -------------------------------------------------------------

export interface PublicRange {
  range: string
  /** Lower numbers are used first. */
  order: string
}

export interface PublicPool {
  name: string
  ranges: PublicRange[]
  ports: string
  portsPerCustomer: string
}

type PublicPoolFields = Omit<PublicPool, 'name' | 'ranges'>

export const blankPublicPool = (): PublicPool => ({ name: '', ranges: [], ports: '', portsPerCustomer: '' })

const PUBLIC_PATHS: FieldPaths<PublicPoolFields> = {
  ports: ['external-port-range'],
  portsPerCustomer: ['per-user-limit', 'port'],
}
const RANGES = { id: 'range' as const, blank: { order: '' }, fields: { order: ['seq'] } }

export const publicPoolPath = (name: string, ...rest: string[]) => cgnatPath('pool', 'external', name, ...rest)

export const parsePublicPools = (nat: unknown): PublicPool[] =>
  childEntries(child(cgnatNode(nat), 'pool'), 'external').map(([name, node]) => ({
    ...readFields<PublicPoolFields>(node, blankPublicPool(), PUBLIC_PATHS),
    name,
    ranges: readEntries<PublicRange, 'range'>(child(node, 'range'), RANGES),
  }))

export function publicPoolToOps(before: PublicPool | undefined, after: PublicPool): ConfigOp[] {
  const path = publicPoolPath(after.name.trim())
  return [
    ...entryOps<PublicRange, 'range'>({
      ...RANGES,
      path: [...path, 'range'],
      before: before?.ranges ?? [],
      after: after.ranges,
    }),
    ...fieldOps<PublicPoolFields>(path, before ?? blankPublicPool(), after, PUBLIC_PATHS, [['per-user-limit']]),
  ]
}

// --- customers --------------------------------------------------------------------

export interface CustomerPool {
  name: string
  ranges: string[]
}

export const customerPoolPath = (name: string, ...rest: string[]) => cgnatPath('pool', 'internal', name, ...rest)

export const parseCustomerPools = (nat: unknown): CustomerPool[] =>
  childEntries(child(cgnatNode(nat), 'pool'), 'internal').map(([name, node]) => ({
    name,
    ranges: asArray(child(node, 'range')),
  }))

export const customerPoolToOps = (before: CustomerPool | undefined, after: CustomerPool) =>
  multiValueDiffOps(customerPoolPath(after.name.trim(), 'range'), before?.ranges ?? [], after.ranges)

// --- rules and settings -----------------------------------------------------------

export interface CgnatRule {
  /** The number. */
  name: string
  customers: string
  publicPool: string
}

export const blankCgnatRule = (number: string): CgnatRule => ({ name: number, customers: '', publicPool: '' })

const RULES = {
  id: 'name' as const,
  blank: { customers: '', publicPool: '' },
  fields: { customers: ['source', 'pool'], publicPool: ['translation', 'pool'] },
}

export const parseCgnatRules = (nat: unknown) =>
  readEntries<CgnatRule, 'name'>(child(cgnatNode(nat), 'rule'), RULES)

export const cgnatRuleToOps = (before: CgnatRule | undefined, after: CgnatRule) =>
  entryOps<CgnatRule, 'name'>({ ...RULES, path: cgnatPath('rule'), before: before ? [before] : [], after: [after] })

export interface Cgnat {
  enabled: boolean
  log: boolean
}

type CgnatFields = Omit<Cgnat, 'enabled'>
const CGNAT_PATHS: FieldPaths<CgnatFields> = { log: ['log-allocation'] }

export const parseCgnat = (nat: unknown): Cgnat => ({
  ...readFields<CgnatFields>(cgnatNode(nat), { log: false }, CGNAT_PATHS),
  enabled: cgnatNode(nat) !== undefined,
})

export const cgnatToOps = (before: CgnatFields, after: CgnatFields) => fieldOps(cgnatPath(), before, after, CGNAT_PATHS)

/** VyOS doesn't accept CGNAT without a rule and both of its pools. */
export interface CgnatStart {
  customers: string[]
  publicRanges: string[]
  portsPerCustomer: string
}

export function cgnatStartToOps({ customers, publicRanges, portsPerCustomer }: CgnatStart): ConfigOp[] {
  return [
    ...customerPoolToOps(undefined, { name: 'customers', ranges: customers }),
    ...publicPoolToOps(undefined, {
      ...blankPublicPool(),
      name: 'public',
      ranges: publicRanges.map((range) => ({ range, order: '' })),
      portsPerCustomer,
    }),
    ...cgnatRuleToOps(undefined, { name: '10', customers: 'customers', publicPool: 'public' }),
  ]
}

// --- what follows from the numbers --------------------------------------------------

/** The first and last address of a prefix or range, or undefined if it isn't valid. */
function boundsOf(range: string): [number, number] | undefined {
  const [start, stop] = range.trim().split('-')
  const [address, length = '32'] = start.split('/')
  const first = ipv4ToInt(address)
  if (first === undefined || cgnatRangeError(range)) return
  const last = stop === undefined ? first + 2 ** (32 - Number(length)) - 1 : ipv4ToInt(stop)
  return last === undefined ? undefined : [first, last]
}

/** How many addresses are in the ranges. VyOS also gives ports to the first and last
 * address of a network. */
export function addressCount(ranges: string[]): number {
  return ranges.reduce((sum, range) => {
    const bounds = boundsOf(range)
    return sum + (bounds ? bounds[1] - bounds[0] + 1 : 0)
  }, 0)
}

export const DEFAULT_PORTS = '1024-65535'
export const DEFAULT_PORTS_PER_CUSTOMER = '2000'

const portsOf = ({ ports }: Pick<PublicPool, 'ports'>) => (ports.trim() || DEFAULT_PORTS).split('-').map(Number)

/** How many customers share one public address. */
export function customersPerAddress(pool: Pick<PublicPool, 'ports' | 'portsPerCustomer'>): number {
  const [first, last] = portsOf(pool)
  const fits = Math.floor((last - first + 1) / Number(pool.portsPerCustomer.trim() || DEFAULT_PORTS_PER_CUSTOMER))
  return Number.isFinite(fits) && fits > 0 ? fits : 0
}

export const capacityOf = (pool: PublicPool) =>
  customersPerAddress(pool) * addressCount(pool.ranges.map(({ range }) => range))

/** Such as "Too many customers: 256 need 8 public addresses, and there are 4." */
export function capacityError(customers: string[], pool: PublicPool): string | undefined {
  const [wanted, each] = [addressCount(customers), customersPerAddress(pool)]
  if (wanted <= capacityOf(pool)) return
  if (each === 0) return 'Not even one customer fits on an address: there are fewer ports than each customer gets.'
  const addresses = addressCount(pool.ranges.map(({ range }) => range))
  return `Too many customers: ${wanted} need ${Math.ceil(wanted / each)} public addresses, and there ${addresses === 1 ? 'is' : 'are'} ${addresses}.`
}

export function cgnatRangeError(input: string): string | undefined {
  const value = input.trim()
  if (value && !/[-/]/.test(value) && !ipv4Error(value)) return `Use ${value}/32 for a single address.`
  return ipv4Error(value, { range: true })
}

export function portRangeError(input: string): string | undefined {
  const [, first, last] = /^(\d+)-(\d+)$/.exec(input.trim()) ?? []
  const valid = Number(first) >= 1 && Number(first) <= Number(last) && Number(last) <= 65535
  if (input.trim() && !valid) return 'Enter a range like 1024-65535.'
}

// --- what VyOS rejects --------------------------------------------------------------

interface CgnatParts {
  rules: CgnatRule[]
  publicPools: PublicPool[]
  customerPools: CustomerPool[]
}

interface OwnedRange {
  owner: string
  range: string
}

const isOverlap = (a: [number, number], b: [number, number]) => a[0] <= b[1] && b[0] <= a[1]

function overlaps(a: string, b: string): boolean {
  const [first, second] = [boundsOf(a), boundsOf(b)]
  return !!first && !!second && isOverlap(first, second)
}

function overlapProblems(ranges: OwnedRange[], others?: OwnedRange[]): string[] {
  return ranges.flatMap((a, i) =>
    (others ?? ranges.slice(i + 1))
      .filter((b) => overlaps(a.range, b.range))
      .map((b) => `${a.range} of ${a.owner} and ${b.range} of ${b.owner} overlap.`),
  )
}

/** Why VyOS will reject CGNAT as it will be after the commit. */
export function cgnatProblems({ rules, publicPools, customerPools }: CgnatParts): string[] {
  if (rules.length === 0) return ['Add a rule, or remove CGNAT.']
  const problems = [...publicPools, ...customerPools]
    .filter(({ ranges }) => ranges.length === 0)
    .map(({ name }) => `Pool ${name} needs addresses.`)

  const usedPublic = publicPools.filter(({ name }) => rules.some((rule) => rule.publicPool === name))
  const usedCustomers = customerPools.filter(({ name }) => rules.some((rule) => rule.customers === name))
  for (const [i, { name, customers, publicPool }] of rules.entries()) {
    const own = customerPools.find((pool) => pool.name === customers)
    const target = publicPools.find((pool) => pool.name === publicPool)
    const missing = [
      customers ? missingError(customers, customerPools.map((pool) => pool.name), 'customer pool') : 'It has no customers.',
      publicPool ? missingError(publicPool, publicPools.map((pool) => pool.name), 'public pool') : 'It has no public pool.',
    ].filter(Boolean)
    problems.push(...missing.map((problem) => `Rule ${name}: ${problem}`))
    for (const other of rules.slice(0, i)) {
      const both = [customers, publicPool].filter(
        (pool, side) => pool && pool === [other.customers, other.publicPool][side],
      )
      problems.push(...both.map((pool) => `Rules ${other.name} and ${name} both use pool ${pool}. Each needs its own.`))
    }
    const capacity = own && target && capacityError(own.ranges, target)
    if (capacity) problems.push(`Rule ${name}: ${capacity}`)
  }

  const customerRanges = usedCustomers.flatMap(({ name, ranges }) => ranges.map((range) => ({ owner: `pool ${name}`, range })))
  const publicRanges = usedPublic.map(({ name, ranges }) => ranges.map(({ range }) => ({ owner: `pool ${name}`, range })))
  problems.push(...overlapProblems(customerRanges), ...overlapProblems(publicRanges.flat(), customerRanges))
  for (const [i, pool] of usedPublic.entries()) {
    problems.push(...overlapProblems(publicRanges[i]))
    for (const [j, other] of usedPublic.slice(0, i).entries()) {
      // Two pools can share an address if each has its own ports.
      const [a, b] = [portsOf(pool), portsOf(other)]
      if (isOverlap([a[0], a[1]], [b[0], b[1]])) problems.push(...overlapProblems(publicRanges[j], publicRanges[i]))
    }
  }
  return problems
}

/** The source NAT rules that can translate a customer before CGNAT does. Both look
 * at the same packets, and the one that was changed last comes first. */
export function competingSourceRules(customers: string[], sourceRules: NATRule[]): NATRule[] {
  const active = sourceRules.filter((rule) => !rule.disabled)
  const isExcluded = (range: string, rule: NATRule) =>
    active.some((other) => Number(other.number) < Number(rule.number) && excludesAll(other, range, rule))

  return active.filter(
    (rule) => !rule.exclude && customers.some((range) => canMatch(rule, range) && !isExcluded(range, rule)),
  )
}

const boundsOfSource = ({ source: { address = '0.0.0.0/0' } }: NATRule) =>
  boundsOf(/[-/]/.test(address) ? address : `${address}/32`)

/** Also true if the rule has conditions that only the router can check. */
function canMatch(rule: NATRule, range: string): boolean {
  const [own, source] = [boundsOf(range), boundsOfSource(rule)]
  return !!own && (!source || isOverlap(own, source))
}

/** Whether a rule leaves everything of the range alone that `later` would translate. */
function excludesAll(rule: NATRule, range: string, later: NATRule): boolean {
  const [own, source] = [boundsOf(range), boundsOfSource(rule)]
  const { address: _, ...sourceConditions } = rule.source
  const conditions = [
    ...Object.values(sourceConditions),
    ...Object.values(rule.destination),
    rule.protocol !== 'all' && rule.protocol,
    rule.packetType,
    rule.otherConditions,
    rule.interfaceName !== later.interfaceName && rule.interfaceName,
    rule.interfaceGroup !== later.interfaceGroup && rule.interfaceGroup,
  ]
  return (
    rule.exclude && !!own && !!source && source[0] <= own[0] && own[1] <= source[1] && !conditions.some(Boolean)
  )
}
