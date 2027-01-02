import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { ipAddressError, ipv6Groups, prefixError } from './fieldChecks'
import { ipv4ToInt } from './ipv4'
import type { ConfigOp } from './vyosApi'

/** PIM for IPv4 and for IPv6. They run next to each other, each with its own
 * configuration. */
export type PimVersion = 'pim' | 'pim6'

/** How they differ. */
export const PIM = {
  pim: {
    name: 'PIM',
    ipv6: false,
    /** How devices ask for a group. */
    membership: 'IGMP',
    membershipVersions: ['2', '3'],
    allGroups: '224.0.0.0/4',
    sourceSpecific: '232.0.0.0/8',
  },
  pim6: {
    name: 'PIM for IPv6',
    ipv6: true,
    membership: 'MLD',
    membershipVersions: ['1', '2'],
    allGroups: 'ff00::/8',
    sourceSpecific: 'ff3x::/32',
  },
}

export const pimPath = (version: PimVersion, ...rest: string[]) => ['protocols', version, ...rest]

// --- settings -----------------------------------------------------------------

export interface RendezvousPoint {
  address: string
  groups: string[]
  /** IPv6 only. */
  prefixList: string
}

interface PlainSettings {
  joinPruneInterval: string
  keepAlive: string
  registerSuppress: string
  packets: string
  /** From here on IPv4 only. */
  ssmList: string
  registerList: string
  ecmp: boolean
  ecmpRebalance: boolean
  stayOnSharedTree: boolean
  sharedTreeList: string
  groupWarning: string
  noIpv6Addresses: boolean
}

export interface PimSettings extends PlainSettings {
  rendezvousPoints: RendezvousPoint[]
  rpKeepAlive: string
}

export interface Pim extends PimSettings {
  enabled: boolean
}

const SETTINGS: FieldPaths<PlainSettings> = {
  joinPruneInterval: ['join-prune-interval'],
  keepAlive: ['keep-alive-timer'],
  registerSuppress: ['register-suppress-time'],
  packets: ['packets'],
  ssmList: ['ssm', 'prefix-list'],
  registerList: ['register-accept-list', 'prefix-list'],
  ecmp: ['ecmp'],
  ecmpRebalance: ['ecmp', 'rebalance'],
  stayOnSharedTree: ['spt-switchover', 'infinity-and-beyond'],
  sharedTreeList: ['spt-switchover', 'infinity-and-beyond', 'prefix-list'],
  groupWarning: ['igmp', 'watermark-warning'],
  noIpv6Addresses: ['no-v6-secondary'],
}
const RP_KEEP_ALIVE = { rpKeepAlive: ['rp', 'keep-alive-timer'] }
const RENDEZVOUS_POINT = {
  id: 'address' as const,
  blank: { groups: [] as string[], prefixList: '' },
  fields: { groups: ['group'], prefixList: ['prefix-list6'] },
}

export function parsePim(protocols: unknown, version: PimVersion): Pim {
  const node = child(protocols, version)
  return {
    ...readFields<PlainSettings>(
      node,
      {
        joinPruneInterval: '',
        keepAlive: '',
        registerSuppress: '',
        packets: '',
        ssmList: '',
        registerList: '',
        ecmp: false,
        ecmpRebalance: false,
        stayOnSharedTree: false,
        sharedTreeList: '',
        groupWarning: '',
        noIpv6Addresses: false,
      },
      SETTINGS,
    ),
    ...readFields(node, { rpKeepAlive: '' }, RP_KEEP_ALIVE),
    rendezvousPoints: readEntries<RendezvousPoint, 'address'>(child(child(node, 'rp'), 'address'), RENDEZVOUS_POINT),
    enabled: node !== undefined,
  }
}

