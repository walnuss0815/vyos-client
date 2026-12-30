import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { asArray, asString, child, childEntries } from './configTree'
import { interfaceNode, parseInterfaceNames } from './interfaceParse'
import { ipv4ToInt } from './ipv4'
import type { ConfigOp } from './vyosApi'

// What IS-IS and OpenFabric have in common. OpenFabric is a variant of IS-IS, and
// has most of its options for each of its domains.

export type IsisLevel = 'level-1' | 'level-2'
export const ISIS_LEVELS: IsisLevel[] = ['level-1', 'level-2']
export const ISIS_LEVEL_NAMES: Record<string, string> = {
  'level-1': 'Level 1',
  'level-2': 'Level 2',
  'level-2-only': 'Level 2',
  'level-1-2': 'Levels 1 and 2',
}

export const ISIS_REDISTRIBUTE_SOURCES = {
  ipv4: ['babel', 'bgp', 'connected', 'kernel', 'nhrp', 'ospf', 'rip', 'static'],
  ipv6: ['babel', 'bgp', 'connected', 'kernel', 'ospf6', 'ripng', 'static'],
}

/** `base` is where the routing protocols are, see VrfScope. */
export const isisPath = (base: string[], ...rest: string[]) => [...base, 'isis', ...rest]

// --- NET ----------------------------------------------------------------------

/** The network entity title: area, system ID and 00. */
export function netError(input: string): string | undefined {
  const net = input.trim()
  if (!net) return
  if (!/^[\da-f]{2}(\.[\da-f]{4}){3,9}\.[\da-f]{2}$/i.test(net)) return 'Enter a NET like 49.0001.1920.0000.2001.00.'
  if (!net.endsWith('.00')) return 'Has to end with .00.'
}

/** The usual NET for a router with this IPv4 address, in the area 49.0001. */
export function netFrom(address: string): string | undefined {
  if (ipv4ToInt(address) === undefined) return
  const digits = address
    .trim()
    .split('.')
    .map((octet) => String(Number(octet)).padStart(3, '0'))
    .join('')
  return `49.0001.${digits.slice(0, 4)}.${digits.slice(4, 8)}.${digits.slice(8)}.00`
}

/** An address that identifies the router, or one of its VRFs with ''
 * for the router itself: the router ID of another protocol, or a fixed address,
 * first of an interface that is always up. */
export function identifyingAddress(protocols: unknown, interfaces: unknown, vrf: string): string | undefined {
  const routerIds = ['ospf', 'bgp', 'ospfv3'].map((protocol) =>
    asString(child(child(child(protocols, protocol), 'parameters'), 'router-id')),
  )
  const addresses = parseInterfaceNames(interfaces)
    .filter(({ name }) => (asString(child(interfaceNode(name, interfaces), 'vrf')) ?? '') === vrf)
    .sort((a, b) => Number(isAlwaysUp(b.path)) - Number(isAlwaysUp(a.path)))
    .flatMap(({ name }) => asArray(child(interfaceNode(name, interfaces), 'address')))
    .map((address) => address.split('/')[0])
  return [...routerIds, ...addresses].find((address) => address && ipv4ToInt(address) && !address.startsWith('127.'))
}

const isAlwaysUp = (path: string[]) => ['loopback', 'dummy'].includes(path[1])

// --- passwords ----------------------------------------------------------------

export interface IsisAuthentication {
  /** "md5", "plaintext-password" or nothing. */
  authentication: string
  /** All that are configured: VyOS accepts both for an interface of IS-IS, and
   * uses MD5. */
  methods: string[]
  password: Secret
}

export const blankIsisAuthentication = (): IsisAuthentication => ({
  authentication: '',
  methods: [],
  password: undefined,
})

export function parseIsisAuthentication(node: unknown): IsisAuthentication {
  const methods = ['md5', 'plaintext-password'].filter((method) => child(node, method) !== undefined)
  return { authentication: methods[0] ?? '', methods, password: undefined }
}

export function isisAuthenticationOps(
  path: string[],
  before: IsisAuthentication,
  after: IsisAuthentication,
): ConfigOp[] {
  const { authentication: method, password } = after
  if (method === before.authentication) return password ? [{ op: 'set', path: [...path, method], value: password }] : []
  if (!method) return [{ op: 'delete', path }]
  return [
    ...before.methods.filter((other) => other !== method).map((other): ConfigOp => ({ op: 'delete', path: [...path, other] })),
    ...(password ? [{ op: 'set', path: [...path, method], value: password } satisfies ConfigOp] : []),
  ]
}

