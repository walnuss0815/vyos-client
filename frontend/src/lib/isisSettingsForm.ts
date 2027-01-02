import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { numberError } from './fieldChecks'
import {
  blankIsisCommonSettings,
  ISIS_COMMON_PATHS,
  ISIS_LEVELS,
  isisAuthenticationOps,
  isisPath,
  parseIsisAuthentication,
  type IsisAuthentication,
  type IsisCommonSettings,
  type IsisLevel,
} from './isisForm'
import { DEFAULT_LABELS, type LabelBlocks } from './ospfSettingsForm'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

export interface IsisDefaultRoute {
  /** Such as "ipv4 level-2", as in the configuration. */
  place: string
  always: boolean
  metric: string
  routeMap: string
}

export interface IsisSegment {
  prefix: string
  /** Whether `value` is counted from the first label for all routers. */
  kind: 'index' | 'absolute'
  value: string
  explicitNull: boolean
  keepLabel: boolean
}

/** Which of several backup routes is the best. */
export interface IsisTiebreaker {
  type: string
  index: string
  level1: boolean
  level2: boolean
}

interface PlainSettings extends IsisCommonSettings, LabelBlocks {
  net: string
  level: string
  metricStyle: string
  topology: string
  lspMtu: string
  highMetrics: boolean
  passiveOnly: boolean
  dynamicHostname: boolean
  initDelay: string
  shortDelay: string
  longDelay: string
  holddown: string
  timeToLearn: string
  ldpSync: boolean
  ldpSyncHolddown: string
  trafficEngineering: boolean
  trafficEngineeringAddress: string
  trafficEngineeringExport: boolean
  linkState: boolean
  labelDepth: string
  srv6Interface: string
  srv6Locator: string
  maxSegmentsLeft: string
  maxEndPop: string
  maxEncaps: string
  maxEndD: string
}

export interface IsisSettings extends PlainSettings {
  areaPassword: IsisAuthentication
  domainPassword: IsisAuthentication
  defaultRoutes: IsisDefaultRoute[]
  segments: IsisSegment[]
  /** Whether several backup routes don't share the traffic: "both", or some of
   * the levels, such as "level-1". */
  noLoadSharing: string
  /** Up to which importance prefixes get a backup route. */
  priorityLimit: Record<IsisLevel, string>
  tiebreakers: IsisTiebreaker[]
  /** The prefix list for the far ends of tunnels, and for which level it is if
   * not for both. */
  remoteList: string
  remoteLevel: string
}

const SPF_DELAY = 'spf-delay-ietf'
const SRV6 = ['segment-routing', 'srv6']

const PATHS: FieldPaths<PlainSettings> = {
  ...ISIS_COMMON_PATHS,
  net: ['net'],
  level: ['level'],
  metricStyle: ['metric-style'],
  topology: ['topology'],
  lspMtu: ['lsp-mtu'],
  highMetrics: ['advertise-high-metrics'],
  passiveOnly: ['advertise-passive-only'],
  dynamicHostname: ['dynamic-hostname'],
  initDelay: [SPF_DELAY, 'init-delay'],
  shortDelay: [SPF_DELAY, 'short-delay'],
  longDelay: [SPF_DELAY, 'long-delay'],
  holddown: [SPF_DELAY, 'holddown'],
  timeToLearn: [SPF_DELAY, 'time-to-learn'],
  ldpSync: ['ldp-sync'],
  ldpSyncHolddown: ['ldp-sync', 'holddown'],
  trafficEngineering: ['traffic-engineering', 'enable'],
  trafficEngineeringAddress: ['traffic-engineering', 'address'],
  trafficEngineeringExport: ['traffic-engineering', 'export'],
  linkState: ['distribute', 'link-state'],
  labelDepth: ['segment-routing', 'maximum-label-depth'],
  globalLow: ['segment-routing', 'global-block', 'low-label-value'],
  globalHigh: ['segment-routing', 'global-block', 'high-label-value'],
  localLow: ['segment-routing', 'local-block', 'low-label-value'],
  localHigh: ['segment-routing', 'local-block', 'high-label-value'],
  srv6Interface: [...SRV6, 'interface'],
  srv6Locator: [...SRV6, 'locator'],
  maxSegmentsLeft: [...SRV6, 'node-msd', 'max-segs-left'],
  maxEndPop: [...SRV6, 'node-msd', 'max-end-pop'],
  maxEncaps: [...SRV6, 'node-msd', 'max-h-encaps'],
  maxEndD: [...SRV6, 'node-msd', 'max-end-d'],
}