export function pimSettingsToOps(version: PimVersion, before: PimSettings, after: PimSettings): ConfigOp[] {
  const base = pimPath(version)
  const points = ({ rendezvousPoints }: PimSettings) => rendezvousPoints.filter(({ address }) => address.trim())
  return [
    ...fieldOps<PlainSettings>(
      base,
      before,
      {
        ...after,
        ecmpRebalance: after.ecmp && after.ecmpRebalance,
        sharedTreeList: after.stayOnSharedTree ? after.sharedTreeList : '',
      },
      SETTINGS,
      [['ssm'], ['register-accept-list'], ['ecmp'], ['spt-switchover'], ['igmp']],
    ),
    // VyOS rejects the node without a rendezvous point in it.
    ...(points(before).length > 0 && points(after).length === 0
      ? [{ op: 'delete', path: [...base, 'rp'] } satisfies ConfigOp]
      : [
          ...entryOps<RendezvousPoint, 'address'>({
            ...RENDEZVOUS_POINT,
            path: [...base, 'rp', 'address'],
            before: points(before),
            after: points(after),
          }),
          ...fieldOps<Pick<PimSettings, 'rpKeepAlive'>>(base, before, after, RP_KEEP_ALIVE),
        ]),
  ]
}

const isMulticast = (address: string) =>
  address.includes(':')
    ? (ipv6Groups(address)?.[0] ?? 0) >= 0xff00
    : Math.floor((ipv4ToInt(address) ?? 0) / 2 ** 28) === 14

/** A range of groups, such as 239.0.0.0/8. */
export function groupRangeError(input: string, version: PimVersion): string | undefined {
  const { ipv6, allGroups } = PIM[version]
  const [address, length] = input.trim().split('/')
  return (
    prefixError(input, ipv6) ??
    (isMulticast(address) && Number(length) >= Number(allGroups.split('/')[1])
      ? undefined
      : `Multicast groups are in ${allGroups}.`)
  )
}

/** What VyOS rejects about the groups of the rendezvous point at `index`. */
export function rpGroupsError(points: RendezvousPoint[], index: number): string | undefined {
  const { groups } = points[index]
  if (groups.length === 0) return 'Enter the groups that it is for.'
  const taken = groups.find((group) => points.some((other, i) => i !== index && other.groups.includes(group)))
  return taken && `${taken} belongs to another rendezvous point already.`
}

// --- interfaces ---------------------------------------------------------------

export interface PimJoin {
  group: string
  sources: string[]
}

interface PlainInterface {
  priority: string
  hello: string
  passive: boolean
  noBootstrap: boolean
  noUnicastBootstrap: boolean
  membershipVersion: string
  queryInterval: string
  /** From here on IPv4 only. */
  responseTime: string
  sourceAddress: string
  bfd: boolean
  bfdProfile: string
  /** IPv6 only. */
  lastQueries: string
}

export interface PimInterface extends PlainInterface {
  name: string
  /** Whether devices can ask for groups, with IGMP or MLD. */
  membership: boolean
  /** Whether the node of IGMP exists: without it, IGMP is off. MLD is on
   * unless it is disabled. */
  hasMembershipNode: boolean
  joins: PimJoin[]
}

const NODES = {
  pim: { membership: 'igmp', source: 'source-address', queryInterval: 'query-interval' },
  pim6: { membership: 'mld', source: 'source', queryInterval: 'interval' },
}

const interfaceFields = (version: PimVersion): FieldPaths<PlainInterface> => {
  const { membership, queryInterval } = NODES[version]
  return {
    priority: ['dr-priority'],
    hello: ['hello'],
    passive: ['passive'],
    noBootstrap: ['no-bsm'],
    noUnicastBootstrap: ['no-unicast-bsm'],
    membershipVersion: [membership, 'version'],
    queryInterval: [membership, queryInterval],
    responseTime: [membership, 'query-max-response-time'],
    sourceAddress: ['source-address'],
    bfd: ['bfd'],
    bfdProfile: ['bfd', 'profile'],
    lastQueries: [membership, 'last-member-query-count'],
  }
}

const joinOptions = (version: PimVersion) => ({
  id: 'group' as const,
  blank: { sources: [] as string[] },
  fields: { sources: [NODES[version].source] },
})

