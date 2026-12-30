import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import { ospfPath, type OspfVersion } from './ospfForm'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

/** Announces a default route. An empty node does that too. */
export interface OspfDefaultRoute {
  active: boolean
  always: boolean
  metric: string
  metricType: string
  routeMap: string
}

/** One route instead of all redistributed ones in a network. */
export interface OspfSummary {
  prefix: string
  tag: string
  hidden: boolean
}

/** Filters the redistributed routes from some sources. */
export interface OspfFilter {
  list: string
  sources: string[]
}

export interface OspfNeighborEntry {
  address: string
  priority: string
  pollInterval: string
}

export interface OspfSegment {
  prefix: string
  index: string
  explicitNull: boolean
  keepLabel: boolean
}

interface PlainSettings {
  routerId: string
  referenceBandwidth: string
  distance: string
  distanceExternal: string
  distanceInterArea: string
  distanceIntraArea: string
  gracefulRestart: boolean
  gracePeriod: string
  helper: boolean
  helperRouters: string[]
  helperPlannedOnly: boolean
  helperIgnoresChanges: boolean
  helperMaxPeriod: string
  logChanges: boolean
  logDetails: boolean

  // Only OSPFv2 has the rest.
  defaultMetric: string
  maximumPaths: string
  /** "default" makes all interfaces passive. */
  passive: string
  spfDelay: string
  spfHoldtime: string
  spfMaxHoldtime: string
  refreshInterval: string
  summaryDelay: string
  abrType: string
  rfc1583: boolean
  rfc7474: boolean
  opaque: boolean
  avoid: boolean
  avoidAfterStart: string
  avoidBeforeStop: string
  segmentRouting: boolean
  labelDepth: string
  globalLow: string
  globalHigh: string
  localLow: string
  localHigh: string
  trafficEngineering: boolean
  trafficEngineeringAddress: string
  ldpSync: boolean
  ldpSyncHolddown: string
}

export interface OspfSettings extends PlainSettings {
  defaultRoute: OspfDefaultRoute
  summaries: OspfSummary[]
  filters: OspfFilter[]
  neighbors: OspfNeighborEntry[]
  segments: OspfSegment[]
}

const HELPER = ['graceful-restart', 'helper']
const SPF = ['timers', 'throttle', 'spf']
const AVOID = ['max-metric', 'router-lsa']

const settingsPaths = (version: OspfVersion): FieldPaths<PlainSettings> => ({
  routerId: ['parameters', 'router-id'],
  referenceBandwidth: ['auto-cost', 'reference-bandwidth'],
  distance: ['distance', 'global'],
  distanceExternal: ['distance', version, 'external'],
  distanceInterArea: ['distance', version, 'inter-area'],
  distanceIntraArea: ['distance', version, 'intra-area'],
  gracefulRestart: ['graceful-restart'],
  gracePeriod: ['graceful-restart', 'grace-period'],
  helper: [...HELPER, 'enable'],
  helperRouters: [...HELPER, 'enable', 'router-id'],
  helperPlannedOnly: [...HELPER, 'planned-only'],
  helperIgnoresChanges: [...HELPER, version === 'ospf' ? 'no-strict-lsa-checking' : 'lsa-check-disable'],
  helperMaxPeriod: [...HELPER, 'supported-grace-time'],
  logChanges: ['log-adjacency-changes'],
  logDetails: ['log-adjacency-changes', 'detail'],

  defaultMetric: ['default-metric'],
  maximumPaths: ['maximum-paths'],
  passive: ['passive-interface'],
  spfDelay: [...SPF, 'delay'],
  spfHoldtime: [...SPF, 'initial-holdtime'],
  spfMaxHoldtime: [...SPF, 'max-holdtime'],
  refreshInterval: ['refresh', 'timers'],
  summaryDelay: ['aggregation', 'timer'],
  abrType: ['parameters', 'abr-type'],
  rfc1583: ['compatible', 'rfc1583'],
  rfc7474: ['compatible', 'rfc7474'],
  opaque: ['capability', 'opaque'],
  avoid: [...AVOID, 'administrative'],
  avoidAfterStart: [...AVOID, 'on-startup'],
  avoidBeforeStop: [...AVOID, 'on-shutdown'],
  segmentRouting: ['segment-routing'],
  labelDepth: ['segment-routing', 'maximum-label-depth'],
  globalLow: ['segment-routing', 'global-block', 'low-label-value'],
  globalHigh: ['segment-routing', 'global-block', 'high-label-value'],
  localLow: ['segment-routing', 'local-block', 'low-label-value'],
  localHigh: ['segment-routing', 'local-block', 'high-label-value'],
  trafficEngineering: ['mpls-te', 'enable'],
  trafficEngineeringAddress: ['mpls-te', 'router-address'],
  ldpSync: ['ldp-sync'],
  ldpSyncHolddown: ['ldp-sync', 'holddown'],
})

