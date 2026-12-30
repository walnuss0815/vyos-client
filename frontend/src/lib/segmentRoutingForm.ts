import { entryOps, fieldOps, readFields, type FieldPaths } from './configOps'
import { child, childEntries, isRecord } from './configTree'
import { ipv6Groups } from './fieldChecks'
import { hasOtherOptions } from './firewallParse'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

export const segmentRoutingPath = (...rest: string[]) => ['protocols', 'segment-routing', ...rest]
export const locatorPath = (name: string) => segmentRoutingPath('srv6', 'locator', name)
export const segmentListPath = (name: string) => segmentRoutingPath('traffic-engineering', 'segment-list', name)

const nodeOf = (protocols: unknown) => child(protocols, 'segment-routing')

// --- settings -------------------------------------------------------------------

export interface SegmentRoutingSettings {
  sourceAddress: string
  importOspf: boolean
  importIsis: boolean
}

const SETTINGS: FieldPaths<SegmentRoutingSettings> = {
  sourceAddress: ['srv6', 'encapsulation', 'source-address'],
  importOspf: ['traffic-engineering', 'database-import-protocol', 'ospf'],
  importIsis: ['traffic-engineering', 'database-import-protocol', 'isis'],
}

export const parseSegmentRouting = (protocols: unknown): SegmentRoutingSettings =>
  readFields<SegmentRoutingSettings>(
    nodeOf(protocols),
    { sourceAddress: '', importOspf: false, importIsis: false },
    SETTINGS,
  )

/** An empty `srv6` still needs an interface, so it goes with its last option. */
export const segmentRoutingToOps = (
  before: SegmentRoutingSettings,
  after: SegmentRoutingSettings,
  hasLocators: boolean,
): ConfigOp[] =>
  fieldOps<SegmentRoutingSettings>(segmentRoutingPath(), before, after, SETTINGS, [
    ['srv6', ...(hasLocators ? ['encapsulation'] : [])],
    ['traffic-engineering', 'database-import-protocol'],
  ])

/** Why VyOS would reject the queued changes. */
export function segmentRoutingProblems(protocols: unknown): string[] {
  const needsInterface =
    child(nodeOf(protocols), 'srv6') !== undefined && parseSrv6Interfaces(protocols).length === 0
  return needsInterface
    ? ['SRv6 needs at least one interface that accepts it. Add one, or delete the locators and the source address.']
    : []
}

// --- SRv6 -----------------------------------------------------------------------

export interface Srv6Interface {
  name: string
  /** "drop", "ignore" or nothing for "accept". */
  hmac: string
}

// VyOS accepts SRv6 as soon as the interface is in the list.
export const parseSrv6Interfaces = (protocols: unknown): Srv6Interface[] =>
  childEntries(nodeOf(protocols), 'interface').map(([name, node]) => ({
    ...readFields<{ hmac: string }>(node, { hmac: '' }, { hmac: ['srv6', 'hmac'] }),
    name,
  }))

export function srv6InterfaceToOps(before: Srv6Interface | undefined, after: Srv6Interface): ConfigOp[] {
  const path = segmentRoutingPath('interface', after.name.trim())
  const ops = fieldOps<{ hmac: string }>(path, before ?? { hmac: '' }, after, { hmac: ['srv6', 'hmac'] })
  return !before && ops.length === 0 ? [{ op: 'set', path: [...path, 'srv6'] }] : ops
}

interface LocatorOptions {
  prefix: string
  blockBits: string
  nodeBits: string
  functionBits: string
  usid: boolean
  format: string
}

export interface Srv6Locator extends LocatorOptions {
  name: string
}

const LOCATOR: FieldPaths<LocatorOptions> = {
  prefix: ['prefix'],
  blockBits: ['block-len'],
  nodeBits: ['node-len'],
  functionBits: ['func-bits'],
  usid: ['behavior-usid'],
  format: ['format'],
}

export const LOCATOR_DEFAULTS = { blockBits: '40', nodeBits: '24', functionBits: '16' }

/** The only sizes that the routing service accepts for each format. */
export const LOCATOR_FORMATS: Record<string, { blockBits: number; nodeBits: number }> = {
  'usid-f3216': { blockBits: 32, nodeBits: 16 },
  'uncompressed-f4024': { blockBits: 40, nodeBits: 24 },
}

