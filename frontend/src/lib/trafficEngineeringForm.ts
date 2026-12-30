import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

export const trafficEngineeringPath = (...rest: string[]) => ['protocols', 'traffic-engineering', ...rest]

interface LinkOptions {
  metric: string
  maxBandwidth: string
  reservableBandwidth: string
  groups: string[]
}

export interface TeInterface extends LinkOptions {
  name: string
}

const LINK: FieldPaths<LinkOptions> = {
  metric: ['metric'],
  maxBandwidth: ['max-bandwidth'],
  reservableBandwidth: ['max-reservable-bandwidth'],
  groups: ['admin-group'],
}

export const blankTeInterface = (): TeInterface => ({
  name: '',
  metric: '',
  maxBandwidth: '',
  reservableBandwidth: '',
  groups: [],
})

const nodeOf = (protocols: unknown) => child(protocols, 'traffic-engineering')

export const parseTeInterfaces = (protocols: unknown): TeInterface[] =>
  childEntries(nodeOf(protocols), 'interface').map(([name, node]) => ({
    ...readFields<LinkOptions>(node, blankTeInterface(), LINK),
    name,
  }))

export function teInterfaceToOps(before: TeInterface | undefined, after: TeInterface): ConfigOp[] {
  const path = trafficEngineeringPath('interface', after.name.trim())
  const ops = fieldOps<LinkOptions>(path, before ?? blankTeInterface(), after, LINK)
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

export interface AdminGroup {
  name: string
  bit: string
}

export const parseAdminGroups = (protocols: unknown): AdminGroup[] =>
  childEntries(nodeOf(protocols), 'admin-group').map(([name, node]) => ({
    ...readFields<{ bit: string }>(node, { bit: '' }, { bit: ['bit-position'] }),
    name,
  }))

export const adminGroupToOps = (before: AdminGroup | undefined, after: AdminGroup): ConfigOp[] =>
  fieldOps<{ bit: string }>(
    trafficEngineeringPath('admin-group', after.name.trim()),
    before ?? { bit: '' },
    after,
    { bit: ['bit-position'] },
  )

/** The lowest bit that no other group has, or nothing if all 32 are used. */
export function freeBit(groups: AdminGroup[]): string {
  const bit = Array.from({ length: 32 }, (_, i) => i).find((bit) => !groups.some((group) => Number(group.bit) === bit))
  return bit === undefined ? '' : String(bit)
}

/** Why VyOS would reject the queued changes. */
export function trafficEngineeringProblems(protocols: unknown): string[] {
  const groups = parseAdminGroups(protocols).map(({ name }) => name)
  return parseTeInterfaces(protocols).flatMap((iface) =>
    iface.groups
      .filter((group) => !groups.includes(group))
      .map((group) => `Interface ${iface.name} is in the admin group ${group}, which doesn't exist.`),
  )
}

/** Whether OSPF or IS-IS tells other routers the data of the links. For VRFs,
 * VyOS only has that for IS-IS. */
export const isAnnounced = (protocols: unknown): boolean =>
  child(child(child(protocols, 'ospf'), 'mpls-te'), 'enable') !== undefined ||
  child(child(child(protocols, 'isis'), 'traffic-engineering'), 'enable') !== undefined

export const isAnnouncedInVrf = (vrf: unknown): boolean =>
  childEntries(vrf, 'name').some(([, node]) => isAnnounced(child(node, 'protocols')))