/** The values of an added interface: devices can ask for groups. */
export const newPimInterface = (): PimInterface => ({
  name: '',
  priority: '',
  hello: '',
  passive: false,
  noBootstrap: false,
  noUnicastBootstrap: false,
  membershipVersion: '',
  queryInterval: '',
  responseTime: '',
  sourceAddress: '',
  bfd: false,
  bfdProfile: '',
  lastQueries: '',
  membership: true,
  hasMembershipNode: false,
  joins: [],
})

export const parsePimInterfaces = (protocols: unknown, version: PimVersion): PimInterface[] =>
  childEntries(child(protocols, version), 'interface').map(([name, node]) => {
    const membership = child(node, NODES[version].membership)
    const hasMembershipNode = membership !== undefined
    return {
      ...readFields<PlainInterface>(node, newPimInterface(), interfaceFields(version)),
      name,
      membership: (hasMembershipNode || PIM[version].ipv6) && child(membership, 'disable') === undefined,
      hasMembershipNode,
      joins: readEntries<PimJoin, 'group'>(child(membership, 'join'), joinOptions(version)),
    }
  })

export function pimInterfaceToOps(version: PimVersion, before: PimInterface | undefined, after: PimInterface): ConfigOp[] {
  const base = pimPath(version, 'interface', after.name.trim())
  const node = [...base, NODES[version].membership]
  const old = before ?? { ...newPimInterface(), membership: PIM[version].ipv6 }
  const named = ({ joins }: PimInterface) => joins.filter(({ group }) => group.trim())

  const plain = { ...after, bfdProfile: after.bfd ? after.bfdProfile : '' }
  const options = [
    ...fieldOps<PlainInterface>(base, old, plain, interfaceFields(version), [['bfd']]),
    ...entryOps<PimJoin, 'group'>({
      ...joinOptions(version),
      path: [...node, 'join'],
      before: named(old),
      after: named(after),
    }),
  ]
  const setsMembershipOption = options.some(({ path }) => path[base.length] === NODES[version].membership)
  const wasDisabled = old.hasMembershipNode && !old.membership
  const isDisabled = !after.membership && (PIM[version].ipv6 || old.hasMembershipNode || setsMembershipOption)

  const ops: ConfigOp[] = [
    ...(after.membership && !old.hasMembershipNode && !PIM[version].ipv6 ? [{ op: 'set', path: node } satisfies ConfigOp] : []),
    ...(isDisabled === wasDisabled ? [] : [{ op: isDisabled ? 'set' : 'delete', path: [...node, 'disable'] } satisfies ConfigOp]),
    ...options,
  ]
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}

/** What is wrong with a group that the router joins. VyOS accepts an IPv4
 * address that is no group: see `isGroup`. */
export function joinError(joins: PimJoin[], index: number, version: PimVersion): string | undefined {
  const { ipv6 } = PIM[version]
  const group = joins[index].group.trim()
  if (!group) return
  if (joins.some((other, i) => i < index && other.group.trim() === group)) return 'Already in the list. Enter another one.'
  const invalid = ipAddressError(group, ipv6 ? 'IPv6' : 'IPv4')
  if (invalid) return invalid
  if (ipv6 && !isMulticast(group)) return 'Multicast groups start with ff.'
  if (group.startsWith('224.0.0.')) return 'Groups in 224.0.0.0/24 stay in their network.'
}

/** Whether an address that has no other error is a multicast group. */
export const isGroup = (address: string) => isMulticast(address.trim())

/** Devices have to answer before the next question. The routing service
 * refuses the interval otherwise. */
export function queryIntervalProblem({ queryInterval, responseTime }: PimInterface): string | undefined {
  const [interval, response] = [Number(queryInterval.trim() || 125), Number(responseTime.trim() || 100)]
  return interval * 10 > response ? undefined : `Has to be longer than ${response / 10} seconds, the time to answer.`
}