/** FRR rejects what VyOS makes of the empty nodes of `distance` and of the
 * label blocks. Empty, some of the others would still be switched on. */
const nodesToDelete = (version: OspfVersion) => [
  ['distance', version],
  ['graceful-restart'],
  [...HELPER, 'enable'],
  ['log-adjacency-changes'],
  ['segment-routing'],
  ['segment-routing', 'global-block'],
  ['segment-routing', 'local-block'],
  ['ldp-sync'],
]

const DEFAULT_ROUTE_PATHS: FieldPaths<OspfDefaultRoute> = {
  active: [],
  always: ['always'],
  metric: ['metric'],
  metricType: ['metric-type'],
  routeMap: ['route-map'],
}

const SUMMARIES = {
  id: 'prefix' as const,
  blank: { tag: '', hidden: false },
  fields: { tag: ['tag'], hidden: ['no-advertise'] },
}
const FILTERS = { id: 'list' as const, blank: { sources: [] as string[] }, fields: { sources: ['export'] } }
const NEIGHBORS = {
  id: 'address' as const,
  blank: { priority: '', pollInterval: '' },
  fields: { priority: ['priority'], pollInterval: ['poll-interval'] },
}
const SEGMENTS = {
  id: 'prefix' as const,
  blank: { index: '', explicitNull: false, keepLabel: false },
  fields: {
    index: ['index', 'value'],
    explicitNull: ['index', 'explicit-null'],
    keepLabel: ['index', 'no-php-flag'],
  },
  nodes: [['index']],
}

export const blankOspfDefaultRoute = (): OspfDefaultRoute => ({
  active: false,
  always: false,
  metric: '',
  metricType: '',
  routeMap: '',
})

const blankPlainSettings = (): PlainSettings => ({
  routerId: '',
  referenceBandwidth: '',
  distance: '',
  distanceExternal: '',
  distanceInterArea: '',
  distanceIntraArea: '',
  gracefulRestart: false,
  gracePeriod: '',
  helper: false,
  helperRouters: [],
  helperPlannedOnly: false,
  helperIgnoresChanges: false,
  helperMaxPeriod: '',
  logChanges: false,
  logDetails: false,
  defaultMetric: '',
  maximumPaths: '',
  passive: '',
  spfDelay: '',
  spfHoldtime: '',
  spfMaxHoldtime: '',
  refreshInterval: '',
  summaryDelay: '',
  abrType: '',
  rfc1583: false,
  rfc7474: false,
  opaque: false,
  avoid: false,
  avoidAfterStart: '',
  avoidBeforeStop: '',
  segmentRouting: false,
  labelDepth: '',
  globalLow: '',
  globalHigh: '',
  localLow: '',
  localHigh: '',
  trafficEngineering: false,
  trafficEngineeringAddress: '',
  ldpSync: false,
  ldpSyncHolddown: '',
})

export function parseOspfSettings(protocols: unknown, version: OspfVersion): OspfSettings {
  const ospf = child(protocols, version)
  const byName = <E>(entries: E[], name: (entry: E) => string) =>
    entries.sort((a, b) => compareNames(name(a), name(b)))
  return {
    ...readFields(ospf, blankPlainSettings(), settingsPaths(version)),
    defaultRoute: readFields(
      child(child(ospf, 'default-information'), 'originate'),
      blankOspfDefaultRoute(),
      DEFAULT_ROUTE_PATHS,
    ),
    summaries: byName(readEntries<OspfSummary, 'prefix'>(child(ospf, 'summary-address'), SUMMARIES), (e) => e.prefix),
    filters: byName(readEntries<OspfFilter, 'list'>(child(ospf, 'access-list'), FILTERS), (e) => e.list),
    neighbors: byName(readEntries<OspfNeighborEntry, 'address'>(child(ospf, 'neighbor'), NEIGHBORS), (e) => e.address),
    segments: byName(
      readEntries<OspfSegment, 'prefix'>(child(child(ospf, 'segment-routing'), 'prefix'), SEGMENTS),
      (e) => e.prefix,
    ),
  }
}

