import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { vrfPath } from './interfaceParse'
import type { ConfigOp } from './vyosApi'

/** The route map for the routes that a VRF, or the router itself, takes over
 * from a protocol. */
export interface RouteMapOfProtocol {
  protocol: string
  routeMap: string
}

/** The options that a VRF, and the router itself, have once for each family. */
export interface IpFamilyOptions {
  noForwarding: boolean
  noDefaultNextHop: boolean
  protocols: RouteMapOfProtocol[]
}

export interface VrfSettings {
  name: string
  table: string
  description: string
  disabled: boolean
  vni: string
  ipv4: IpFamilyOptions
  ipv6: IpFamilyOptions
}

/** For deleting a whole protocol of a VRF, also the static routes: VyOS doesn't
 * tell the routing service if a commit does nothing else. */
export const VRF_ROUTING_STAYS =
  'VyOS keeps using what is deleted here until the next commit that adds or changes something.'

export const VRF_PROTOCOLS = {
  ipv4: ['any', 'babel', 'bgp', 'isis', 'ospf', 'rip', 'static'],
  ipv6: ['any', 'babel', 'bgp', 'isis', 'ospfv3', 'ripng', 'static'],
}

export const BLANK_FAMILY: IpFamilyOptions = { noForwarding: false, noDefaultNextHop: false, protocols: [] }
export const BLANK_VRF: VrfSettings = {
  name: '',
  table: '',
  description: '',
  disabled: false,
  vni: '',
  ipv4: BLANK_FAMILY,
  ipv6: BLANK_FAMILY,
}

const PATHS: FieldPaths<Omit<VrfSettings, 'name'>> = {
  table: ['table'],
  description: ['description'],
  disabled: ['disable'],
  vni: ['vni'],
}
const FAMILY_PATHS: FieldPaths<IpFamilyOptions> = {
  noForwarding: ['disable-forwarding'],
  noDefaultNextHop: ['nht', 'no-resolve-via-default'],
}
const PROTOCOL = { id: 'protocol' as const, blank: { routeMap: '' }, fields: { routeMap: ['route-map'] } }
const FAMILIES = [
  { key: 'ipv4', node: 'ip' },
  { key: 'ipv6', node: 'ipv6' },
] as const

export const parseIpFamily = (node: unknown): IpFamilyOptions => ({
  ...readFields(node, BLANK_FAMILY, FAMILY_PATHS),
  protocols: readEntries<RouteMapOfProtocol, 'protocol'>(child(node, 'protocol'), PROTOCOL),
})

export const ipFamilyToOps = (path: string[], before: IpFamilyOptions, after: IpFamilyOptions): ConfigOp[] => [
  ...fieldOps(path, before, after, FAMILY_PATHS),
  ...entryOps<RouteMapOfProtocol, 'protocol'>({
    path: [...path, 'protocol'],
    before: before.protocols,
    after: after.protocols,
    ...PROTOCOL,
  }),
]

export const parseVrfSettings = (vrf: unknown): VrfSettings[] =>
  childEntries(vrf, 'name').map(([name, node]) => ({
    ...readFields(node, BLANK_VRF, PATHS),
    name,
    ipv4: parseIpFamily(child(node, 'ip')),
    ipv6: parseIpFamily(child(node, 'ipv6')),
  }))

/** `before` is undefined for a new VRF. */
export function vrfToOps(before: VrfSettings | undefined, after: VrfSettings): ConfigOp[] {
  const old = before ?? BLANK_VRF
  const path = vrfPath(after.name.trim())
  return [
    ...fieldOps(path, old, after, PATHS),
    ...FAMILIES.flatMap(({ key, node }) => ipFamilyToOps([...path, node], old[key], after[key])),
  ]
}

const SERVICES_PATHS = { bindToAll: ['bind-to-all'] }

export const parseVrfServices = (vrf: unknown) => readFields(vrf, { bindToAll: false }, SERVICES_PATHS)

export const vrfServicesToOps = (before: { bindToAll: boolean }, after: { bindToAll: boolean }): ConfigOp[] =>
  fieldOps(['vrf'], before, after, SERVICES_PATHS)