export const blankLocator = (): Srv6Locator => ({
  name: '',
  prefix: '',
  blockBits: '',
  nodeBits: '',
  functionBits: '',
  usid: false,
  format: '',
})

export const parseLocators = (protocols: unknown): Srv6Locator[] =>
  childEntries(child(nodeOf(protocols), 'srv6'), 'locator').map(([name, node]) => ({
    ...readFields<LocatorOptions>(node, blankLocator(), LOCATOR),
    name,
  }))

export function locatorToOps(before: Srv6Locator | undefined, after: Srv6Locator): ConfigOp[] {
  return fieldOps<LocatorOptions>(locatorPath(after.name.trim()), before ?? blankLocator(), after, LOCATOR)
}

/** What the routing service rejects about the sizes, if anything. */
export function locatorSizeError({ prefix, blockBits, nodeBits, format }: Srv6Locator): string | undefined {
  const length = Number(/\/(\d+)$/.exec(prefix.trim())?.[1])
  const block = Number(blockBits.trim() || LOCATOR_DEFAULTS.blockBits)
  const node = Number(nodeBits.trim() || LOCATOR_DEFAULTS.nodeBits)
  if (!length || Number.isNaN(block + node)) return
  if (block + node !== length) {
    return `Block and node have ${block + node} bits together, but the prefix has ${length}. Both have to be the same.`
  }
  const sizes = LOCATOR_FORMATS[format]
  if (sizes && length !== sizes.blockBits + sizes.nodeBits) {
    return `The format ${format} needs a prefix with /${sizes.blockBits + sizes.nodeBits}.`
  }
}

/** The sizes for a prefix that are used most, if there are any. */
export function usualSizes(prefix: string): { blockBits: string; nodeBits: string } | undefined {
  const length = /\/(\d+)$/.exec(prefix.trim())?.[1]
  if (length === '48') return { blockBits: '32', nodeBits: '16' }
  // The defaults of VyOS.
  if (length === '64') return { blockBits: '', nodeBits: '' }
}

/** Where a locator is used: in BGP and IS-IS, also in VRFs. */
export function locatorUses(config: unknown, name: string): string[] {
  const vrfs = childEntries(child(config, 'vrf'), 'name').map(
    ([vrf, node]) => [` of VRF ${vrf}`, child(node, 'protocols')] as const,
  )
  return [['', child(config, 'protocols')] as const, ...vrfs].flatMap(([place, protocols]) => [
    ...(child(child(child(protocols, 'bgp'), 'srv6'), 'locator') === name ? [`BGP${place}`] : []),
    ...(child(child(child(child(protocols, 'isis'), 'segment-routing'), 'srv6'), 'locator') === name
      ? [`IS-IS${place}`]
      : []),
  ])
}

const samePrefix = (a: string, b: string) => {
  const [first, second] = [a, b].map((prefix) => {
    const [address, length] = prefix.split('/')
    return `${ipv6Groups(address)?.join(':') ?? address}/${length}`
  })
  return first === second
}

/** What a rule can have and still match every packet to its destination, so
 * not `disable`. */
const UNCONDITIONAL = [
  ['action'],
  ['description'],
  ['log'],
  ['log-options'],
  ['add-address-to-group'],
  ['destination', 'address'],
  ['inbound-interface'],
]

/** The prefixes of locators that no rule drops before the router handles the
 * segments. `firewall` is the node of that name. */
export function openLocators(locators: Srv6Locator[], firewall: unknown): string[] {
  const chain = ['ipv6', 'prerouting', 'raw'].reduce(child, firewall)
  const dropped = childEntries(chain, 'rule')
    .filter(([, rule]) => child(rule, 'action') === 'drop' && !hasOtherOptions(rule, UNCONDITIONAL))
    .map(([, rule]) => String(child(child(rule, 'destination'), 'address') ?? ''))
  return locators
    .map(({ prefix }) => prefix)
    .filter((prefix) => prefix && !dropped.some((address) => samePrefix(address, prefix)))
}

// --- segment lists --------------------------------------------------------------

