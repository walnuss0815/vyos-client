import { entryOps, fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, isRecord } from './configTree'
import { ipAddressError, numberError } from './fieldChecks'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

/** OSPFv2 for IPv4 and OSPFv3 for IPv6. They run next to each other, each
 * with its own configuration and slightly different options. */
export type OspfVersion = 'ospf' | 'ospfv3'

export const ospfPath = (version: OspfVersion, ...rest: string[]) => ['protocols', version, ...rest]
export const ospfAreaPath = (version: OspfVersion, id: string) => ospfPath(version, 'area', id)
export const ospfInterfacePath = (version: OspfVersion, name: string) => ospfPath(version, 'interface', name)

export const OSPF_NETWORK_TYPES: Record<OspfVersion, string[]> = {
  ospf: ['broadcast', 'non-broadcast', 'point-to-multipoint', 'point-to-point'],
  ospfv3: ['broadcast', 'point-to-point'],
}

export const OSPF_REDISTRIBUTE_SOURCES: Record<OspfVersion, string[]> = {
  ospf: ['babel', 'bgp', 'connected', 'isis', 'kernel', 'nhrp', 'rip', 'static'],
  ospfv3: ['babel', 'bgp', 'connected', 'isis', 'kernel', 'ripng', 'static'],
}

function parseNamed<T>(protocols: unknown, path: string[], parse: (name: string, node: unknown) => T): T[] {
  const entries = path.reduce(child, protocols)
  return Object.entries(isRecord(entries) ? entries : {})
    .sort(([a], [b]) => compareNames(a, b))
    .map(([name, node]) => parse(name, node))
}

/** VyOS keeps a new entry without any options only if it is set itself. */
function orBareNode(ops: ConfigOp[], isNew: boolean, path: string[]): ConfigOp[] {
  return isNew && ops.length === 0 ? [{ op: 'set', path }] : ops
}

// --- settings -----------------------------------------------------------------

/** Announces a default route. An empty node does that too. */
export interface OspfDefaultRoute {
  active: boolean
  always: boolean
  metric: string
  metricType: string
}

export interface OspfSettings {
  routerId: string
  referenceBandwidth: string
  /** OSPFv2 only. */
  defaultMetric: string
  distance: string
  distanceExternal: string
  distanceInterArea: string
  distanceIntraArea: string
  defaultRoute: OspfDefaultRoute
}

export interface Ospf extends OspfSettings {
  enabled: boolean
}

const settingsPaths = (version: OspfVersion): FieldPaths<OspfSettings> => ({
  routerId: ['parameters', 'router-id'],
  referenceBandwidth: ['auto-cost', 'reference-bandwidth'],
  defaultMetric: ['default-metric'],
  distance: ['distance', 'global'],
  distanceExternal: ['distance', version, 'external'],
  distanceInterArea: ['distance', version, 'inter-area'],
  distanceIntraArea: ['distance', version, 'intra-area'],
})

const DEFAULT_ROUTE_PATHS: FieldPaths<OspfDefaultRoute> = {
  active: [],
  always: ['always'],
  metric: ['metric'],
  metricType: ['metric-type'],
}

export const blankOspfDefaultRoute = (): OspfDefaultRoute => ({
  active: false,
  always: false,
  metric: '',
  metricType: '',
})

export function parseOspf(protocols: unknown, version: OspfVersion): Ospf {
  const ospf = child(protocols, version)
  const originate = child(child(ospf, 'default-information'), 'originate')
  return {
    ...readFields<OspfSettings>(
      ospf,
      {
        routerId: '',
        referenceBandwidth: '',
        defaultMetric: '',
        distance: '',
        distanceExternal: '',
        distanceInterArea: '',
        distanceIntraArea: '',
        defaultRoute: blankOspfDefaultRoute(),
      },
      settingsPaths(version),
    ),
    defaultRoute: readFields(originate, blankOspfDefaultRoute(), DEFAULT_ROUTE_PATHS),
    enabled: ospf !== undefined,
  }
}

export function ospfSettingsToOps(version: OspfVersion, before: OspfSettings, after: OspfSettings): ConfigOp[] {
  return [
    // FRR rejects the command that VyOS makes of an empty distance.
    ...fieldOps<OspfSettings>(ospfPath(version), before, after, settingsPaths(version), [['distance', version]]),
    ...fieldOps(
      ospfPath(version, 'default-information', 'originate'),
      before.defaultRoute,
      after.defaultRoute.active ? after.defaultRoute : blankOspfDefaultRoute(),
      DEFAULT_ROUTE_PATHS,
      [[]],
    ),
  ]
}

