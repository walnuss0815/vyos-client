import { changesPassword } from './authenticationKeys'
import { entryOps, fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, isRecord } from './configTree'
import { ipAddressError, numberError } from './fieldChecks'
import { ipv4ToInt } from './ipv4'
import type { Queued } from './queuedRows'
import { neighborLossWarning } from './routingNeighborState'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

/** OSPFv2 for IPv4 and OSPFv3 for IPv6. They run next to each other, each
 * with its own configuration and slightly different options. */
export type OspfVersion = 'ospf' | 'ospfv3'

/** `base` is where the routing protocols are, see VrfScope. */
export const ospfPath = (base: string[], version: OspfVersion, ...rest: string[]) => [...base, version, ...rest]
export const ospfAreaPath = (base: string[], version: OspfVersion, id: string) => ospfPath(base, version, 'area', id)
export const ospfInterfacePath = (base: string[], version: OspfVersion, name: string) =>
  ospfPath(base, version, 'interface', name)

export const parseOspf = (protocols: unknown, version: OspfVersion) => ({
  enabled: child(protocols, version) !== undefined,
})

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

// --- authentication -----------------------------------------------------------

export interface OspfKey {
  id: string
  key: Secret
}

/** Of an interface or a virtual link. */
export interface OspfAuthentication {
  /** "plaintext-password", "md5", "null" or nothing to do it like the area. */
  authentication: string
  /** All that are configured: a virtual link can have several. */
  methods: string[]
  password: Secret
  keys: OspfKey[]
}

const AUTHENTICATION_METHODS = ['plaintext-password', 'md5', 'null']

const blankAuthentication = (): OspfAuthentication => ({
  authentication: '',
  methods: [],
  password: undefined,
  keys: [],
})

function parseAuthentication(node: unknown): OspfAuthentication {
  const authentication = child(node, 'authentication')
  const methods = AUTHENTICATION_METHODS.filter((method) => child(authentication, method) !== undefined)
  return {
    authentication: methods[0] ?? '',
    methods,
    password: undefined,
    keys: parseNamed(authentication, ['md5', 'key-id'], (id) => ({ id, key: undefined })),
  }
}

/** Whether the other routers have to change their password too. FRR signs with the
 * key that was added last, whatever its ID. */
export const changesOspfPassword = (before: OspfAuthentication, after: OspfAuthentication): boolean =>
  changesPassword(before, after, () => true)

/** VyOS accepts only one kind of authentication at a time. */
function authenticationOps(path: string[], before: OspfAuthentication, after: OspfAuthentication): ConfigOp[] {
  const changed = before.authentication !== after.authentication
  if (changed && !after.authentication) return [{ op: 'delete', path }]
  const ops: ConfigOp[] = changed
    ? before.methods
        .filter((method) => method !== after.authentication)
        .map((method) => ({ op: 'delete', path: [...path, method] }))
    : []
  switch (after.authentication) {
    case 'plaintext-password':
      return [...ops, ...passwordOps(path, after.password)]
    case 'md5':
      return [
        ...ops,
        ...entryOps<OspfKey, 'id'>({
          path: [...path, 'md5', 'key-id'],
          id: 'id',
          before: before.keys,
          after: after.keys,
          blank: { key: undefined },
          fields: { key: ['md5-key'] },
        }),
      ]
    case 'null':
      return before.methods.includes('null') ? ops : [...ops, { op: 'set', path: [...path, 'null'] }]
    default:
      return ops
  }
}

function passwordOps(path: string[], password: Secret): ConfigOp[] {
  return fieldOps<{ password: Secret }>(path, { password: undefined }, { password }, { password: ['plaintext-password'] })
}

// --- areas --------------------------------------------------------------------

