import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { asArray, child, childEntries, isRecord } from './configTree'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'
import { interfaceNode, interfacePath } from './interfaceParse'
import type { NetworkInterface } from './vyosApi'

export const pppoePath = (name: string, ...rest: string[]) => [...interfacePath('pppoe', name), ...rest]

/** The login of a connection that dials up. */
export type LoginValues = Pick<PppoeValues, 'username' | 'password' | 'isSet'>

export interface PppoeValues extends InterfaceOptions {
  source: string
  username: string
  password: Secret
  mru: string
  noPeerDns: boolean
  noDefaultRoute: boolean
  routeDistance: string
  onDemand: boolean
  idleTimeout: string
  holdoff: string
  serviceName: string
  concentrator: string
  hostUniq: string
  localAddress: string
  remoteAddress: string
  isSet: { password: boolean }
}

const blankPppoe: PppoeValues = {
  ...blankInterfaceOptions,
  source: '',
  username: '',
  password: undefined,
  mru: '',
  noPeerDns: false,
  noDefaultRoute: false,
  routeDistance: '',
  onDemand: false,
  idleTimeout: '',
  holdoff: '',
  serviceName: '',
  concentrator: '',
  hostUniq: '',
  localAddress: '',
  remoteAddress: '',
  isSet: { password: false },
}

type OwnFields = Omit<PppoeValues, keyof InterfaceOptions>

const PPPOE_PATHS: FieldPaths<OwnFields> = {
  source: ['source-interface'],
  username: ['authentication', 'username'],
  password: ['authentication', 'password'],
  mru: ['mru'],
  noPeerDns: ['no-peer-dns'],
  noDefaultRoute: ['no-default-route'],
  routeDistance: ['default-route-distance'],
  onDemand: ['connect-on-demand'],
  idleTimeout: ['idle-timeout'],
  holdoff: ['holdoff'],
  serviceName: ['service-name'],
  concentrator: ['access-concentrator'],
  hostUniq: ['host-uniq'],
  localAddress: ['local-address'],
  remoteAddress: ['remote-address'],
}

export const pppoeFormat: InterfaceFormat<PppoeValues> = {
  blank: blankPppoe,
  parse: (node) => ({
    ...readFields<OwnFields>(node, blankPppoe, PPPOE_PATHS),
    ...parseInterfaceOptions(node),
    isSet: { password: child(child(node, 'authentication'), 'password') !== undefined },
  }),
  toOps: (path, before, after) =>
    withNode(path, before, [
      // An empty `ipv6` still switches IPv6 on.
      ...interfaceOptionOps(path, before ?? blankPppoe, after, [['ipv6']]),
      // VyOS rejects an empty `authentication`.
      ...fieldOps<OwnFields>(path, before ?? blankPppoe, after, PPPOE_PATHS, [['authentication']]),
    ]),
}

/** The default route of the connection, as a text that changes with it. */
export function pppoeDefaultRoute({ disabled, noDefaultRoute, routeDistance, vrf }: PppoeValues): string | undefined {
  if (!disabled && !noDefaultRoute) return `${vrf.trim()} ${routeDistance.trim() || '1'}`
}

// --- checks ----------------------------------------------------------------

export const DEFAULT_PPPOE_MTU = '1492'

export function mruError({ mru, mtu }: PppoeValues): string | undefined {
  const largest = mtu.trim() || DEFAULT_PPPOE_MTU
  if (Number(mru) > Number(largest)) return `Can't be larger than the MTU, which is ${largest}.`
}

/** VyOS needs both or none of them. */
export function loginErrors({ username, password, isSet }: LoginValues): { username?: string; password?: string } {
  const hasPassword = !!password || (isSet.password && password !== null)
  if (!!username.trim() === hasPassword) return {}
  return hasPassword
    ? { username: 'Enter the user name for the password, or remove the password.' }
    : { password: 'Enter the password for the user name.' }
}

/** Why VyOS can't connect through this interface. */
export function sourceError(input: string, interfaces: unknown): string | undefined {
  const source = input.trim()
  if (/^(ppp|pppoe|sstpc|l2tp|ipoe)\d+$/.test(source)) return 'Choose a port, a VLAN, a bond or a bridge.'
  for (const type of ['bridge', 'bonding']) {
    const owner = childEntries(interfaces, type).find(([, node]) => {
      const members = child(child(node, 'member'), 'interface')
      return (isRecord(members) ? Object.keys(members) : asArray(members)).includes(source)
    })
    if (owner) return `${source} is a member of ${owner[0]}. Choose ${owner[0]} instead.`
  }
}

/** What else uses the interface of the connection `name`. */
export function sourceWarnings(name: string, input: string, interfaces: unknown): string[] {
  const source = input.trim()
  const other = childEntries(interfaces, 'pppoe').find(
    ([other, node]) => other !== name && child(node, 'source-interface') === source,
  )
  const addresses = asArray(child(interfaceNode(source, interfaces), 'address'))
  return [
    ...(other ? [`${other[0]} also connects through ${source}. Many providers only allow one connection.`] : []),
    ...(addresses.length > 0
      ? [
          `${source} also has addresses of its own (${addresses.join(', ')}). PPPoE doesn't need them. Keep them only for something else, such as the page of the modem.`,
        ]
      : []),
  ]
}

// --- live state --------------------------------------------------------------

export type PppoeState = 'connected' | 'connecting' | 'waiting' | 'down'

/** The state of a connection that is on the router and not disabled. The
 * interface only exists while there is a connection, or with `onDemand`. */
export function pppoeState({ onDemand }: PppoeValues, iface: NetworkInterface | undefined): PppoeState {
  if (!iface) return 'down'
  // Until there is traffic, pppd uses addresses that nobody has.
  if (onDemand && iface.addresses.some(({ address }) => address.startsWith('10.64.64.'))) return 'waiting'
  return iface.addresses.length > 0 ? 'connected' : 'connecting'
}