// --- areas --------------------------------------------------------------------

export interface OspfRange {
  prefix: string
  notAdvertise: boolean
  /** OSPFv2 only, like `substitute`. */
  cost: string
  substitute: string
}

interface AreaTypeOptions {
  noSummary: boolean
  /** OSPFv2 only. */
  defaultCost: string
  /** NSSA of OSPFv2 only. */
  translate: string
  /** NSSA of OSPFv3 only. */
  originateDefault: boolean
}

export interface OspfAreaValues extends AreaTypeOptions {
  /** "stub", "nssa" or nothing for a normal area. */
  type: string
  /** OSPFv2 only, like `authentication`. */
  networks: string[]
  authentication: string
  ranges: OspfRange[]
}

export interface OspfArea extends OspfAreaValues {
  id: string
}

const AREA_PATHS: FieldPaths<Pick<OspfAreaValues, 'networks' | 'authentication'>> = {
  networks: ['network'],
  authentication: ['authentication'],
}

const AREA_TYPE_PATHS: FieldPaths<AreaTypeOptions> = {
  noSummary: ['no-summary'],
  defaultCost: ['default-cost'],
  translate: ['translate'],
  originateDefault: ['default-information-originate'],
}

const RANGE_PATHS: FieldPaths<Omit<OspfRange, 'prefix'>> = {
  notAdvertise: ['not-advertise'],
  cost: ['cost'],
  substitute: ['substitute'],
}

const blankAreaTypeOptions = (): AreaTypeOptions => ({
  noSummary: false,
  defaultCost: '',
  translate: '',
  originateDefault: false,
})

export const blankOspfRange = (): OspfRange => ({ prefix: '', notAdvertise: false, cost: '', substitute: '' })

export const blankOspfArea = (): OspfAreaValues => ({
  ...blankAreaTypeOptions(),
  type: '',
  networks: [],
  authentication: '',
  ranges: [],
})

export function parseOspfAreas(protocols: unknown, version: OspfVersion): OspfArea[] {
  return parseNamed(protocols, [version, 'area'], (id, node) => {
    const types = child(node, 'area-type')
    const type = Object.keys(isRecord(types) ? types : {})[0] ?? ''
    return {
      ...blankOspfArea(),
      ...readFields(node, { networks: [] as string[], authentication: '' }, AREA_PATHS),
      ...readFields(child(types, type), blankAreaTypeOptions(), AREA_TYPE_PATHS),
      type,
      ranges: parseNamed(node, ['range'], (prefix, range) => ({
        ...readFields<Omit<OspfRange, 'prefix'>>(range, blankOspfRange(), RANGE_PATHS),
        prefix,
      })),
      id,
    }
  })
}

export function ospfAreaToOps(
  version: OspfVersion,
  id: string,
  before: OspfArea | undefined,
  after: OspfAreaValues,
): ConfigOp[] {
  const base = ospfAreaPath(version, id)
  const old = before ?? blankOspfArea()
  const ops = [
    ...fieldOps(base, old, after, AREA_PATHS),
    ...areaTypeOps(version, [...base, 'area-type'], old, after),
    ...entryOps({
      path: [...base, 'range'],
      id: 'prefix',
      before: old.ranges,
      after: after.ranges,
      blank: { notAdvertise: false, cost: '', substitute: '' },
      fields: RANGE_PATHS,
    }),
  ]
  return orBareNode(ops, !before, base)
}

function areaTypeOps(version: OspfVersion, path: string[], before: OspfAreaValues, after: OspfAreaValues): ConfigOp[] {
  const isNssa = after.type === 'nssa'
  // What was entered for another type stays in the form.
  const options: AreaTypeOptions = {
    noSummary: after.noSummary,
    defaultCost: version === 'ospf' ? after.defaultCost : '',
    translate: version === 'ospf' && isNssa ? after.translate : '',
    originateDefault: version === 'ospfv3' && isNssa && after.originateDefault,
  }
  const own = [...path, after.type]
  if (before.type === after.type) return after.type ? fieldOps<AreaTypeOptions>(own, before, options, AREA_TYPE_PATHS) : []
  return [
    ...(before.type ? [{ op: 'delete', path } satisfies ConfigOp] : []),
    ...(after.type ? [{ op: 'set', path: own } satisfies ConfigOp] : []),
    ...(after.type ? fieldOps(own, blankAreaTypeOptions(), options, AREA_TYPE_PATHS) : []),
  ]
}