/** Empty, these would still be switched on, or VyOS rejects them. The empty
 * node-msd has to stay: the routing service can't remove it. */
const NODES = [
  [SPF_DELAY],
  ['ldp-sync'],
  ['traffic-engineering'],
  ['distribute'],
  SRV6,
  ['segment-routing', 'global-block'],
  ['segment-routing', 'local-block'],
]

const DEFAULT_ROUTES = {
  id: 'place' as const,
  blank: { always: false, metric: '', routeMap: '' },
  fields: { always: ['always'], metric: ['metric'], routeMap: ['route-map'] },
}
export const DEFAULT_ROUTE_PLACES = ['ipv4 level-1', 'ipv4 level-2', 'ipv6 level-1', 'ipv6 level-2']

const SEGMENT_PATHS = { value: ['value'], explicitNull: ['explicit-null'], keepLabel: ['no-php-flag'] }

const REROUTE = ['fast-reroute', 'lfa']
const PRIORITY_LIMIT = [...REROUTE, 'local', 'priority-limit']
const TIEBREAKER = [...REROUTE, 'local', 'tiebreaker']
const TIEBREAKERS = {
  id: 'name' as const,
  blank: { level1: false, level2: false },
  fields: { level1: ['level-1'], level2: ['level-2'] },
}
/** From the strictest to the one with the most prefixes. */
export const PRIORITIES = ['critical', 'high', 'medium']

const blankPlainSettings = (): PlainSettings => ({
  ...blankIsisCommonSettings(),
  net: '',
  level: '',
  metricStyle: '',
  topology: '',
  lspMtu: '',
  highMetrics: false,
  passiveOnly: false,
  dynamicHostname: false,
  initDelay: '',
  shortDelay: '',
  longDelay: '',
  holddown: '',
  timeToLearn: '',
  ldpSync: false,
  ldpSyncHolddown: '',
  trafficEngineering: false,
  trafficEngineeringAddress: '',
  trafficEngineeringExport: false,
  linkState: false,
  labelDepth: '',
  globalLow: '',
  globalHigh: '',
  localLow: '',
  localHigh: '',
  srv6Interface: '',
  srv6Locator: '',
  maxSegmentsLeft: '',
  maxEndPop: '',
  maxEncaps: '',
  maxEndD: '',
})

const at = (node: unknown, path: string[]) => path.reduce(child, node)
const levelsIn = (node: unknown) => ISIS_LEVELS.filter((level) => child(node, level) !== undefined).join(' ')

export const blankIsisSegment = (): IsisSegment => ({
  prefix: '',
  kind: 'index',
  value: '',
  explicitNull: false,
  keepLabel: false,
})