export function isisPasswordError(password: Secret): string | undefined {
  if (password && !/^[^\s'"]{1,254}$/.test(password)) return 'Up to 254 characters without spaces and quotes.'
}

// --- interfaces ---------------------------------------------------------------

/** How an interface finds another way before the link fails. */
export interface IsisReroute {
  lfa: boolean
  exclude: string[]
  tunnel: boolean
  maxMetric: string
  tiLfa: boolean
  nodeProtection: boolean
  linkFallback: boolean
}

interface PlainInterface {
  metric: string
  passive: boolean
  helloInterval: string
  helloMultiplier: string
  psnpInterval: string

  // Only OpenFabric has these.
  csnpInterval: string
  ipv4: boolean
  ipv6: boolean

  // Only IS-IS has the rest.
  circuitType: string
  pointToPoint: boolean
  bfd: boolean
  bfdProfile: string
  priority: string
  helloPadding: boolean
  noHandshake: boolean
  ldpSyncOff: boolean
  ldpSyncHolddown: string
}

export interface IsisInterface extends PlainInterface, IsisAuthentication {
  name: string
  reroute: Record<IsisLevel, IsisReroute>
}

const INTERFACE_PATHS: FieldPaths<PlainInterface> = {
  metric: ['metric'],
  passive: ['passive'],
  helloInterval: ['hello-interval'],
  helloMultiplier: ['hello-multiplier'],
  psnpInterval: ['psnp-interval'],
  csnpInterval: ['csnp-interval'],
  ipv4: ['address-family', 'ipv4'],
  ipv6: ['address-family', 'ipv6'],
  circuitType: ['circuit-type'],
  pointToPoint: ['network', 'point-to-point'],
  bfd: ['bfd'],
  bfdProfile: ['bfd', 'profile'],
  priority: ['priority'],
  helloPadding: ['hello-padding'],
  noHandshake: ['no-three-way-handshake'],
  ldpSyncOff: ['ldp-sync', 'disable'],
  ldpSyncHolddown: ['ldp-sync', 'holddown'],
}

const reroutePaths = (level: IsisLevel): FieldPaths<IsisReroute> => ({
  lfa: ['lfa', level, 'enable'],
  exclude: ['lfa', level, 'exclude', 'interface'],
  tunnel: ['remote-lfa', level, 'tunnel', 'mpls-ldp'],
  maxMetric: ['remote-lfa', level, 'maximum-metric'],
  tiLfa: ['ti-lfa', level],
  nodeProtection: ['ti-lfa', level, 'node-protection'],
  linkFallback: ['ti-lfa', level, 'node-protection', 'link-fallback'],
})

const blankReroute = (): IsisReroute => ({
  lfa: false,
  exclude: [],
  tunnel: false,
  maxMetric: '',
  tiLfa: false,
  nodeProtection: false,
  linkFallback: false,
})

/** The routing service always treats the loopback interface as passive. */
export const isIsisPassive = ({ name, passive }: Pick<IsisInterface, 'name' | 'passive'>) => passive || name === 'lo'

/** Whether an interface has no neighbors anymore in one of the `levels` of the
 * router after its circuit type has changed. */
export function dropsLevel(before: string, after: string, levels: string[]): boolean {
  const has = (type: string, level: string) => !['level-1', 'level-2-only'].includes(type) || type.startsWith(level)
  return levels.some((level) => has(before, level) && !has(after, level))
}

/** Chooses how to find another way, without the options of the other one: VyOS
 * rejects a tunnel without LFA. */
export const withRerouteMethod = (reroute: IsisReroute, method: Pick<IsisReroute, 'lfa' | 'tiLfa'>): IsisReroute => ({
  ...reroute,
  ...method,
  ...(!method.lfa && { exclude: [], tunnel: false, maxMetric: '' }),
  ...(!method.tiLfa && { nodeProtection: false, linkFallback: false }),
})

export const blankIsisInterface = (): IsisInterface => ({
  ...blankIsisAuthentication(),
  name: '',
  metric: '',
  passive: false,
  helloInterval: '',
  helloMultiplier: '',
  psnpInterval: '',
  csnpInterval: '',
  ipv4: false,
  ipv6: false,
  circuitType: '',
  pointToPoint: false,
  bfd: false,
  bfdProfile: '',
  priority: '',
  helloPadding: false,
  noHandshake: false,
  ldpSyncOff: false,
  ldpSyncHolddown: '',
  reroute: { 'level-1': blankReroute(), 'level-2': blankReroute() },
})

/** The interfaces of IS-IS, or of a domain of OpenFabric. */
export function parseIsisInterfaces(node: unknown): IsisInterface[] {
  return childEntries(node, 'interface').map(([name, iface]) => {
    const reroute = (level: IsisLevel) => readFields(child(iface, 'fast-reroute'), blankReroute(), reroutePaths(level))
    return {
      ...blankIsisInterface(),
      ...readFields<PlainInterface>(iface, blankIsisInterface(), INTERFACE_PATHS),
      ...parseIsisAuthentication(child(iface, 'password')),
      reroute: { 'level-1': reroute('level-1'), 'level-2': reroute('level-2') },
      name,
    }
  })
}

/** `path` is the interface's own. */
export function isisInterfaceToOps(path: string[], before: IsisInterface | undefined, after: IsisInterface): ConfigOp[] {
  const old = before ?? blankIsisInterface()
  const ops = [
    ...fieldOps<PlainInterface>(path, old, after.bfd ? after : { ...after, bfdProfile: '' }, INTERFACE_PATHS, [
      ['bfd'],
      ['network'],
      ['ldp-sync'],
    ]),
    ...isisAuthenticationOps([...path, 'password'], old, after),
    ...ISIS_LEVELS.flatMap((level) =>
      fieldOps<IsisReroute>(
        [...path, 'fast-reroute'],
        old.reroute[level],
        // This one is hidden without the other.
        { ...after.reroute[level], linkFallback: after.reroute[level].nodeProtection && after.reroute[level].linkFallback },
        reroutePaths(level),
        [
          ['lfa', level],
          ['remote-lfa', level],
          ['ti-lfa', level],
          ['ti-lfa', level, 'node-protection'],
        ],
      ),
    ),
  ]
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

// --- settings of both ----------------------------------------------------------

export interface IsisCommonSettings {
  overload: boolean
  purgeOriginator: boolean
  logChanges: boolean
  spfInterval: string
  lspLifetime: string
  lspRefresh: string
  lspGen: string
}

export const ISIS_COMMON_PATHS: FieldPaths<IsisCommonSettings> = {
  overload: ['set-overload-bit'],
  purgeOriginator: ['purge-originator'],
  logChanges: ['log-adjacency-changes'],
  spfInterval: ['spf-interval'],
  lspLifetime: ['max-lsp-lifetime'],
  lspRefresh: ['lsp-refresh-interval'],
  lspGen: ['lsp-gen-interval'],
}

export const blankIsisCommonSettings = (): IsisCommonSettings => ({
  overload: false,
  purgeOriginator: false,
  logChanges: false,
  spfInterval: '',
  lspLifetime: '',
  lspRefresh: '',
  lspGen: '',
})

export const ISIS_TIMERS = ['lspLifetime', 'lspRefresh', 'lspGen', 'spfInterval'] as const
export const LSP_DEFAULTS = { lspLifetime: '1200', lspRefresh: '900', lspGen: '30' }

/** What the routing service rejects about these times together. The error is at
 * one that is set. */
export function lspTimerErrors(settings: IsisCommonSettings): Partial<Record<keyof typeof LSP_DEFAULTS, string>> {
  const value = (key: keyof typeof LSP_DEFAULTS) => Number(settings[key].trim() || LSP_DEFAULTS[key])
  const errors: ReturnType<typeof lspTimerErrors> = {}
  if (value('lspLifetime') < value('lspRefresh') + 300) {
    if (settings.lspLifetime.trim()) errors.lspLifetime = `Has to be at least ${value('lspRefresh') + 300}, 300 seconds longer than the time until it is sent again.`
    else errors.lspRefresh = `Has to be at most ${value('lspLifetime') - 300}, or make it valid for longer.`
  }
  if (value('lspGen') >= value('lspRefresh')) {
    if (settings.lspGen.trim()) errors.lspGen = `Has to be less than ${value('lspRefresh')}, the time until it is sent again.`
    else errors.lspRefresh ??= `Has to be more than ${value('lspGen')}, the shortest time between two changes.`
  }
  return errors
}
