import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { parseRouteFilters, routeFiltersToOps, type RouteFilters } from './routeFilterForm'
import type { ConfigOp } from './vyosApi'

export const babelPath = (...rest: string[]) => ['protocols', 'babel', ...rest]

const COMMON_SOURCES = ['bgp', 'connected', 'isis', 'kernel', 'nhrp', 'openfabric', 'static']

export const BABEL_REDISTRIBUTE_SOURCES = {
  ipv4: [...COMMON_SOURCES, 'ospf', 'rip'].sort(),
  ipv6: [...COMMON_SOURCES, 'ospfv3', 'ripng'].sort(),
}

interface Parameters {
  diversity: boolean
  diversityFactor: string
  resendDelay: string
  smoothing: string
}

export interface BabelSettings extends Parameters {
  filters4: RouteFilters
  filters6: RouteFilters
}

export interface Babel extends BabelSettings {
  enabled: boolean
}

const PARAMETERS: FieldPaths<Parameters> = {
  diversity: ['parameters', 'diversity'],
  diversityFactor: ['parameters', 'diversity-factor'],
  resendDelay: ['parameters', 'resend-delay'],
  smoothing: ['parameters', 'smoothing-half-life'],
}

export function parseBabel(protocols: unknown): Babel {
  const node = child(protocols, 'babel')
  const lists = child(node, 'distribute-list')
  return {
    ...readFields<Parameters>(
      node,
      { diversity: false, diversityFactor: '', resendDelay: '', smoothing: '' },
      PARAMETERS,
    ),
    filters4: parseRouteFilters(child(lists, 'ipv4')),
    filters6: parseRouteFilters(child(lists, 'ipv6')),
    enabled: node !== undefined,
  }
}

export function babelSettingsToOps(before: BabelSettings, after: BabelSettings): ConfigOp[] {
  return [
    ...fieldOps<Parameters>(babelPath(), before, after, PARAMETERS, [['parameters']]),
    ...routeFiltersToOps(babelPath('distribute-list', 'ipv4'), before.filters4, after.filters4),
    ...routeFiltersToOps(babelPath('distribute-list', 'ipv6'), before.filters6, after.filters6),
  ]
}

export interface BabelInterface {
  name: string
  type: string
  splitHorizon: string
  helloInterval: string
  updateInterval: string
  cost: string
  channel: string
  timestamps: boolean
  rttMin: string
  rttMax: string
  rttPenalty: string
  rttDecay: string
}

const INTERFACE: FieldPaths<Omit<BabelInterface, 'name'>> = {
  type: ['type'],
  splitHorizon: ['split-horizon'],
  helloInterval: ['hello-interval'],
  updateInterval: ['update-interval'],
  cost: ['rxcost'],
  channel: ['channel'],
  timestamps: ['enable-timestamps'],
  rttMin: ['rtt-min'],
  rttMax: ['rtt-max'],
  rttPenalty: ['max-rtt-penalty'],
  rttDecay: ['rtt-decay'],
}

export const blankBabelInterface = (): BabelInterface => ({
  name: '',
  type: '',
  splitHorizon: '',
  helloInterval: '',
  updateInterval: '',
  cost: '',
  channel: '',
  timestamps: false,
  rttMin: '',
  rttMax: '',
  rttPenalty: '',
  rttDecay: '',
})

export const parseBabelInterfaces = (protocols: unknown): BabelInterface[] =>
  childEntries(child(protocols, 'babel'), 'interface').map(([name, node]) => ({
    ...readFields<Omit<BabelInterface, 'name'>>(node, blankBabelInterface(), INTERFACE),
    name,
  }))

export function babelInterfaceToOps(before: BabelInterface | undefined, after: BabelInterface): ConfigOp[] {
  const path = babelPath('interface', after.name.trim())
  const ops = fieldOps<Omit<BabelInterface, 'name'>>(path, before ?? blankBabelInterface(), after, INTERFACE)
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}