export function parseIsis(protocols: unknown): IsisSettings & { enabled: boolean } {
  const node = child(protocols, 'isis')
  const noLoadSharing = at(node, [...REROUTE, 'local', 'load-sharing', 'disable'])
  const limitOf = (level: IsisLevel) =>
    PRIORITIES.find((priority) => at(node, [...PRIORITY_LIMIT, priority, level]) !== undefined) ?? ''
  const [remoteList = '', remoteNode] = childEntries(at(node, [...REROUTE, 'remote']), 'prefix-list')[0] ?? []
  return {
    ...readFields(node, blankPlainSettings(), PATHS),
    enabled: node !== undefined,
    areaPassword: parseIsisAuthentication(child(node, 'area-password')),
    domainPassword: parseIsisAuthentication(child(node, 'domain-password')),
    defaultRoutes: ['ipv4', 'ipv6'].flatMap((family) =>
      readEntries<IsisDefaultRoute, 'place'>(at(node, ['default-information', 'originate', family]), DEFAULT_ROUTES)
        .map((route) => ({ ...route, place: `${family} ${route.place}` }))
        .sort((a, b) => compareNames(a.place, b.place)),
    ),
    segments: childEntries(child(node, 'segment-routing'), 'prefix').map(([prefix, options]) => {
      // VyOS uses the index if there are both.
      const kind = child(options, 'index') === undefined && child(options, 'absolute') !== undefined ? 'absolute' : 'index'
      return { ...readFields<Omit<IsisSegment, 'prefix' | 'kind'>>(child(options, kind), blankIsisSegment(), SEGMENT_PATHS), prefix, kind }
    }),
    noLoadSharing: noLoadSharing === undefined ? '' : levelsIn(noLoadSharing) || 'both',
    priorityLimit: { 'level-1': limitOf('level-1'), 'level-2': limitOf('level-2') },
    tiebreakers: childEntries(at(node, [...REROUTE, 'local']), 'tiebreaker').flatMap(([type, options]) =>
      childEntries(options, 'index').map(([index, levels]) => ({
        ...readFields(levels, TIEBREAKERS.blank, TIEBREAKERS.fields),
        type,
        index,
      })),
    ),
    remoteList,
    remoteLevel: levelsIn(remoteNode),
  }
}

/** The names of some entries consist of several nodes, such as "ipv4 level-2". */
const splitNames = (ops: ConfigOp[]) => ops.map((op) => ({ ...op, path: op.path.flatMap((key) => key.split(' ')) }))

export function isisSettingsToOps(root: string[], before: IsisSettings, after: IsisSettings): ConfigOp[] {
  const path = (...rest: string[]) => isisPath(root, ...rest)
  const named = (tiebreakers: IsisTiebreaker[]) =>
    tiebreakers.map(({ type, index, level1, level2 }) => ({ name: `${type} index ${index.trim()}`, level1, level2 }))
  const ops = [
    ...fieldOps<PlainSettings>(path(), before, after.ldpSync ? after : { ...after, ldpSyncHolddown: '' }, PATHS, NODES),
    ...isisAuthenticationOps(path('area-password'), before.areaPassword, after.areaPassword),
    ...isisAuthenticationOps(path('domain-password'), before.domainPassword, after.domainPassword),
    ...splitNames(
      entryOps<IsisDefaultRoute, 'place'>({
        path: path('default-information', 'originate'),
        before: before.defaultRoutes,
        after: after.defaultRoutes,
        ...DEFAULT_ROUTES,
      }),
    ),
    ...segmentOps(path('segment-routing', 'prefix'), before.segments, after.segments),
    ...loadSharingOps(path(...REROUTE, 'local', 'load-sharing'), before.noLoadSharing, after.noLoadSharing),
    ...ISIS_LEVELS.flatMap((level) => {
      const [old, limit] = [before.priorityLimit[level], after.priorityLimit[level]]
      if (old === limit) return []
      return [
        ...(old ? [{ op: 'delete', path: path(...PRIORITY_LIMIT, old, level) } satisfies ConfigOp] : []),
        ...(limit ? [{ op: 'set', path: path(...PRIORITY_LIMIT, limit, level) } satisfies ConfigOp] : []),
      ]
    }),
    ...splitNames(
      entryOps({ path: path(...TIEBREAKER), before: named(before.tiebreakers), after: named(after.tiebreakers), ...TIEBREAKERS }),
    ),
    ...remoteListOps(path(...REROUTE, 'remote', 'prefix-list'), before, after),
  ]
  if (!hasSegmentRouting(before) || hasSegmentRouting(after)) return ops
  // Older versions of VyOS keep it switched on as long as the empty node is there.
  return [
    ...ops.filter((op) => op.path[path().length] !== 'segment-routing'),
    { op: 'delete', path: path('segment-routing') },
  ]
}

const SEGMENT_ROUTING_KEYS = (Object.keys(PATHS) as (keyof PlainSettings)[]).filter(
  (key) => PATHS[key][0] === 'segment-routing',
)
const hasSegmentRouting = (settings: IsisSettings) =>
  settings.segments.length > 0 || SEGMENT_ROUTING_KEYS.some((key) => String(settings[key]).trim())

