import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child, childEntries } from './configTree'
import { parseRouteFilters, routeFiltersToOps, type RouteFilters } from './routeFilterForm'
import type { ConfigOp } from './vyosApi'

/** RIP for IPv4 and RIPng for IPv6. They run next to each other, each with its
 * own configuration. */
export type RipVersion = 'rip' | 'ripng'

export const RIP_NAMES: Record<RipVersion, string> = { rip: 'RIP', ripng: 'RIPng' }

export const RIP_REDISTRIBUTE_SOURCES: Record<RipVersion, string[]> = {
  rip: ['babel', 'bgp', 'connected', 'isis', 'kernel', 'nhrp', 'ospf', 'static'],
  ripng: ['babel', 'bgp', 'connected', 'kernel', 'ospfv3', 'static'],
}

export const ripPath = (version: RipVersion, ...rest: string[]) => ['protocols', version, ...rest]

// --- settings -----------------------------------------------------------------

interface NetworkDistance {
  network: string
  distance: string
  accessList: string
}

interface PlainSettings {
  networks: string[]
  /** RIP only, like `passiveAll`, `ripVersion`, `defaultDistance` and
   * `distances`. */
  neighbors: string[]
  passive: string[]
  routes: string[]
  /** RIPng only. */
  aggregates: string[]
  ripVersion: string
  defaultMetric: string
  defaultDistance: string
  routeMap: string
  updateTimer: string
  timeoutTimer: string
  garbageTimer: string
}

export interface RipSettings extends PlainSettings {
  passiveAll: boolean
  defaultRoute: boolean
  distances: NetworkDistance[]
  filters: RouteFilters
}

export interface Rip extends RipSettings {
  enabled: boolean
}

const SETTINGS: FieldPaths<PlainSettings> = {
  networks: ['network'],
  neighbors: ['neighbor'],
  passive: ['passive-interface'],
  routes: ['route'],
  aggregates: ['aggregate-address'],
  ripVersion: ['version'],
  defaultMetric: ['default-metric'],
  defaultDistance: ['default-distance'],
  routeMap: ['route-map'],
  updateTimer: ['timers', 'update'],
  timeoutTimer: ['timers', 'timeout'],
  garbageTimer: ['timers', 'garbage-collection'],
}

const DISTANCE = {
  id: 'network' as const,
  blank: { distance: '', accessList: '' },
  fields: { distance: ['distance'], accessList: ['access-list'] },
}

export const blankNetworkDistance = (): NetworkDistance => ({ network: '', ...DISTANCE.blank })

const blankSettings = (): PlainSettings => ({
  networks: [],
  neighbors: [],
  passive: [],
  routes: [],
  aggregates: [],
  ripVersion: '',
  defaultMetric: '',
  defaultDistance: '',
  routeMap: '',
  updateTimer: '',
  timeoutTimer: '',
  garbageTimer: '',
})

/** In the list of passive interfaces, it stands for all of them. */
const ALL = 'default'

export function parseRip(protocols: unknown, version: RipVersion): Rip {
  const node = child(protocols, version)
  const plain = readFields(node, blankSettings(), SETTINGS)
  return {
    ...plain,
    passive: plain.passive.filter((name) => name !== ALL),
    passiveAll: plain.passive.includes(ALL),
    // VyOS announces the route as soon as this node is there.
    defaultRoute: child(node, 'default-information') !== undefined,
    distances: readEntries<NetworkDistance, 'network'>(child(node, 'network-distance'), DISTANCE),
    filters: parseRouteFilters(child(node, 'distribute-list')),
    enabled: node !== undefined,
  }
}

export function ripSettingsToOps(version: RipVersion, before: RipSettings, after: RipSettings): ConfigOp[] {
  const base = ripPath(version)
  const plain = ({ passive, passiveAll, ...values }: RipSettings): PlainSettings => ({
    ...values,
    passive: passiveAll ? [...passive, ALL] : passive,
  })
  const defaultRoute: ConfigOp = after.defaultRoute
    ? { op: 'set', path: [...base, 'default-information', 'originate'] }
    : { op: 'delete', path: [...base, 'default-information'] }
  return [
    ...fieldOps(base, plain(before), plain(after), SETTINGS, [['timers']]),
    ...(before.defaultRoute === after.defaultRoute ? [] : [defaultRoute]),
    ...entryOps<NetworkDistance, 'network'>({
      ...DISTANCE,
      path: [...base, 'network-distance'],
      before: before.distances,
      after: after.distances,
    }),
    ...routeFiltersToOps([...base, 'distribute-list'], before.filters, after.filters),
  ]
}

