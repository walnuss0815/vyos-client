import { entryOps, readEntries, readFields, type EntryOpsOptions, type FieldPaths } from './configOps'
import { child } from './configTree'
import { numberError } from './fieldChecks'
import type { ConfigOp } from './vyosApi'

/** What a DHCP server tells devices. VyOS has the same options for a network,
 * subnet, range, reservation and client class. */
export interface DhcpOptions {
  defaultRouter: string
  nameServers: string[]
  domainName: string
  domainSearch: string[]
  ntpServers: string[]

  bootServer: string
  bootFile: string
  bootFileSize: string
  tftpServer: string

  routes: DhcpRoute[]

  unifiController: string
  capwapController: string

  wpadUrl: string
  captivePortal: string

  timeZone: string
  timeOffset: string
  oldTimeServers: string[]

  mtu: string
  prefixLength: string
  ipv6Only: string
  serverAddress: string
  winsServers: string[]
  smtpServers: string[]
  popServers: string[]
  ipForwarding: boolean
}

export interface DhcpRoute {
  /** Such as 10.0.0.0/8. */
  network: string
  router: string
}

export const BLANK_DHCP_OPTIONS: DhcpOptions = {
  defaultRouter: '',
  nameServers: [],
  domainName: '',
  domainSearch: [],
  ntpServers: [],
  bootServer: '',
  bootFile: '',
  bootFileSize: '',
  tftpServer: '',
  routes: [],
  unifiController: '',
  capwapController: '',
  wpadUrl: '',
  captivePortal: '',
  timeZone: '',
  timeOffset: '',
  oldTimeServers: [],
  mtu: '',
  prefixLength: '',
  ipv6Only: '',
  serverAddress: '',
  winsServers: [],
  smtpServers: [],
  popServers: [],
  ipForwarding: false,
}

/** Without the routes, see dhcpRouteOps. */
export const DHCP_OPTION_PATHS: FieldPaths<DhcpOptions> = {
  defaultRouter: ['option', 'default-router'],
  nameServers: ['option', 'name-server'],
  domainName: ['option', 'domain-name'],
  domainSearch: ['option', 'domain-search'],
  ntpServers: ['option', 'ntp-server'],
  bootServer: ['option', 'bootfile-server'],
  bootFile: ['option', 'bootfile-name'],
  bootFileSize: ['option', 'bootfile-size'],
  tftpServer: ['option', 'tftp-server-name'],
  unifiController: ['option', 'vendor-option', 'ubiquiti', 'unifi-controller'],
  capwapController: ['option', 'capwap-controller'],
  wpadUrl: ['option', 'wpad-url'],
  captivePortal: ['option', 'captive-portal'],
  timeZone: ['option', 'time-zone'],
  timeOffset: ['option', 'time-offset'],
  oldTimeServers: ['option', 'time-server'],
  mtu: ['option', 'interface-mtu'],
  prefixLength: ['option', 'client-prefix-length'],
  ipv6Only: ['option', 'ipv6-only-preferred'],
  serverAddress: ['option', 'server-identifier'],
  winsServers: ['option', 'wins-server'],
  smtpServers: ['option', 'smtp-server'],
  popServers: ['option', 'pop-server'],
  ipForwarding: ['option', 'ip-forwarding'],
}

const ROUTE = { id: 'network' as const, blank: { router: '' }, fields: { router: ['next-hop'] } }

const readRoutes = (node: unknown) =>
  readEntries<DhcpRoute, 'network'>(child(child(node, 'option'), 'static-route'), ROUTE)

/** Reads the fields of something that has these options among others. */
export function readWithDhcpOptions<V extends DhcpOptions>(node: unknown, blank: V, paths: FieldPaths<V>): V {
  return { ...readFields(node, blank, paths), routes: readRoutes(node) }
}

/** `path` is the node that has the options. */
export function dhcpRouteOps(path: string[], before: DhcpRoute[], after: DhcpRoute[]): ConfigOp[] {
  return entryOps<DhcpRoute, 'network'>({ path: [...path, 'option', 'static-route'], before, after, ...ROUTE })
}

type Entry = DhcpOptions & { name: string }

/** Like readEntries, for entries that have these options among others. */
export function readEntriesWithDhcpOptions<E extends Entry>(
  node: unknown,
  options: Pick<EntryOpsOptions<E, 'name'>, 'id' | 'blank' | 'fields'>,
): E[] {
  return readEntries<E, 'name'>(node, options).map((entry) => ({ ...entry, routes: readRoutes(child(node, entry.name)) }))
}

/** Like entryOps, for entries that have these options among others. */
export function entryWithDhcpOptionsOps<E extends Entry>(options: EntryOpsOptions<E, 'name'>): ConfigOp[] {
  const { path, before, after } = options
  return [
    ...entryOps<E, 'name'>(options),
    ...after.flatMap(({ name, routes }) => {
      const old = before.find((entry) => entry.name === name.trim())
      return dhcpRouteOps([...path, name.trim()], old?.routes ?? [], routes)
    }),
  ]
}

/** Devices that get routes take their default route from them too. VyOS only
 * adds it if the default router is set in the same place. */
export function losesDefaultRoute({ routes, defaultRouter }: DhcpOptions): boolean {
  return routes.length > 0 && !defaultRouter.trim() && !routes.some(({ network }) => network.trim() === '0.0.0.0/0')
}

// --- checks ----------------------------------------------------------------

/** Any text that VyOS can store. */
export function textError(input: string): string | undefined {
  if (input.includes("'")) return "Can't contain a single quote (')."
}

export function bootFileError(input: string): string | undefined {
  if (!/^[ -~]{0,253}$/.test(input.trim())) return 'Use at most 253 characters, without umlauts and the like.'
  return textError(input)
}

export function timeOffsetError(input: string): string | undefined {
  if (input.trim() && numberError(input.trim().replace(/^-/, ''), 0, Infinity)) {
    return 'Enter a number of seconds, like 3600 or -18000.'
  }
}