function segmentOps(path: string[], before: IsisSegment[], after: IsisSegment[]): ConfigOp[] {
  const isKept = ({ prefix }: IsisSegment) => after.some((segment) => segment.prefix.trim() === prefix)
  return [
    ...before.filter((segment) => !isKept(segment)).map(({ prefix }): ConfigOp => ({ op: 'delete', path: [...path, prefix] })),
    ...after.flatMap((segment) => {
      const base = [...path, segment.prefix.trim()]
      const old = before.find(({ prefix }) => prefix === segment.prefix.trim())
      const same = old?.kind === segment.kind ? old : blankIsisSegment()
      return [
        ...(old && old.kind !== segment.kind ? [{ op: 'delete', path: [...base, old.kind] } satisfies ConfigOp] : []),
        ...fieldOps<Omit<IsisSegment, 'prefix' | 'kind'>>([...base, segment.kind], same, segment, SEGMENT_PATHS),
      ]
    }),
  ]
}

function loadSharingOps(path: string[], before: string, after: string): ConfigOp[] {
  if (before === after) return []
  const levels = after === 'both' ? [[]] : after ? after.split(' ').map((level) => [level]) : []
  return [
    ...(before ? [{ op: 'delete', path } satisfies ConfigOp] : []),
    ...levels.map((level): ConfigOp => ({ op: 'set', path: [...path, 'disable', ...level] })),
  ]
}

function remoteListOps(path: string[], before: IsisSettings, after: IsisSettings): ConfigOp[] {
  const [old, list] = [before.remoteList, after.remoteList.trim()]
  if (old === list && (!list || before.remoteLevel === after.remoteLevel)) return []
  const levels = after.remoteLevel ? after.remoteLevel.split(' ').map((level) => [level]) : [[]]
  return [
    ...(old ? [{ op: 'delete', path: [...path, old] } satisfies ConfigOp] : []),
    ...(list ? levels.map((level): ConfigOp => ({ op: 'set', path: [...path, list, ...level] })) : []),
  ]
}

// --- checks --------------------------------------------------------------------

export const SPF_DELAYS = ['initDelay', 'shortDelay', 'longDelay', 'holddown', 'timeToLearn'] as const

/** VyOS only accepts all of these times or none. */
export const isSpfDelayIncomplete = (settings: PlainSettings) =>
  SPF_DELAYS.some((key) => settings[key].trim()) && SPF_DELAYS.some((key) => !settings[key].trim())

/** What VyOS or its routing service rejects about the label of a prefix. After a
 * number that is there twice, the service ignores all other changes too. */
export function segmentValueError({ kind, value }: IsisSegment, settings: IsisSettings): string | undefined {
  const number = value.trim()
  if (!number) return
  const same = settings.segments.filter((other) => other.kind === kind && other.value.trim() && Number(other.value) === Number(number))
  if (same.length > 1) return `Another prefix has the ${kind === 'index' ? 'index' : 'label'} ${number} already.`
  if (kind === 'absolute') return numberError(value, 16, 1048575)
  const isSet = settings.globalLow.trim() && settings.globalHigh.trim()
  const { globalLow, globalHigh } = isSet ? settings : DEFAULT_LABELS
  const size = Number(globalHigh) - Number(globalLow)
  return numberError(value, 0, size >= 0 ? Math.min(size, 65535) : 65535)
}

/** VyOS rejects a number for two rules. Its routing service allows each rule once
 * for a level, and ignores all other changes after that. */
export function tiebreakerErrors(tiebreaker: IsisTiebreaker, all: IsisTiebreaker[]): { type?: string; index?: string } {
  const others = all.filter((other) => other !== tiebreaker)
  const { type, index, level1, level2 } = tiebreaker
  const isTwice = others.some((other) => other.type === type && ((level1 && other.level1) || (level2 && other.level2)))
  return {
    type: type && isTwice ? 'Already in the list for this level. Choose another one.' : undefined,
    index:
      index.trim() && others.some((other) => Number(other.index || NaN) === Number(index))
        ? `Another rule has the number ${index.trim()}.`
        : numberError(index, 1, 255),
  }
}