export function ospfAreaIdError(input: string): string | undefined {
  if (!numberError(input, 0, 4294967295) || !ipAddressError(input, 'IPv4')) return
  return 'Enter a number, or one in the form 0.0.0.1.'
}

// --- interfaces ---------------------------------------------------------------

export interface OspfKey {
  id: string
  key: Secret
}

export interface OspfInterfaceValues {
  area: string
  cost: string
  priority: string
  helloInterval: string
  deadInterval: string
  networkType: string
  passive: boolean
  mtuIgnore: boolean
  bfd: boolean
  /** OSPFv2 only: "plaintext-password", "md5", "null" or nothing to do it
   * like the area. */
  authentication: string
  password: Secret
  keys: OspfKey[]
}

export interface OspfInterface extends OspfInterfaceValues {
  name: string
  hasPassword: boolean
  /** Whether it is an exception from `passive-interface default`. */
  neverPassive: boolean
}

type PlainFields = Omit<OspfInterfaceValues, 'authentication' | 'password'>

const INTERFACE_PATHS: FieldPaths<PlainFields> = {
  area: ['area'],
  cost: ['cost'],
  priority: ['priority'],
  helloInterval: ['hello-interval'],
  deadInterval: ['dead-interval'],
  networkType: ['network'],
  passive: ['passive'],
  mtuIgnore: ['mtu-ignore'],
  bfd: ['bfd'],
}

export const blankOspfInterface = (): OspfInterfaceValues => ({
  area: '',
  cost: '',
  priority: '',
  helloInterval: '',
  deadInterval: '',
  networkType: '',
  passive: false,
  mtuIgnore: false,
  bfd: false,
  authentication: '',
  password: undefined,
  keys: [],
})

export function parseOspfInterfaces(protocols: unknown, version: OspfVersion): OspfInterface[] {
  return parseNamed(protocols, [version, 'interface'], (name, node) => {
    const values = readFields<PlainFields>(node, blankOspfInterface(), INTERFACE_PATHS)
    const authentication = child(node, 'authentication')
    const neverPassive = child(child(node, 'passive'), 'disable') !== undefined
    return {
      ...values,
      passive: values.passive && !neverPassive,
      authentication:
        ['plaintext-password', 'md5', 'null'].find((mode) => child(authentication, mode) !== undefined) ?? '',
      password: undefined,
      keys: parseNamed(authentication, ['md5', 'key-id'], (id) => ({ id, key: undefined })),
      name,
      hasPassword: child(authentication, 'plaintext-password') !== undefined,
      neverPassive,
    }
  })
}

export function ospfInterfaceToOps(
  version: OspfVersion,
  name: string,
  before: OspfInterface | undefined,
  after: OspfInterfaceValues,
): ConfigOp[] {
  const base = ospfInterfacePath(version, name)
  const old = before ?? blankOspfInterface()
  const ops = [
    ...fieldOps<PlainFields>(base, old, after, INTERFACE_PATHS),
    ...(before?.neverPassive && after.passive
      ? [{ op: 'delete', path: [...base, 'passive', 'disable'] } satisfies ConfigOp]
      : []),
    ...authenticationOps([...base, 'authentication'], old, after),
  ]
  return orBareNode(ops, !before, base)
}

/** VyOS accepts only one kind of authentication at a time. */
function authenticationOps(path: string[], before: OspfInterfaceValues, after: OspfInterfaceValues): ConfigOp[] {
  const changed = before.authentication !== after.authentication
  const ops: ConfigOp[] = changed && before.authentication ? [{ op: 'delete', path }] : []
  switch (after.authentication) {
    case 'plaintext-password':
      return [...ops, ...passwordOps(path, after.password)]
    case 'md5':
      return [
        ...ops,
        ...entryOps<OspfKey, 'id'>({
          path: [...path, 'md5', 'key-id'],
          id: 'id',
          before: changed ? [] : before.keys,
          after: after.keys,
          blank: { key: undefined },
          fields: { key: ['md5-key'] },
        }),
      ]
    case 'null':
      return changed ? [...ops, { op: 'set', path: [...path, 'null'] }] : ops
    default:
      return ops
  }
}

function passwordOps(path: string[], password: Secret): ConfigOp[] {
  return fieldOps<{ password: Secret }>(path, { password: undefined }, { password }, { password: ['plaintext-password'] })
}
