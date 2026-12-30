import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child, childEntries, entriesOf } from './configTree'
import type { ConfigOp } from './vyosApi'

/** `base` is where the routing protocols are, see VrfScope. */
export const rpkiPath = (base: string[], ...rest: string[]) => [...base, 'rpki', ...rest]

export interface RpkiSettings {
  pollingPeriod: string
  retryInterval: string
  expireInterval: string
}

export interface Rpki extends RpkiSettings {
  enabled: boolean
}

export const RPKI_DEFAULTS = { pollingPeriod: '300', retryInterval: '600', expireInterval: '7200' }

const SETTINGS: FieldPaths<RpkiSettings> = {
  pollingPeriod: ['polling-period'],
  retryInterval: ['retry-interval'],
  expireInterval: ['expire-interval'],
}

export function parseRpki(protocols: unknown): Rpki {
  const node = child(protocols, 'rpki')
  return {
    ...readFields<RpkiSettings>(node, { pollingPeriod: '', retryInterval: '', expireInterval: '' }, SETTINGS),
    enabled: node !== undefined,
  }
}

export const rpkiSettingsToOps = (base: string[], before: RpkiSettings, after: RpkiSettings): ConfigOp[] =>
  fieldOps(rpkiPath(base), before, after, SETTINGS)

/** FRR rejects data that expires before the next request for it, and the whole
 * commit fails. */
export const expiresTooEarly = ({ pollingPeriod, expireInterval }: RpkiSettings) =>
  Number(expireInterval.trim() || RPKI_DEFAULTS.expireInterval) < Number(pollingPeriod.trim() || RPKI_DEFAULTS.pollingPeriod)

interface CacheOptions {
  port: string
  preference: string
  sourceAddress: string
  username: string
  key: string
}

export interface RpkiCache extends CacheOptions {
  /** The address or name of the server. */
  name: string
  /** "ssh", or nothing for TCP. */
  transport: string
}

const CACHE: FieldPaths<CacheOptions> = {
  port: ['port'],
  preference: ['preference'],
  sourceAddress: ['source-address'],
  username: ['ssh', 'username'],
  key: ['ssh', 'key'],
}

export const blankRpkiCache = (): RpkiCache => ({
  name: '',
  transport: '',
  port: '',
  preference: '',
  sourceAddress: '',
  username: '',
  key: '',
})

export const parseRpkiCaches = (protocols: unknown): RpkiCache[] =>
  childEntries(child(protocols, 'rpki'), 'cache').map(([name, node]) => ({
    ...readFields<CacheOptions>(node, blankRpkiCache(), CACHE),
    name,
    transport: child(node, 'ssh') === undefined ? '' : 'ssh',
  }))

export function rpkiCacheToOps(base: string[], before: RpkiCache | undefined, after: RpkiCache): ConfigOp[] {
  return fieldOps<CacheOptions>(
    rpkiPath(base, 'cache', after.name.trim()),
    before ?? blankRpkiCache(),
    after.transport === 'ssh' ? after : { ...after, username: '', key: '' },
    CACHE,
    [['ssh']],
  )
}

/** The lowest preference that no other cache has. */
export function freePreference(caches: RpkiCache[]): string {
  let preference = 1
  while (caches.some((cache) => Number(cache.preference) === preference)) preference++
  return String(preference)
}

/** Whether a route map looks at the result of the check. Without one, RPKI
 * changes nothing. `policy` is the node of that name. */
export const matchesRpki = (policy: unknown): boolean =>
  childEntries(policy, 'route-map').some(([, map]) =>
    entriesOf(child(map, 'rule')).some(([, rule]) => child(child(rule, 'match'), 'rpki') !== undefined),
  )