/** One step of the way. */
export interface Segment {
  index: string
  label: string
  /** "adjacency", "prefix" or nothing. */
  kind: string
  /** Of the link, for "adjacency". */
  source: string
  destination: string
  prefix: string
  /** "spf" or "strict-spf", for "prefix". */
  algorithm: string
}

export interface SegmentList {
  name: string
  segments: Segment[]
}

export const blankSegment = (index: string): Segment => ({
  index,
  label: '',
  kind: '',
  source: '',
  destination: '',
  prefix: '',
  algorithm: 'spf',
})

export const parseSegmentLists = (protocols: unknown): SegmentList[] =>
  childEntries(child(nodeOf(protocols), 'traffic-engineering'), 'segment-list').map(([name, node]) => ({
    name,
    segments: childEntries(node, 'index').map(([index, options]) => parseSegment(index, options)),
  }))

function parseSegment(index: string, node: unknown): Segment {
  const nai = child(node, 'nai')
  const kind = ['adjacency', 'prefix'].find((key) => child(nai, key) !== undefined) ?? ''
  const families = child(nai, kind)
  const options = child(families, 'ipv4') ?? child(families, 'ipv6')
  const read = (parent: unknown, key: string) => {
    const value = child(parent, key)
    return typeof value === 'string' ? value : ''
  }
  // The routing service uses the last one, if there are several.
  const [prefix = '', prefixOptions] = childEntries(options, 'prefix-identifier').at(-1) ?? []
  return {
    ...blankSegment(index),
    label: String(child(child(node, 'mpls'), 'label') ?? ''),
    kind,
    source: read(options, 'source-identifier'),
    destination: read(options, 'destination-identifier'),
    prefix,
    algorithm: child(child(prefixOptions, 'algorithm'), 'strict-spf') === undefined ? 'spf' : 'strict-spf',
  }
}

/** The place of a segment without its label. */
function naiOps(path: string[], { kind, source, destination, prefix, algorithm }: Segment): ConfigOp[] {
  if (!kind) return []
  const family = (kind === 'prefix' ? prefix : source).includes(':') ? 'ipv6' : 'ipv4'
  const base = [...path, 'nai', kind, family]
  if (kind === 'prefix') return [{ op: 'set', path: [...base, 'prefix-identifier', prefix.trim(), 'algorithm', algorithm] }]
  return [
    { op: 'set', path: [...base, 'source-identifier'], value: source.trim() },
    { op: 'set', path: [...base, 'destination-identifier'], value: destination.trim() },
  ]
}

export function segmentListToOps(before: SegmentList | undefined, after: SegmentList): ConfigOp[] {
  const path = [...segmentListPath(after.name.trim()), 'index']
  const old = before?.segments ?? []
  const labels = entryOps<Pick<Segment, 'index' | 'label'>, 'index'>({
    path,
    id: 'index',
    before: old,
    after: after.segments,
    blank: { label: '' },
    fields: { label: ['mpls', 'label'] },
    nodes: [['mpls']],
  })
  const places = after.segments.flatMap((segment) => {
    const base = [...path, segment.index.trim()]
    const previous = old.find(({ index }) => index === segment.index.trim())
    const [from, to] = [previous ? naiOps(base, previous) : [], naiOps(base, segment)]
    if (JSON.stringify(from) === JSON.stringify(to)) return []
    return [...(previous?.kind ? [{ op: 'delete', path: [...base, 'nai'] } satisfies ConfigOp] : []), ...to]
  })
  return [...labels, ...places]
}

export function nextIndex(segments: Segment[]): string {
  const highest = Math.max(0, ...segments.map(({ index }) => Number(index) || 0))
  return String((Math.floor(highest / 10) + 1) * 10)
}

/** Such as "16010, 192.0.2.1 → 192.0.2.2". */
export const describeSegments = ({ segments }: SegmentList): string =>
  [...segments]
    .sort((a, b) => compareNames(a.index, b.index))
    .map(({ label, kind, source, destination, prefix }) =>
      kind === 'adjacency' ? `${source} → ${destination}` : kind === 'prefix' ? prefix : label,
    )
    .join(', ')

export const isSegmentRoutingUsed = (protocols: unknown): boolean => {
  const node = nodeOf(protocols)
  return isRecord(node) && Object.values(node).some((value) => isRecord(value) && Object.keys(value).length > 0)
}
