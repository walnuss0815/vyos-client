import { entryOps, fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { asString, child, isRecord } from './configTree'
import { compareStrings } from './sortable'
import type { ConfigOp } from './vyosApi'

const HA = 'high-availability'

export const vrrpGroupPath = (name: string) => [HA, 'vrrp', 'group', name]
export const vrrpSyncGroupPath = (name: string) => [HA, 'vrrp', 'sync-group', name]

// --- settings for all groups ---------------------------------------------

export interface VrrpSettings {
  /** Also switches off `high-availability virtual-server`. */
  disabled: boolean
  snmpTraps: boolean
  startupDelay: string
  version: string
  garpInterval: string
  garpDelay: string
  garpRepeat: string
  garpRefresh: string
  garpRefreshRepeat: string
}

const SETTINGS_PATHS: FieldPaths<VrrpSettings> = {
  disabled: ['disable'],
  snmpTraps: ['vrrp', 'snmp', 'trap'],
  startupDelay: ['vrrp', 'global-parameters', 'startup-delay'],
  version: ['vrrp', 'global-parameters', 'version'],
  garpInterval: ['vrrp', 'global-parameters', 'garp', 'interval'],
  garpDelay: ['vrrp', 'global-parameters', 'garp', 'master-delay'],
  garpRepeat: ['vrrp', 'global-parameters', 'garp', 'master-repeat'],
  garpRefresh: ['vrrp', 'global-parameters', 'garp', 'master-refresh'],
  garpRefreshRepeat: ['vrrp', 'global-parameters', 'garp', 'master-refresh-repeat'],
}

export function parseVrrpSettings(tree: unknown): VrrpSettings {
  return readFields(
    tree,
    {
      disabled: false,
      snmpTraps: false,
      startupDelay: '',
      version: '',
      garpInterval: '',
      garpDelay: '',
      garpRepeat: '',
      garpRefresh: '',
      garpRefreshRepeat: '',
    },
    SETTINGS_PATHS,
  )
}

export function vrrpSettingsToOps(before: VrrpSettings, after: VrrpSettings): ConfigOp[] {
  return fieldOps([HA], before, after, SETTINGS_PATHS)
}

// --- what groups and sync groups have in common ---------------------------

export interface VrrpScripts {
  healthPing: string
  healthScript: string
  healthFailureCount: string
  healthInterval: string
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
  scriptMaster: ['transition-script', 'master'],
  scriptBackup: ['transition-script', 'backup'],
  scriptFault: ['transition-script', 'fault'],
  scriptStop: ['transition-script', 'stop'],
}

/** Not in the forms, because only newer versions of VyOS have it. */
interface HealthTimeout {
  hasHealthTimeout: boolean
}

const hasHealthTimeout = (node: unknown) => child(child(node, 'health-check'), 'timeout') !== undefined

/** VyOS warns about an empty health check at every commit. */
const ownNodes = (before?: HealthTimeout) => (before?.hasHealthTimeout ? [] : [['health-check']])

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

export interface VrrpGroupValues extends VrrpScripts {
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

export interface VrrpGroup extends VrrpGroupValues, HealthTimeout {
  name: string
  hasPassword: boolean
}

export const blankVrrpGroup = (): VrrpGroupValues => ({
  ...BLANK_SCRIPTS,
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
    hasHealthTimeout: hasHealthTimeout(node),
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
    ...fieldOps<VrrpGroupValues>(path, old, after, GROUP_PATHS, [['authentication'], ...ownNodes(before)]),
    ...addressOps('address', 'addresses'),
    ...addressOps('excluded-address', 'excludedAddresses'),
  ]
  return orBareNode(ops, !before, path)
}

// --- sync groups ------------------------------------------------------------

export interface VrrpSyncGroupValues extends VrrpScripts {
  members: string[]
}

export interface VrrpSyncGroup extends VrrpSyncGroupValues, HealthTimeout {
  name: string
}

export const blankVrrpSyncGroup = (): VrrpSyncGroupValues => ({ ...BLANK_SCRIPTS, members: [] })

const SYNC_GROUP_PATHS: FieldPaths<VrrpSyncGroupValues> = { ...SCRIPT_PATHS, members: ['member'] }

export function parseVrrpSyncGroups(tree: unknown): VrrpSyncGroup[] {
  return parseNamed(tree, 'sync-group', (name, node) => ({
    ...readFields(node, blankVrrpSyncGroup(), SYNC_GROUP_PATHS),
    name,
    hasHealthTimeout: hasHealthTimeout(node),
  }))
}

export function vrrpSyncGroupToOps(
  name: string,
  before: VrrpSyncGroup | undefined,
  after: VrrpSyncGroupValues,
): ConfigOp[] {
  const path = vrrpSyncGroupPath(name)
  const old = before ?? blankVrrpSyncGroup()
  const ops = fieldOps<VrrpSyncGroupValues>(path, old, after, SYNC_GROUP_PATHS, ownNodes(before))
  return orBareNode(ops, !before, path)
}
