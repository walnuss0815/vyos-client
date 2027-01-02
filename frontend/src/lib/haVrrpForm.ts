import { addressBar } from './addressBar'
import { entryOps, fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { asString, child, isRecord } from './configTree'
import { ipv6ToInt } from './ipv6'
import { compareStrings } from './sortable'
import type { ConfigOp } from './vyosApi'

const HA = 'high-availability'

export const vrrpGroupPath = (name: string) => [HA, 'vrrp', 'group', name]
export const vrrpSyncGroupPath = (name: string) => [HA, 'vrrp', 'sync-group', name]

// --- settings for all groups ---------------------------------------------

/** When a master tells the network that it has the virtual addresses. */
export interface VrrpGarp {
  garpInterval: string
  garpDelay: string
  garpRepeat: string
  garpRefresh: string
  garpRefreshRepeat: string
}

const BLANK_GARP: VrrpGarp = {
  garpInterval: '',
  garpDelay: '',
  garpRepeat: '',
  garpRefresh: '',
  garpRefreshRepeat: '',
}

const garpPaths = (...node: string[]): FieldPaths<VrrpGarp> => ({
  garpInterval: [...node, 'garp', 'interval'],
  garpDelay: [...node, 'garp', 'master-delay'],
  garpRepeat: [...node, 'garp', 'master-repeat'],
  garpRefresh: [...node, 'garp', 'master-refresh'],
  garpRefreshRepeat: [...node, 'garp', 'master-refresh-repeat'],
})

export interface VrrpSettings extends VrrpGarp {
  /** Also switches off `high-availability virtual-server`. */
  disabled: boolean
  snmpTraps: boolean
  startupDelay: string
  version: string
}

/** Until 2026.03, `snmp` itself switches the traps on. */
export const TRAP_PATH = [HA, 'vrrp', 'snmp', 'trap']

/** `hasTrapNode` tells whether the router has TRAP_PATH. */
const settingsPaths = (hasTrapNode: boolean): FieldPaths<VrrpSettings> => ({
  disabled: ['disable'],
  snmpTraps: ['vrrp', 'snmp', ...(hasTrapNode ? ['trap'] : [])],
  startupDelay: ['vrrp', 'global-parameters', 'startup-delay'],
  version: ['vrrp', 'global-parameters', 'version'],
  ...garpPaths('vrrp', 'global-parameters'),
})

export function parseVrrpSettings(tree: unknown, hasTrapNode = true): VrrpSettings {
  return readFields(
    tree,
    { ...BLANK_GARP, disabled: false, snmpTraps: false, startupDelay: '', version: '' },
    settingsPaths(hasTrapNode),
  )
}

export function vrrpSettingsToOps(before: VrrpSettings, after: VrrpSettings, hasTrapNode = true): ConfigOp[] {
  return fieldOps([HA], before, after, settingsPaths(hasTrapNode))
}

// --- what groups and sync groups have in common ---------------------------

export interface VrrpScripts {
  healthPing: string
  healthScript: string
  healthFailureCount: string
  healthInterval: string
  healthTimeout: string
  scriptMaster: string
  scriptBackup: string
  scriptFault: string
  scriptStop: string
}

const BLANK_SCRIPTS: VrrpScripts = {
  healthPing: '',
  healthScript: '',
  healthFailureCount: '',
  healthInterval: '',
  healthTimeout: '',
  scriptMaster: '',
  scriptBackup: '',
  scriptFault: '',
  scriptStop: '',
}

const SCRIPT_PATHS: FieldPaths<VrrpScripts> = {
  healthPing: ['health-check', 'ping'],
  healthScript: ['health-check', 'script'],
  healthFailureCount: ['health-check', 'failure-count'],
  healthInterval: ['health-check', 'interval'],
  healthTimeout: ['health-check', 'timeout'],
  scriptMaster: ['transition-script', 'master'],
  scriptBackup: ['transition-script', 'backup'],
  scriptFault: ['transition-script', 'fault'],
  scriptStop: ['transition-script', 'stop'],
}

/** VyOS warns about an empty health check at every commit. */
const OWN_NODES = [['health-check']]

function parseNamed<T>(tree: unknown, node: string, parse: (name: string, node: unknown) => T): T[] {
  const entries = child(child(tree, 'vrrp'), node)
  return Object.entries(isRecord(entries) ? entries : {})
    .sort(([a], [b]) => compareStrings(a, b))
    .map(([name, options]) => parse(name, options))
}

/** VyOS keeps a new entry without any options only if it is set itself. */
function orBareNode(ops: ConfigOp[], isNew: boolean, path: string[]): ConfigOp[] {
  return isNew && ops.length === 0 ? [{ op: 'set', path }] : ops
}

// --- groups -----------------------------------------------------------------

export interface VrrpAddress {
  address: string
  /** Set if it isn't on the group's own interface. */
  interface: string
}

export interface VrrpGroupValues extends VrrpScripts, VrrpGarp {
  interface: string
  vrid: string
  priority: string
  advertiseInterval: string
  description: string
  disabled: boolean
  noPreempt: boolean
  preemptDelay: string
  virtualMac: boolean
  helloSource: string
  peers: string[]
  authType: string
  password: Secret
  ignoreOwnInterface: boolean
  trackedInterfaces: string[]
  addresses: VrrpAddress[]
  excludedAddresses: VrrpAddress[]
}

export interface VrrpGroup extends VrrpGroupValues {
  name: string
  hasPassword: boolean
}

export const blankVrrpGroup = (): VrrpGroupValues => ({
  ...BLANK_SCRIPTS,
  ...BLANK_GARP,
  interface: '',
  vrid: '',
  priority: '',
  advertiseInterval: '',
  description: '',
  disabled: false,
  noPreempt: false,
  preemptDelay: '',
  virtualMac: false,
  helloSource: '',
  peers: [],
  authType: '',
  password: undefined,
  ignoreOwnInterface: false,
  trackedInterfaces: [],
  addresses: [],
  excludedAddresses: [],
})

const GROUP_PATHS: FieldPaths<VrrpGroupValues> = {
  ...SCRIPT_PATHS,
  ...garpPaths(),
  interface: ['interface'],
  vrid: ['vrid'],
  priority: ['priority'],
  advertiseInterval: ['advertise-interval'],
  description: ['description'],
  disabled: ['disable'],
  noPreempt: ['no-preempt'],
  preemptDelay: ['preempt-delay'],
  virtualMac: ['rfc3768-compatibility'],
  helloSource: ['hello-source-address'],
  peers: ['peer-address'],
  authType: ['authentication', 'type'],
  password: ['authentication', 'password'],
  ignoreOwnInterface: ['track', 'exclude-vrrp-interface'],
  trackedInterfaces: ['track', 'interface'],
}

export function parseVrrpGroups(tree: unknown): VrrpGroup[] {
  return parseNamed(tree, 'group', (name, node) => ({
    ...readFields(node, blankVrrpGroup(), GROUP_PATHS),
    name,
    addresses: parseAddresses(child(node, 'address')),
    excludedAddresses: parseAddresses(child(node, 'excluded-address')),
    hasPassword: child(child(node, 'authentication'), 'password') !== undefined,
  }))
}

function parseAddresses(node: unknown): VrrpAddress[] {
  return Object.entries(isRecord(node) ? node : {}).map(([address, options]) => ({
    address,
    interface: asString(child(options, 'interface')) ?? '',
  }))
}

export function vrrpGroupToOps(name: string, before: VrrpGroup | undefined, after: VrrpGroupValues): ConfigOp[] {
  const path = vrrpGroupPath(name)
  const old = before ?? blankVrrpGroup()
  const addressOps = (node: string, key: 'addresses' | 'excludedAddresses') =>
    entryOps({
      path: [...path, node],
      id: 'address',
      before: old[key],
      after: after[key],
      blank: { interface: '' },
      fields: { interface: ['interface'] },
    })

  const ops = [
    ...fieldOps<VrrpGroupValues>(path, old, after, GROUP_PATHS, [['authentication'], ['garp'], ...OWN_NODES]),
    ...addressOps('address', 'addresses'),
    ...addressOps('excluded-address', 'excludedAddresses'),
  ]
  return orBareNode(ops, !before, path)
}

// --- sync groups ------------------------------------------------------------

export interface VrrpSyncGroupValues extends VrrpScripts {
  members: string[]
}

export interface VrrpSyncGroup extends VrrpSyncGroupValues {
  name: string
}

export const blankVrrpSyncGroup = (): VrrpSyncGroupValues => ({ ...BLANK_SCRIPTS, members: [] })

const SYNC_GROUP_PATHS: FieldPaths<VrrpSyncGroupValues> = { ...SCRIPT_PATHS, members: ['member'] }

export function parseVrrpSyncGroups(tree: unknown): VrrpSyncGroup[] {
  return parseNamed(tree, 'sync-group', (name, node) => ({
    ...readFields(node, blankVrrpSyncGroup(), SYNC_GROUP_PATHS),
    name,
  }))
}

export function vrrpSyncGroupToOps(
  name: string,
  before: VrrpSyncGroup | undefined,
  after: VrrpSyncGroupValues,
): ConfigOp[] {
  const path = vrrpSyncGroupPath(name)
  const old = before ?? blankVrrpSyncGroup()
  const ops = fieldOps<VrrpSyncGroupValues>(path, old, after, SYNC_GROUP_PATHS, OWN_NODES)
  return orBareNode(ops, !before, path)
}

// --- access to this app ---------------------------------------------------

/** 'tunnel' is a loopback address in the address bar: see TUNNEL_NOTE. */
export type AccessThrough = 'yes' | 'maybe' | 'tunnel' | 'no'

/** The other end of a tunnel can be a virtual address. That is rare, so it is a note and no question. */
export const TUNNEL_NOTE =
  'If you reach this app through a tunnel to a virtual address, you can lose access. Use Safe apply for the commit.'

const sameAddress = (a: string, b: string) => a === b || (ipv6ToInt(a) !== undefined && ipv6ToInt(a) === ipv6ToInt(b))

/** Whether the user reaches this app through a virtual address of an active
 * group, for `host` of the address bar. With a name, that isn't known. */
export function accessThrough(
  group: Pick<VrrpGroupValues, 'disabled' | 'addresses' | 'excludedAddresses'>,
  host: string,
): AccessThrough {
  const addresses = [...group.addresses, ...group.excludedAddresses]
    .map(({ address }) => address.split('/')[0].trim())
    .filter(Boolean)
  if (group.disabled || addresses.length === 0) return 'no'
  const bar = addressBar(host)
  if (bar.kind === 'name') return 'maybe'
  if (bar.kind === 'tunnel') return 'tunnel'
  return addresses.some((address) => sameAddress(address, bar.address)) ? 'yes' : 'no'
}

/** What to say before groups stop that the user may reach this app through. */
export function accessLoss(groups: [name: string, through: AccessThrough][]): string {
  const named = (through: AccessThrough) =>
    groups
      .filter(([, state]) => state === through)
      .map(([name]) => name)
      .join(', ')
  if (named('yes')) return `You lose access to this app: you reach it through the virtual address of ${named('yes')}.`
  if (named('maybe')) {
    return `You can lose access to this app if you reach it through a virtual address of ${named('maybe')}.`
  }
  return ''
}

/** What an edit of a group costs in access: the group no longer carries the
 * address of this app, or with a name in the address bar, where that isn't
 * known, any of its addresses is gone. */
export function accessLostByEdit(
  saved: Pick<VrrpGroupValues, 'disabled' | 'addresses' | 'excludedAddresses'>,
  edited: Pick<VrrpGroupValues, 'disabled' | 'addresses' | 'excludedAddresses'>,
  host: string,
): AccessThrough {
  const was = accessThrough(saved, host)
  if (was === 'no') return 'no'
  if (accessThrough(edited, host) === 'no') return was
  if (was === 'yes') return 'no'
  const bare = (group: typeof saved) =>
    [...group.addresses, ...group.excludedAddresses].map(({ address }) => address.split('/')[0].trim())
  const kept = bare(edited)
  return bare(saved).some((address) => address && !kept.some((other) => sameAddress(address, other))) ? was : 'no'
}
