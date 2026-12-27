import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { numberError } from './fieldChecks'
import type { ConfigOp } from './vyosApi'

export const RA_PREFERENCES = ['low', 'medium', 'high']

export interface RouterAdvertPrefix {
  prefix: string
  validLifetime: string
  preferredLifetime: string
  noAutonomous: boolean
  noOnLink: boolean
  deprecate: boolean
  decrement: boolean
  /** Only for the prefix ::/64. */
  baseInterface: string
}

export interface RouterAdvertRoute {
  prefix: string
  validLifetime: string
  preference: string
  noRemove: boolean
}

export interface RouterAdvertValues {
  prefixes: RouterAdvertPrefix[]
  routes: RouterAdvertRoute[]
  nameServers: string[]
  nameServerLifetime: string
  dnssl: string[]
  managed: boolean
  otherConfig: boolean
  defaultLifetime: string
  defaultPreference: string
  sourceAddresses: string[]
  linkMtu: string
  hopLimit: string
  intervalMax: string
  intervalMin: string
  reachableTime: string
  retransTimer: string
  noSendAdvert: boolean
  noSendInterval: boolean
}

export interface RouterAdvertInterface extends RouterAdvertValues {
  name: string
}

export const BLANK_ROUTER_ADVERT: RouterAdvertValues = {
  prefixes: [],
  routes: [],
  nameServers: [],
  nameServerLifetime: '',
  dnssl: [],
  managed: false,
  otherConfig: false,
  defaultLifetime: '',
  defaultPreference: '',
  sourceAddresses: [],
  linkMtu: '',
  hopLimit: '',
  intervalMax: '',
  intervalMin: '',
  reachableTime: '',
  retransTimer: '',
  noSendAdvert: false,
  noSendInterval: false,
}

const PATHS: FieldPaths<RouterAdvertValues> = {
  nameServers: ['name-server'],
  nameServerLifetime: ['name-server-lifetime'],
  dnssl: ['dnssl'],
  managed: ['managed-flag'],
  otherConfig: ['other-config-flag'],
  defaultLifetime: ['default-lifetime'],
  defaultPreference: ['default-preference'],
  sourceAddresses: ['source-address'],
  linkMtu: ['link-mtu'],
  hopLimit: ['hop-limit'],
  intervalMax: ['interval', 'max'],
  intervalMin: ['interval', 'min'],
  reachableTime: ['reachable-time'],
  retransTimer: ['retrans-timer'],
  noSendAdvert: ['no-send-advert'],
  noSendInterval: ['no-send-interval'],
}

const PREFIX = {
  id: 'prefix' as const,
  blank: {
    validLifetime: '',
    preferredLifetime: '',
    noAutonomous: false,
    noOnLink: false,
    deprecate: false,
    decrement: false,
    baseInterface: '',
  },
  fields: {
    validLifetime: ['valid-lifetime'],
    preferredLifetime: ['preferred-lifetime'],
    noAutonomous: ['no-autonomous-flag'],
    noOnLink: ['no-on-link-flag'],
    deprecate: ['deprecate-prefix'],
    decrement: ['decrement-lifetime'],
    baseInterface: ['base-interface'],
  },
}

const ROUTE = {
  id: 'prefix' as const,
  blank: { validLifetime: '', preference: '', noRemove: false },
  fields: { validLifetime: ['valid-lifetime'], preference: ['route-preference'], noRemove: ['no-remove-route'] },
}

export const blankRouterAdvertPrefix = (): RouterAdvertPrefix => ({ prefix: '', ...PREFIX.blank })
export const blankRouterAdvertRoute = (): RouterAdvertRoute => ({ prefix: '', ...ROUTE.blank })

export const routerAdvertPath = () => ['service', 'router-advert']
export const routerAdvertInterfacePath = (name: string) => [...routerAdvertPath(), 'interface', name]

export function parseRouterAdverts(routerAdvert: unknown): RouterAdvertInterface[] {
  return childEntries(routerAdvert, 'interface').map(([name, node]) => ({
    ...readFields(node, BLANK_ROUTER_ADVERT, PATHS),
    name,
    prefixes: readEntries<RouterAdvertPrefix, 'prefix'>(child(node, 'prefix'), PREFIX),
    routes: readEntries<RouterAdvertRoute, 'prefix'>(child(node, 'route'), ROUTE),
  }))
}

/** `before` is undefined for a new interface: it advertises as soon as it
 * exists, also without any options. */
export function routerAdvertToOps(
  name: string,
  before: RouterAdvertValues | undefined,
  after: RouterAdvertValues,
): ConfigOp[] {
  const path = routerAdvertInterfacePath(name)
  const old = before ?? BLANK_ROUTER_ADVERT
  const ops = [
    ...fieldOps(path, old, after, PATHS),
    ...entryOps<RouterAdvertPrefix, 'prefix'>({
      path: [...path, 'prefix'],
      before: old.prefixes,
      after: after.prefixes,
      ...PREFIX,
    }),
    ...entryOps<RouterAdvertRoute, 'prefix'>({
      path: [...path, 'route'],
      before: old.routes,
      after: after.routes,
      ...ROUTE,
    }),
  ]
  return before ? ops : [{ op: 'set', path }, ...ops]
}

export function lifetimeError(input: string): string | undefined {
  if (input.trim() === 'infinity' || !numberError(input, 0, 4294967295)) return
  return 'Enter a number of seconds, or infinity.'
}

/** VyOS compares the defaults too, if one of the two is empty. */
export function preferredLifetimeError({ validLifetime, preferredLifetime }: RouterAdvertPrefix): string | undefined {
  const seconds = (input: string, fallback: number) =>
    input.trim() === 'infinity' ? 4294967295 : Number(input.trim() || fallback)
  const valid = seconds(validLifetime, 2592000)
  if (seconds(preferredLifetime, 14400) > valid) return `Can't be longer than the prefix is valid (${valid}).`
}

/** Old name servers have to stay known until the next advertisement. */
export function nameServerLifetimeError({ nameServerLifetime, intervalMax }: RouterAdvertValues): string | undefined {
  const error = numberError(nameServerLifetime, 0, 7200)
  const lifetime = Number(nameServerLifetime)
  const interval = Number(intervalMax.trim() || 600)
  if (error || lifetime === 0 || lifetime >= interval) return error
  return `Enter 0 or at least ${interval}, the longest interval.`
}
