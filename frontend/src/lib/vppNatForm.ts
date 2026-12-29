import { fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import { ipv4Error, numberError, prefixError } from './fieldChecks'
import { formatBytes } from './formatBytes'
import type { ConfigOp } from './vyosApi'
import { vppPath } from './vppForm'

export const nat44Path = (...rest: string[]) => vppPath('nat', 'nat44', ...rest)
export const cgnatPath = (...rest: string[]) => vppPath('nat', 'cgnat', ...rest)

// --- what both have ------------------------------------------------------------

export interface NatSides {
  inside: string[]
  outside: string[]
}

export interface NatTimeouts {
  timeoutUdp: string
  timeoutIcmp: string
  timeoutTcp: string
  timeoutTcpOpening: string
}

type NatCommon = NatSides & NatTimeouts

const COMMON_BLANK: NatCommon = {
  inside: [],
  outside: [],
  timeoutUdp: '',
  timeoutIcmp: '',
  timeoutTcp: '',
  timeoutTcpOpening: '',
}

const COMMON_PATHS: FieldPaths<NatCommon> = {
  inside: ['interface', 'inside'],
  outside: ['interface', 'outside'],
  timeoutUdp: ['timeout', 'udp'],
  timeoutIcmp: ['timeout', 'icmp'],
  timeoutTcp: ['timeout', 'tcp-established'],
  timeoutTcpOpening: ['timeout', 'tcp-transitory'],
}

/** What VyOS finds wrong with an interface of one side. */
export function sideError(side: keyof NatSides, values: NatSides, submitted: boolean, exclusive: boolean) {
  const other = side === 'inside' ? 'outside' : 'inside'
  if (submitted && values[side].length === 0) return 'Add at least one interface.'
  const both = exclusive && side === 'outside' && values.outside.find((name) => values[other].includes(name))
  return both && `${both} can't be on both sides.`
}

export interface NatExclusion {
  /** Its number. */
  name: string
  description: string
  localAddress: string
  localPort: string
  protocol: string
  /** Only for NAT44. */
  externalInterface: string
}

const EXCLUSIONS = {
  id: 'name' as const,
  blank: { description: '', localAddress: '', localPort: '', protocol: '', externalInterface: '' },
  fields: {
    description: ['description'],
    localAddress: ['local-address'],
    localPort: ['local-port'],
    protocol: ['protocol'],
    externalInterface: ['external-interface'],
  },
}

export const blankExclusion = (name: string): NatExclusion => ({ name, ...EXCLUSIONS.blank })

export const parseExclusions = (vpp: unknown, kind: 'nat44' | 'cgnat'): NatExclusion[] =>
  readEntries<NatExclusion, 'name'>(['nat', kind, 'exclude', 'rule'].reduce(child, vpp), EXCLUSIONS)

const isAllProtocols = (protocol: string) => ['', 'all'].includes(protocol)

/** Whether an exclusion keeps this app reachable at the addresses that it is for. */
export const coversPort = ({ protocol, localPort }: NatExclusion, port: number) =>
  isAllProtocols(protocol) || (protocol === 'tcp' && Number(localPort) === port)

/** For VyOS, a protocol and a port belong together. */
export function portWithProtocolError(port: string, protocol: string): string | undefined {
  if (port.trim() && isAllProtocols(protocol)) return 'Choose a protocol too.'
  if (!port.trim() && !isAllProtocols(protocol)) return 'Enter a port, or choose all protocols.'
  return numberError(port, 1, 65535)
}

/** An entry whose node has the name `name`, from a table of paths. */
function entryToOps<T extends { name: string }>(
  path: string[],
  { blank, fields }: { blank: Omit<T, 'name'>; fields: FieldPaths<Omit<T, 'name'>> },
  before: T | undefined,
  after: T,
): ConfigOp[] {
  const base = [...path, after.name.trim()]
  const ops = fieldOps<Omit<T, 'name'>>(base, before ?? blank, after, fields)
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}

export const exclusionToOps =
  (path: string[]) =>
  (before: NatExclusion | undefined, after: NatExclusion): ConfigOp[] =>
    entryToOps<NatExclusion>(path, EXCLUSIONS, before, after)

// --- NAT44 -----------------------------------------------------------------------

export interface Nat44 extends NatCommon {
  poolInterfaces: string[]
  poolAddresses: string[]
  twicePoolInterfaces: string[]
  twicePoolAddresses: string[]
  sessionLimit: string
}

const NAT44_BLANK: Nat44 = {
  ...COMMON_BLANK,
  poolInterfaces: [],
  poolAddresses: [],
  twicePoolInterfaces: [],
  twicePoolAddresses: [],
  sessionLimit: '',
}

const NAT44_PATHS: FieldPaths<Nat44> = {
  ...COMMON_PATHS,
  poolInterfaces: ['address-pool', 'translation', 'interface'],
  poolAddresses: ['address-pool', 'translation', 'address'],
  twicePoolInterfaces: ['address-pool', 'twice-nat', 'interface'],
  twicePoolAddresses: ['address-pool', 'twice-nat', 'address'],
  sessionLimit: ['session-limit'],
}

export function parseNat44(vpp: unknown): Nat44 & { enabled: boolean } {
  const node = child(child(vpp, 'nat'), 'nat44')
  return { ...readFields(node, NAT44_BLANK, NAT44_PATHS), enabled: node !== undefined }
}

export const nat44ToOps = (before: Nat44, after: Nat44): ConfigOp[] =>
  // VyOS rejects an empty pool.
  fieldOps(nat44Path(), before, after, NAT44_PATHS, [
    ['address-pool', 'translation'],
    ['address-pool', 'twice-nat'],
  ])

export const hasPool = ({ poolInterfaces, poolAddresses }: Nat44) => poolInterfaces.length + poolAddresses.length > 0
const hasTwicePool = ({ twicePoolInterfaces, twicePoolAddresses }: Nat44) =>
  twicePoolInterfaces.length + twicePoolAddresses.length > 0

/** An address or a range, as the pools have them. */
export const poolAddressError = (input: string) =>
  input.includes('/') ? 'Enter an address or a range like 192.0.2.1-192.0.2.9.' : ipv4Error(input, { range: true })

/** VyOS doesn't find VLANs here, only whole interfaces. */
export const wholeInterfaceError = (name: string) =>
  name.includes('.') ? 'A VLAN is not possible here. Enter its address instead.' : undefined

export interface Nat44Rule {
  /** Its number. */
  name: string
  description: string
  protocol: string
  localAddress: string
  localPort: string
  externalAddress: string
  externalPort: string
  twiceNat: boolean
  selfTwiceNat: boolean
  outToInOnly: boolean
  twiceNatAddress: string
}

const NAT44_RULES = {
  id: 'name' as const,
  blank: {
    description: '',
    protocol: '',
    localAddress: '',
    localPort: '',
    externalAddress: '',
    externalPort: '',
    twiceNat: false,
    selfTwiceNat: false,
    outToInOnly: false,
    twiceNatAddress: '',
  },
  fields: {
    description: ['description'],
    protocol: ['protocol'],
    localAddress: ['local', 'address'],
    localPort: ['local', 'port'],
    externalAddress: ['external', 'address'],
    externalPort: ['external', 'port'],
    twiceNat: ['options', 'twice-nat'],
    selfTwiceNat: ['options', 'self-twice-nat'],
    outToInOnly: ['options', 'out-to-in-only'],
    twiceNatAddress: ['options', 'twice-nat-address'],
  },
}

export const blankNat44Rule = (name: string): Nat44Rule => ({ name, ...NAT44_RULES.blank })

export const parseNat44Rules = (vpp: unknown): Nat44Rule[] =>
  readEntries<Nat44Rule, 'name'>(['nat', 'nat44', 'static', 'rule'].reduce(child, vpp), NAT44_RULES)

export const nat44RuleToOps = (before: Nat44Rule | undefined, after: Nat44Rule): ConfigOp[] =>
  entryToOps<Nat44Rule>(nat44Path('static', 'rule'), NAT44_RULES, before, after)

/** Why the source can't be translated too, if it should be. */
export function twiceNatError(rule: Nat44Rule, nat44: Nat44): string | undefined {
  if (!rule.twiceNat && !rule.selfTwiceNat) return
  if (isAllProtocols(rule.protocol)) return 'Needs a protocol and ports.'
  if (!hasTwicePool(nat44)) return 'Needs a pool for this, in the settings of NAT44.'
}

// --- CGNAT -------------------------------------------------------------------------

export type Cgnat = NatCommon

export function parseCgnat(vpp: unknown): Cgnat & { enabled: boolean } {
  const node = child(child(vpp, 'nat'), 'cgnat')
  return { ...readFields(node, COMMON_BLANK, COMMON_PATHS), enabled: node !== undefined }
}

export const cgnatToOps = (before: Cgnat, after: Cgnat): ConfigOp[] => fieldOps(cgnatPath(), before, after, COMMON_PATHS)

export interface CgnatRule {
  /** Its number. */
  name: string
  description: string
  insidePrefix: string
  outsidePrefix: string
}

const CGNAT_RULES = {
  id: 'name' as const,
  blank: { description: '', insidePrefix: '', outsidePrefix: '' },
  fields: { description: ['description'], insidePrefix: ['inside-prefix'], outsidePrefix: ['outside-prefix'] },
}

export const blankCgnatRule = (name: string): CgnatRule => ({ name, ...CGNAT_RULES.blank })

export const parseCgnatRules = (vpp: unknown): CgnatRule[] =>
  readEntries<CgnatRule, 'name'>(['nat', 'cgnat', 'rule'].reduce(child, vpp), CGNAT_RULES)

export const cgnatRuleToOps = (before: CgnatRule | undefined, after: CgnatRule): ConfigOp[] =>
  entryToOps<CgnatRule>(cgnatPath('rule'), CGNAT_RULES, before, after)

const prefixLength = (prefix: string) =>
  prefix.trim() && !prefixError(prefix, false) ? Number(prefix.split('/')[1]) : undefined

/** The bytes that VPP reserves for the inside addresses of a rule: 1000
 * connections of 24 bytes for each. */
export function cgnatMemory(insidePrefix: string): number {
  const length = prefixLength(insidePrefix)
  return length === undefined ? 0 : 24_000 * 2 ** (32 - length)
}

/** Why the inside addresses don't fit into the main memory of VPP, which then
 * stops. VyOS doesn't check it. `others` is what the other rules need. */
export function cgnatMemoryError(insidePrefix: string, others: number, heap: number): string | undefined {
  // VPP can't count more connections than those of a /11.
  if ((prefixLength(insidePrefix) ?? 32) < 11) return 'Too many for one rule: at most a /11.'
  const needed = cgnatMemory(insidePrefix)
  if (needed && needed + others > heap) {
    return `Needs ${formatBytes(needed)}${others ? `, and the other rules ${formatBytes(others)}` : ''}, but VPP only has ${formatBytes(heap)} of main memory.`
  }
}

/** Why VPP can't share the outside addresses. It would divide by zero and stop,
 * and VyOS doesn't check it. */
export function cgnatSharingError({ insidePrefix, outsidePrefix }: CgnatRule): string | undefined {
  const [inside, outside] = [prefixLength(insidePrefix), prefixLength(outsidePrefix)]
  if (inside === undefined || outside === undefined) return
  if (outside < inside) return `There must be at least as many inside as outside addresses: here, at most a /${inside}.`
  // An address has 64512 ports to share.
  if (outside - inside > 15) return `Too few for so many inside addresses: here, at least a /${inside + 15}.`
}