// --- interfaces ---------------------------------------------------------------

interface RipKey {
  id: string
  key: Secret
}

interface PlainInterface {
  sendVersion: string
  receiveVersion: string
}

export interface RipInterface extends PlainInterface {
  name: string
  /** "poison-reverse", "disable" or nothing for the normal one. */
  splitHorizon: string
  /** RIP only: "plaintext-password", "md5" or nothing. */
  authentication: string
  hasPassword: boolean
  password: Secret
  keys: RipKey[]
}

const INTERFACE: FieldPaths<PlainInterface> = {
  sendVersion: ['send', 'version'],
  receiveVersion: ['receive', 'version'],
}

export const blankRipInterface = (): RipInterface => ({
  name: '',
  sendVersion: '',
  receiveVersion: '',
  splitHorizon: '',
  authentication: '',
  hasPassword: false,
  password: undefined,
  keys: [],
})

const chosen = (node: unknown, options: string[]) => options.find((option) => child(node, option) !== undefined) ?? ''

export function parseRipInterfaces(protocols: unknown, version: RipVersion): RipInterface[] {
  return childEntries(child(protocols, version), 'interface').map(([name, node]) => {
    const authentication = child(node, 'authentication')
    return {
      ...readFields<PlainInterface>(node, blankRipInterface(), INTERFACE),
      name,
      splitHorizon: chosen(child(node, 'split-horizon'), ['poison-reverse', 'disable']),
      authentication: chosen(authentication, ['plaintext-password', 'md5']),
      hasPassword: child(authentication, 'plaintext-password') !== undefined,
      password: undefined,
      keys: childEntries(authentication, 'md5').map(([id]) => ({ id, key: undefined })),
    }
  })
}

export function ripInterfaceToOps(version: RipVersion, before: RipInterface | undefined, after: RipInterface): ConfigOp[] {
  const base = ripPath(version, 'interface', after.name.trim())
  const old = before ?? blankRipInterface()
  const horizon = [...base, 'split-horizon']
  const ops: ConfigOp[] = [
    ...fieldOps<PlainInterface>(base, old, after, INTERFACE, [['send'], ['receive']]),
    ...(old.splitHorizon === after.splitHorizon
      ? []
      : [
          ...(old.splitHorizon ? [{ op: 'delete', path: horizon } satisfies ConfigOp] : []),
          ...(after.splitHorizon ? [{ op: 'set', path: [...horizon, after.splitHorizon] } satisfies ConfigOp] : []),
        ]),
    ...authenticationOps([...base, 'authentication'], old, after),
  ]
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}

/** VyOS accepts only one kind at a time. */
function authenticationOps(path: string[], before: RipInterface, after: RipInterface): ConfigOp[] {
  const changed = before.authentication !== after.authentication
  return [
    ...(changed && before.authentication ? [{ op: 'delete', path } satisfies ConfigOp] : []),
    ...(after.authentication === 'plaintext-password' && after.password
      ? [{ op: 'set', path: [...path, 'plaintext-password'], value: after.password } satisfies ConfigOp]
      : []),
    ...(after.authentication === 'md5'
      ? entryOps<RipKey, 'id'>({
          path: [...path, 'md5'],
          id: 'id',
          before: changed ? [] : before.keys,
          after: after.keys,
          blank: { key: undefined },
          fields: { key: ['password'] },
        })
      : []),
  ]
}

/** Whether the other routers have to change their password too. A new key alone
 * doesn't matter: they can have both for a while. */
export const changesRipPassword = (before: RipInterface, after: RipInterface): boolean =>
  before.authentication !== after.authentication ||
  (after.authentication === 'plaintext-password' && !!after.password) ||
  (after.authentication === 'md5' &&
    before.keys.some(({ id }) => {
      const kept = after.keys.find((key) => key.id === id)
      return !kept || !!kept.key
    }))

export function ripPasswordError(password: Secret): string | undefined {
  if (password && !/^[^\s'"]{1,16}$/.test(password)) return 'Up to 16 characters without spaces and quotes.'
}