/** Without what belongs to something that is switched off. */
function used(settings: OspfSettings): PlainSettings {
  return {
    ...settings,
    ...(!settings.gracefulRestart && {
      gracePeriod: '',
      helper: false,
      helperPlannedOnly: false,
      helperIgnoresChanges: false,
      helperMaxPeriod: '',
    }),
    ...(!(settings.gracefulRestart && settings.helper) && { helperRouters: [] }),
    ...(!settings.logChanges && { logDetails: false }),
    ...(!settings.segmentRouting && {
      labelDepth: '',
      globalLow: '',
      globalHigh: '',
      localLow: '',
      localHigh: '',
    }),
    ...(!settings.ldpSync && { ldpSyncHolddown: '' }),
  }
}

export function ospfSettingsToOps(
  root: string[],
  version: OspfVersion,
  before: OspfSettings,
  after: OspfSettings,
): ConfigOp[] {
  const path = (...rest: string[]) => ospfPath(root, version, ...rest)
  return [
    ...fieldOps<PlainSettings>(path(), before, used(after), settingsPaths(version), nodesToDelete(version)),
    ...fieldOps(
      path('default-information', 'originate'),
      before.defaultRoute,
      after.defaultRoute.active ? after.defaultRoute : blankOspfDefaultRoute(),
      DEFAULT_ROUTE_PATHS,
      [[]],
    ),
    ...entryOps<OspfSummary, 'prefix'>({
      path: path('summary-address'),
      before: before.summaries,
      after: after.summaries,
      ...SUMMARIES,
    }),
    ...entryOps<OspfFilter, 'list'>({
      path: path('access-list'),
      before: before.filters,
      after: after.filters,
      ...FILTERS,
    }),
    ...entryOps<OspfNeighborEntry, 'address'>({
      path: path('neighbor'),
      before: before.neighbors,
      after: after.neighbors,
      ...NEIGHBORS,
    }),
    // Without segment routing, they go with its node.
    ...(after.segmentRouting
      ? entryOps<OspfSegment, 'prefix'>({
          path: path('segment-routing', 'prefix'),
          before: before.segments,
          after: after.segments,
          ...SEGMENTS,
        })
      : []),
  ]
}

/** What VyOS or its routing service rejects about the label ranges. */
export function labelBlockErrors(settings: PlainSettings): { global?: string; local?: string } {
  const [globalLow, globalHigh, localLow, localHigh] = [
    settings.globalLow,
    settings.globalHigh,
    settings.localLow,
    settings.localHigh,
  ].map((value) => value.trim())
  const incomplete = 'Enter both ends.'
  const swapped = 'The first label has to be lower than the last one.'

  const global =
    !globalLow !== !globalHigh ? incomplete : Number(globalLow) > Number(globalHigh) ? swapped : undefined
  if (!localLow && !localHigh) return { global }
  if (!localLow || !localHigh) return { global, local: incomplete }
  if (Number(localLow) > Number(localHigh)) return { global, local: swapped }
  if (!globalLow && !globalHigh) return { global, local: 'Enter the labels for all routers too.' }
  const overlap = Number(localLow) <= Number(globalHigh) && Number(localHigh) >= Number(globalLow)
  return { global, local: overlap ? 'These labels must not be among those for all routers.' : undefined }
}

/** The labels that the routing service uses if none are set. */
export const DEFAULT_LABELS = { globalLow: '16000', globalHigh: '23999', localLow: '15000', localHigh: '15999' }

/** Whether the routing service can't remove the labels for all routers: it only
 * knows how together with labels for this router, and hides its defaults. */
export function areLabelsStuck(settings: PlainSettings): boolean {
  const { globalLow, globalHigh, localLow, localHigh } = settings
  const isDefault = (low: string, high: string, first: string, last: string) =>
    !low || (Number(low) === Number(first) && Number(high) === Number(last))
  return (
    settings.segmentRouting &&
    !isDefault(globalLow, globalHigh, DEFAULT_LABELS.globalLow, DEFAULT_LABELS.globalHigh) &&
    isDefault(localLow, localHigh, DEFAULT_LABELS.localLow, DEFAULT_LABELS.localHigh)
  )
}

/** The prefixes that the routing service can't remove: it doesn't know how as
 * long as they have one of the options for the label. */
export function stuckSegments(committed: OspfSettings, after: OspfSettings): string[] {
  if (!after.segmentRouting) return []
  return committed.segments
    .filter(({ explicitNull, keepLabel }) => explicitNull || keepLabel)
    .map(({ prefix }) => prefix)
    .filter((prefix) => !after.segments.some((segment) => segment.prefix.trim() === prefix))
}