export interface OspfRange {
  prefix: string
  notAdvertise: boolean
  /** OSPFv3 only, and the same as neither of both. */
  advertise: boolean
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

/** Connects an area to area 0 through another one. OSPFv2 only. */
export interface OspfVirtualLink extends OspfAuthentication {
  /** The router ID of the other end. */
  router: string
  helloInterval: string
  deadInterval: string
  retransmitInterval: string
  retransmitWindow: string
  transmitDelay: string
}

export interface OspfAreaValues extends AreaTypeOptions {
  /** "stub", "nssa" or nothing for a normal area. */
  type: string
  /** OSPFv2 only, like `authentication`. */
  networks: string[]
  authentication: string
  ranges: OspfRange[]
  /** Access lists for the networks from and for other areas. */
  importList: string
  exportList: string
  /** OSPFv2 only, like `virtualLinks`. */
  shortcut: string
  virtualLinks: OspfVirtualLink[]
}

export interface OspfArea extends OspfAreaValues {
  id: string
}

type PlainAreaFields = Pick<OspfAreaValues, 'networks' | 'authentication' | 'importList' | 'exportList' | 'shortcut'>

const AREA_PATHS: FieldPaths<PlainAreaFields> = {
  networks: ['network'],
  authentication: ['authentication'],
  importList: ['import-list'],
  exportList: ['export-list'],
  shortcut: ['shortcut'],
}

const AREA_TYPE_PATHS: FieldPaths<AreaTypeOptions> = {
  noSummary: ['no-summary'],
  defaultCost: ['default-cost'],
  translate: ['translate'],
  originateDefault: ['default-information-originate'],
}

const RANGE_PATHS: FieldPaths<Omit<OspfRange, 'prefix'>> = {
  notAdvertise: ['not-advertise'],
  advertise: ['advertise'],
  cost: ['cost'],
  substitute: ['substitute'],
}

type LinkTimers = Omit<OspfVirtualLink, 'router' | keyof OspfAuthentication>

const LINK_PATHS: FieldPaths<LinkTimers> = {
  helloInterval: ['hello-interval'],
  deadInterval: ['dead-interval'],
  retransmitInterval: ['retransmit-interval'],
  retransmitWindow: ['retransmit-window'],
  transmitDelay: ['transmit-delay'],
}

const blankAreaTypeOptions = (): AreaTypeOptions => ({
  noSummary: false,
  defaultCost: '',
  translate: '',
  originateDefault: false,
})

export const blankOspfRange = (): OspfRange => ({
  prefix: '',
  notAdvertise: false,
  advertise: false,
  cost: '',
  substitute: '',
})

export const blankOspfVirtualLink = (): OspfVirtualLink => ({
  ...blankAuthentication(),
  router: '',
  helloInterval: '',
  deadInterval: '',
  retransmitInterval: '',
  retransmitWindow: '',
  transmitDelay: '',
})

export const blankOspfArea = (): OspfAreaValues => ({
  ...blankAreaTypeOptions(),
  type: '',
  networks: [],
  authentication: '',
  ranges: [],
  importList: '',
  exportList: '',
  shortcut: '',
  virtualLinks: [],
})

export function parseOspfAreas(protocols: unknown, version: OspfVersion): OspfArea[] {
  return parseNamed(protocols, [version, 'area'], (id, node) => {
    const types = child(node, 'area-type')
    const type = Object.keys(isRecord(types) ? types : {})[0] ?? ''
    return {
      ...blankOspfArea(),
      ...readFields<PlainAreaFields>(node, blankOspfArea(), AREA_PATHS),
      ...readFields(child(types, type), blankAreaTypeOptions(), AREA_TYPE_PATHS),
      type,
      ranges: parseNamed(node, ['range'], (prefix, range) => ({
        ...readFields<Omit<OspfRange, 'prefix'>>(range, blankOspfRange(), RANGE_PATHS),
        prefix,
      })),
      virtualLinks: parseNamed(node, ['virtual-link'], (router, link) => ({
        ...readFields<LinkTimers>(link, blankOspfVirtualLink(), LINK_PATHS),
        ...parseAuthentication(link),
        router,
      })),
      id,
    }
  })
}

export function ospfAreaToOps(
  root: string[],
  version: OspfVersion,
  id: string,
  before: OspfArea | undefined,
  after: OspfAreaValues,
): ConfigOp[] {
  const base = ospfAreaPath(root, version, id)
  const old = before ?? blankOspfArea()
  const ops = [
    ...fieldOps<PlainAreaFields>(base, old, after, AREA_PATHS),
    ...areaTypeOps(version, [...base, 'area-type'], old, after),
    ...entryOps({
      path: [...base, 'range'],
      id: 'prefix',
      before: old.ranges,
      after: after.ranges,
      blank: blankOspfRange(),
      fields: RANGE_PATHS,
    }),
    ...virtualLinkOps([...base, 'virtual-link'], old.virtualLinks, after.virtualLinks),
  ]
  return orBareNode(ops, !before, base)
}

function virtualLinkOps(path: string[], before: OspfVirtualLink[], after: OspfVirtualLink[]): ConfigOp[] {
  const isKept = ({ router }: OspfVirtualLink) => after.some((link) => link.router.trim() === router)
  return [
    ...before.filter((link) => !isKept(link)).map(({ router }): ConfigOp => ({ op: 'delete', path: [...path, router] })),
    ...after.flatMap((link) => {
      const router = link.router.trim()
      const base = [...path, router]
      const existing = before.find((other) => other.router === router)
      const old = existing ?? blankOspfVirtualLink()
      const ops = [
        ...fieldOps<LinkTimers>(base, old, link, LINK_PATHS),
        ...authenticationOps([...base, 'authentication'], old, link),
      ]
      return orBareNode(ops, !existing, base)
    }),
  ]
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

/** Whether two IDs, such as 1 and 0.0.0.1, are the same area. */
export function isSameOspfArea(a: string, b: string): boolean {
  const [first, second] = [a, b].map((id) => ipv4ToInt(id) ?? Number(id || NaN))
  return first === second
}

export function ospfAreaIdError(input: string): string | undefined {
  if (!numberError(input, 0, 4294967295) || !ipAddressError(input, 'IPv4')) return
  return 'Enter a number, or one in the form 0.0.0.1.'
}

// --- interfaces ---------------------------------------------------------------

export interface OspfInterfaceValues extends OspfAuthentication {
  area: string
  cost: string
  priority: string
  helloInterval: string
  deadInterval: string
  networkType: string
  passive: boolean
  /** OSPFv2 only: an exception from `passive-interface default`. */
  neverPassive: boolean
  mtuIgnore: boolean
  bfd: boolean
  bfdProfile: string
  retransmitInterval: string
  transmitDelay: string
  /** OSPFv2 only, like the next four. */
  helloMultiplier: string
  retransmitWindow: string
  bandwidth: string
  ldpSyncOff: boolean
  ldpSyncHolddown: string
  /** OSPFv3 only, like `mtu`. */
  instanceId: string
  mtu: string
}

export interface OspfInterface extends OspfInterfaceValues {
  name: string
}

/** Whether `area` has links with neighbors, so that a change that both sides need
 * loses them. `area` and `areas` are the committed ones. `isAffected` narrows it
 * to the interfaces that the change is about. */
export function hasNeighborsInArea(
  area: OspfArea,
  areas: OspfArea[],
  interfaces: Queued<OspfInterface>[],
  passiveByDefault: boolean,
  isAffected: (iface: OspfInterface) => boolean = () => true,
): boolean {
  const hasNetworks = area.networks.length > 0
  if (hasNetworks && !passiveByDefault) return true
  // Virtual links belong to area 0, whichever area they lead through.
  if (isSameOspfArea(area.id, '0') && areas.some(({ virtualLinks }) => virtualLinks.length > 0)) return true
  return interfaces.some(
    (iface) =>
      iface.queued !== 'new' &&
      iface.name !== 'lo' &&
      isAffected(iface) &&
      !iface.passive &&
      (!passiveByDefault || iface.neverPassive) &&
      (iface.area ? isSameOspfArea(iface.area, area.id) : hasNetworks),
  )
}

/** Whether a change of the authentication of `area` can lose neighbors: those of the
 * interfaces that have no authentication of their own. */
export const hasNeighborsByAreaMethod = (
  area: OspfArea,
  areas: OspfArea[],
  interfaces: Queued<OspfInterface>[],
  passiveByDefault: boolean,
) => hasNeighborsInArea(area, areas, interfaces, passiveByDefault, (iface) => !iface.authentication)

/** What to know before the entry of an interface is deleted. Without an area of
 * its own, it only changes how OSPF works there, if it does at all. */
export function ospfInterfaceWarning(
  iface: OspfInterface,
  version: OspfVersion,
  passiveByDefault: boolean,
): string | undefined {
  const { name, area, passive, neverPassive } = iface
  if (passive || (passiveByDefault && !neverPassive)) return
  if (area || passiveByDefault) return neighborLossWarning(`${version === 'ospf' ? 'OSPF' : 'OSPFv3'} routers on ${name}`)
  if (version === 'ospfv3') return
  // What has to be the same on both sides.
  const isShared =
    iface.authentication ||
    iface.helloInterval ||
    iface.deadInterval ||
    iface.helloMultiplier ||
    iface.networkType ||
    iface.mtuIgnore
  if (!isShared) return
  return `The other OSPF routers on ${name} can need these settings. Without them, the router can lose these neighbors and their routes, and you can lose access to this app.`
}

type PlainFields = Omit<OspfInterfaceValues, keyof OspfAuthentication | 'passive' | 'neverPassive'>

const INTERFACE_PATHS: FieldPaths<PlainFields> = {
  area: ['area'],
  cost: ['cost'],
  priority: ['priority'],
  helloInterval: ['hello-interval'],
  deadInterval: ['dead-interval'],
  networkType: ['network'],
  mtuIgnore: ['mtu-ignore'],
  bfd: ['bfd'],
  bfdProfile: ['bfd', 'profile'],
  retransmitInterval: ['retransmit-interval'],
  transmitDelay: ['transmit-delay'],
  helloMultiplier: ['hello-multiplier'],
  retransmitWindow: ['retransmit-window'],
  bandwidth: ['bandwidth'],
  ldpSyncOff: ['ldp-sync', 'disable'],
  ldpSyncHolddown: ['ldp-sync', 'holddown'],
  instanceId: ['instance-id'],
  mtu: ['ifmtu'],
}

export const blankOspfInterface = (): OspfInterfaceValues => ({
  ...blankAuthentication(),
  area: '',
  cost: '',
  priority: '',
  helloInterval: '',
  deadInterval: '',
  networkType: '',
  passive: false,
  neverPassive: false,
  mtuIgnore: false,
  bfd: false,
  bfdProfile: '',
  retransmitInterval: '',
  transmitDelay: '',
  helloMultiplier: '',
  retransmitWindow: '',
  bandwidth: '',
  ldpSyncOff: false,
  ldpSyncHolddown: '',
  instanceId: '',
  mtu: '',
})

export function parseOspfInterfaces(protocols: unknown, version: OspfVersion): OspfInterface[] {
  return parseNamed(protocols, [version, 'interface'], (name, node) => {
    const passive = child(node, 'passive')
    const neverPassive = child(passive, 'disable') !== undefined
    return {
      ...blankOspfInterface(),
      ...readFields<PlainFields>(node, blankOspfInterface(), INTERFACE_PATHS),
      ...parseAuthentication(node),
      passive: passive !== undefined && !neverPassive,
      neverPassive,
      name,
    }
  })
}

export function ospfInterfaceToOps(
  root: string[],
  version: OspfVersion,
  name: string,
  before: OspfInterface | undefined,
  after: OspfInterfaceValues,
): ConfigOp[] {
  const base = ospfInterfacePath(root, version, name)
  const old = before ?? blankOspfInterface()
  const ops = [
    ...fieldOps<PlainFields>(base, old, after.bfd ? after : { ...after, bfdProfile: '' }, INTERFACE_PATHS, [['bfd']]),
    ...passiveOps([...base, 'passive'], old, after),
    ...authenticationOps([...base, 'authentication'], old, after),
  ]
  return orBareNode(ops, !before, base)
}

function passiveOps(path: string[], before: OspfInterfaceValues, after: OspfInterfaceValues): ConfigOp[] {
  if (before.passive === after.passive && before.neverPassive === after.neverPassive) return []
  if (after.neverPassive) return [{ op: 'set', path: [...path, 'disable'] }]
  if (!after.passive) return [{ op: 'delete', path }]
  return before.neverPassive ? [{ op: 'delete', path: [...path, 'disable'] }] : [{ op: 'set', path }]
}
