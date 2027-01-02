import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { asArray, child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

export const mplsPath = (...rest: string[]) => ['protocols', 'mpls', ...rest]
export const ldpPath = (...rest: string[]) => mplsPath('ldp', ...rest)

// --- MPLS -----------------------------------------------------------------------

export interface MplsSettings {
  /** Those that accept packets with labels. */
  interfaces: string[]
  maximumTtl: string
  hideHops: boolean
}

const MPLS: FieldPaths<MplsSettings> = {
  interfaces: ['interface'],
  maximumTtl: ['parameters', 'maximum-ttl'],
  hideHops: ['parameters', 'no-propagate-ttl'],
}

export const parseMpls = (protocols: unknown): MplsSettings =>
  readFields<MplsSettings>(child(protocols, 'mpls'), { interfaces: [], maximumTtl: '', hideHops: false }, MPLS)

// VyOS only goes back to its defaults for the TTL without the node.
export const mplsSettingsToOps = (before: MplsSettings, after: MplsSettings): ConfigOp[] =>
  fieldOps<MplsSettings>(mplsPath(), before, after, MPLS, [['parameters']])

/** What VyOS doesn't undo in the settings for the TTL, because it only does
 * that if none of them is left. */
export function stuckTtl(committed: MplsSettings, after: MplsSettings): 'maximumTtl' | 'hideHops' | undefined {
  if (committed.hideHops && !after.hideHops && after.maximumTtl.trim()) return 'hideHops'
  if (committed.maximumTtl && !after.maximumTtl.trim() && after.hideHops) return 'maximumTtl'
}

// --- LDP ------------------------------------------------------------------------

/** What LDP has once for IPv4 and once for IPv6. */
export interface LdpFamily {
  transportAddress: string
  helloInterval: string
  helloHoldtime: string
  sessionHoldtime: string
  targetedAccept: boolean
  targetedNeighbors: string[]
  targetedInterval: string
  targetedHoldtime: string
  importNetworks: string
  importNeighbors: string
  exportNetworks: string
  exportNeighbors: string
  allocate: string
  explicitNull: boolean
}

interface LdpGeneral {
  routerId: string
  orderedControl: boolean
  preferIpv4: boolean
  ciscoInterop: boolean
}

export interface LdpSettings extends LdpGeneral {
  ipv4: LdpFamily
  ipv6: LdpFamily
}

export interface Ldp extends LdpSettings {
  enabled: boolean
}

const GENERAL: FieldPaths<LdpGeneral> = {
  routerId: ['router-id'],
  orderedControl: ['parameters', 'ordered-control'],
  preferIpv4: ['parameters', 'transport-prefer-ipv4'],
  ciscoInterop: ['parameters', 'cisco-interop-tlv'],
}

export const LDP_FAMILIES = ['ipv4', 'ipv6'] as const

function familyPaths(family: 'ipv4' | 'ipv6'): FieldPaths<LdpFamily> {
  const list = family === 'ipv6' ? 'access-list6' : 'access-list'
  return {
    transportAddress: ['discovery', `transport-${family}-address`],
    helloInterval: ['discovery', `hello-${family}-interval`],
    helloHoldtime: ['discovery', `hello-${family}-holdtime`],
    sessionHoldtime: ['discovery', `session-${family}-holdtime`],
    targetedAccept: ['targeted-neighbor', family, 'enable'],
    targetedNeighbors: ['targeted-neighbor', family, 'address'],
    targetedInterval: ['targeted-neighbor', family, 'hello-interval'],
    targetedHoldtime: ['targeted-neighbor', family, 'hello-holdtime'],
    importNetworks: ['import', family, 'import-filter', `filter-${list}`],
    importNeighbors: ['import', family, 'import-filter', `neighbor-${list}`],
    exportNetworks: ['export', family, 'export-filter', `filter-${list}`],
    exportNeighbors: ['export', family, 'export-filter', `neighbor-${list}`],
    allocate: ['allocation', family, list],
    explicitNull: ['export', family, 'explicit-null'],
  }
}

const blankFamily = (): LdpFamily => ({
  transportAddress: '',
  helloInterval: '',
  helloHoldtime: '',
  sessionHoldtime: '',
  targetedAccept: false,
  targetedNeighbors: [],
  targetedInterval: '',
  targetedHoldtime: '',
  importNetworks: '',
  importNeighbors: '',
  exportNetworks: '',
  exportNeighbors: '',
  allocate: '',
  explicitNull: false,
})

export function parseLdp(protocols: unknown): Ldp {
  const node = child(child(protocols, 'mpls'), 'ldp')
  return {
    ...readFields<LdpGeneral>(
      node,
      { routerId: '', orderedControl: false, preferIpv4: false, ciscoInterop: false },
      GENERAL,
    ),
    ipv4: readFields(node, blankFamily(), familyPaths('ipv4')),
    ipv6: readFields(node, blankFamily(), familyPaths('ipv6')),
    enabled: node !== undefined,
  }
}

export const ldpSettingsToOps = (before: LdpSettings, after: LdpSettings): ConfigOp[] => [
  ...fieldOps<LdpGeneral>(ldpPath(), before, after, GENERAL, [['parameters']]),
  ...LDP_FAMILIES.flatMap((family) =>
    fieldOps<LdpFamily>(ldpPath(), before[family], after[family], familyPaths(family), [
      ['targeted-neighbor', family],
      ['import', family],
      ['export', family],
      ['allocation', family],
    ]),
  ),
]

/** Whether anything but the transport address is set, which then does nothing
 * without that address. */
export const isFamilyUnused = (values: LdpFamily): boolean =>
  !values.transportAddress.trim() &&
  JSON.stringify({ ...values, transportAddress: '' }) !== JSON.stringify(blankFamily())

/** The lists that VyOS uses as filters. It ignores one for the neighbors without
 * one for the networks. */
const activeFilters = (values: LdpFamily): string[][] =>
  [
    [values.importNetworks, values.importNeighbors],
    [values.exportNetworks, values.exportNeighbors],
  ].map(([networks, neighbors]) =>
    values.transportAddress.trim() && networks.trim() ? [networks.trim(), neighbors.trim()] : [],
  )

/** Sessions that end: those over a family, with neighbors that have both
 * families, or with neighbors that are only reached over other routers. */
export type EndedSessions = 'all' | ('ipv4' | 'ipv6' | 'bothFamilies' | 'targeted')[]

const hasBothFamilies = ({ ipv4, ipv6 }: LdpSettings) => !!ipv4.transportAddress.trim() && !!ipv6.transportAddress.trim()

/** Whether the choices that neighbors with both families have to share change.
 * They stay disconnected until both sides have the same. */
export const changesSharedChoice = (before: LdpSettings, after: LdpSettings): boolean =>
  hasBothFamilies(before) && (before.preferIpv4 !== after.preferIpv4 || before.ciscoInterop !== after.ciscoInterop)

/** Which sessions end when the settings change, some of them only after the
 * hold time. Other settings don't end any. */
export function endedSessions(before: LdpSettings, after: LdpSettings): EndedSessions {
  const isAll =
    before.routerId !== after.routerId.trim() ||
    before.orderedControl !== after.orderedControl ||
    LDP_FAMILIES.some(
      (family) => JSON.stringify(activeFilters(before[family])) !== JSON.stringify(activeFilters(after[family])),
    )
  if (isAll) return 'all'

  const used = LDP_FAMILIES.filter((family) => before[family].transportAddress)
  const losesTargeted = used.some(
    (family) =>
      (before[family].targetedAccept && !after[family].targetedAccept) ||
      before[family].targetedNeighbors.some((address) => !after[family].targetedNeighbors.includes(address)),
  )
  // Neighbors see from the hellos whether this router has one family or both.
  const changesBoth =
    changesSharedChoice(before, after) || (used.length > 0 && hasBothFamilies(before) !== hasBothFamilies(after))
  return [
    ...used.filter((family) => before[family].transportAddress !== after[family].transportAddress.trim()),
    ...(changesBoth ? (['bothFamilies'] as const) : []),
    ...(losesTargeted ? (['targeted'] as const) : []),
  ]
}

export interface LdpStart {
  routerId: string
  transportAddress: string
  interfaces: string[]
}

/** What VyOS needs to switch LDP on. Without MPLS on the interfaces too, the
 * router would drop the packets with the labels. */
export function ldpStartToOps({ routerId, transportAddress, interfaces }: LdpStart, withMpls: string[]): ConfigOp[] {
  const address = transportAddress.trim()
  if (!routerId.trim() && !address && interfaces.length === 0) return []
  const family = address.includes(':') ? 'ipv6' : 'ipv4'
  return [
    { op: 'set', path: ldpPath('router-id'), value: routerId.trim() },
    { op: 'set', path: ldpPath('discovery', `transport-${family}-address`), value: address },
    ...interfaces.map((name): ConfigOp => ({ op: 'set', path: ldpPath('interface', name) })),
    ...mplsOnOps(interfaces, withMpls),
  ]
}

/** Switches MPLS on for the interfaces that don't have it. */
export const mplsOnOps = (interfaces: string[], withMpls: string[]): ConfigOp[] =>
  interfaces
    .filter((name) => !withMpls.includes(name))
    .map((name) => ({ op: 'set', path: mplsPath('interface'), value: name, additive: true }))

export interface LdpInterface {
  name: string
  noExtraHello: boolean
}

export const parseLdpInterfaces = (protocols: unknown): LdpInterface[] =>
  childEntries(child(child(protocols, 'mpls'), 'ldp'), 'interface').map(([name, node]) => ({
    name,
    noExtraHello: child(node, 'disable-establish-hello') !== undefined,
  }))

export function ldpInterfaceToOps(
  before: LdpInterface | undefined,
  after: LdpInterface,
  withMpls: string[],
): ConfigOp[] {
  const name = after.name.trim()
  const path = ldpPath('interface', name)
  const ops = fieldOps<Omit<LdpInterface, 'name'>>(path, before ?? { noExtraHello: false }, after, {
    noExtraHello: ['disable-establish-hello'],
  })
  if (before) return ops
  return [...(ops.length > 0 ? ops : [{ op: 'set', path } satisfies ConfigOp]), ...mplsOnOps([name], withMpls)]
}

interface NeighborOptions {
  password: Secret
  sessionHoldtime: string
  ttlSecurity: string
}

export interface LdpNeighborConfig extends NeighborOptions {
  /** Its router ID. */
  name: string
  hasPassword: boolean
}

const NEIGHBOR: FieldPaths<NeighborOptions> = {
  password: ['password'],
  sessionHoldtime: ['session-holdtime'],
  ttlSecurity: ['ttl-security'],
}

export const blankLdpNeighbor = (): LdpNeighborConfig => ({
  name: '',
  hasPassword: false,
  password: undefined,
  sessionHoldtime: '',
  ttlSecurity: '',
})

export const parseLdpNeighbors = (protocols: unknown): LdpNeighborConfig[] =>
  childEntries(child(child(protocols, 'mpls'), 'ldp'), 'neighbor').map(([name, node]) => ({
    ...readFields<NeighborOptions>(node, blankLdpNeighbor(), NEIGHBOR),
    name,
    hasPassword: child(node, 'password') !== undefined,
  }))

export function ldpNeighborToOps(before: LdpNeighborConfig | undefined, after: LdpNeighborConfig): ConfigOp[] {
  const path = ldpPath('neighbor', after.name.trim())
  const ops = fieldOps<NeighborOptions>(path, before ?? blankLdpNeighbor(), after, NEIGHBOR)
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

/** Whether a change of the entry ends the session with the neighbor. */
export const endsNeighborSession = (before: LdpNeighborConfig | undefined, after: LdpNeighborConfig): boolean =>
  ldpNeighborToOps(before ?? { ...blankLdpNeighbor(), name: after.name }, after).length > 0

export function ldpPasswordError(password: Secret): string | undefined {
  if (!password) return
  if (/["']/.test(password)) return "Leave out the quotes (' and \")."
  // The routing service cuts off the rest without a word.
  if (/\s/.test(password) || password.length > 80) return 'Up to 80 characters without spaces.'
}

/** Why VyOS would reject the queued changes to LDP. */
export function ldpProblems(protocols: unknown): string[] {
  const { enabled, routerId, ipv4, ipv6 } = parseLdp(protocols)
  if (!enabled) return []
  return [
    !routerId && 'LDP needs a router ID.',
    !ipv4.transportAddress && !ipv6.transportAddress && 'LDP needs a transport address.',
    parseLdpInterfaces(protocols).length === 0 && 'LDP needs at least one interface. Add one, or remove LDP.',
  ].filter((problem) => problem !== false)
}

/** Whether a protocol runs that can tell other routers the way to the transport
 * address of this one. */
export const hasIgp = (protocols: unknown): boolean =>
  ['ospf', 'ospfv3', 'isis', 'openfabric'].some((protocol) => child(protocols, protocol) !== undefined)

/** The LDP interfaces that drop packets with labels. */
export function withoutMpls(protocols: unknown): string[] {
  const enabled = asArray(child(child(protocols, 'mpls'), 'interface'))
  return parseLdpInterfaces(protocols)
    .map(({ name }) => name)
    .filter((name) => !enabled.includes(name))
}
