import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child, childEntries, isFlagPresent } from './configTree'
import type { ConfigOp } from './vyosApi'

export const SNMP_ACCESS_MODES = ['ro', 'rw']
export const SNMP_PROTOCOLS = ['udp', 'tcp']

/** Parts of the tree that are off because they can be very large. */
export const SNMP_OIDS = ['ip-forward', 'ip-route-table', 'ip-net-to-media-table', 'ip-net-to-physical-phys-address']
export const SNMP_INTERFACE_TYPES = [
  ...['br', 'bond', 'dum', 'eth', 'gnv', 'macsec', 'peth', 'sstpc'],
  ...['tun', 'veth', 'vti', 'vtun', 'vxlan', 'wg', 'wlan', 'wwan'],
]

export const snmpPath = (...rest: string[]) => ['service', 'snmp', ...rest]

// --- settings of all versions, and v1/v2c

interface SnmpListenAddress {
  address: string
  port: string
}

interface SnmpTrapTarget {
  address: string
  community: Secret
  hasCommunity: boolean
  port: string
}

/** A program whose output SNMP offers as a value. */
interface SnmpScript {
  name: string
  script: string
}

export interface SnmpValues {
  contact: string
  location: string
  description: string
  protocol: string
  listenAddresses: SnmpListenAddress[]
  trapSource: string
  trapTargets: SnmpTrapTarget[]
  vrf: string
  enabledOids: string[]
  interfaceTypes: string[]
  maxInterfaces: string
  smuxPeers: string[]
  scripts: SnmpScript[]
  /** Of version 3. */
  engineId: string
}

export interface SnmpCommunityValues {
  authorization: string
  clients: string[]
  networks: string[]
}

export interface SnmpCommunity extends SnmpCommunityValues {
  /** Works like a password. */
  name: string
}

export interface SnmpConfig extends SnmpValues {
  enabled: boolean
  communities: SnmpCommunity[]
}

const BLANK: SnmpValues = {
  contact: '',
  location: '',
  description: '',
  protocol: '',
  listenAddresses: [],
  trapSource: '',
  trapTargets: [],
  vrf: '',
  enabledOids: [],
  interfaceTypes: [],
  maxInterfaces: '',
  smuxPeers: [],
  scripts: [],
  engineId: '',
}

const PATHS: FieldPaths<SnmpValues> = {
  contact: ['contact'],
  location: ['location'],
  description: ['description'],
  protocol: ['protocol'],
  trapSource: ['trap-source'],
  vrf: ['vrf'],
  enabledOids: ['oid-enable'],
  interfaceTypes: ['mib', 'interface'],
  maxInterfaces: ['mib', 'interface-max'],
  smuxPeers: ['smux-peer'],
  engineId: ['v3', 'engineid'],
}

const SCRIPT = { id: 'name' as const, blank: { script: '' }, fields: { script: ['script'] } }
const scriptsPath = ['script-extensions', 'extension-name']

const LISTEN_ADDRESS = { id: 'address' as const, blank: { port: '' }, fields: { port: ['port'] } }

export const BLANK_SNMP_COMMUNITY: SnmpCommunityValues = { authorization: '', clients: [], networks: [] }

const COMMUNITY_PATHS: FieldPaths<SnmpCommunityValues> = {
  authorization: ['authorization'],
  clients: ['client'],
  networks: ['network'],
}

export const snmpCommunityPath = (name: string) => snmpPath('community', name)
export const snmpTrapTargetPath = (address: string) => snmpPath('trap-target', address)

export function parseSnmpCommunities(snmp: unknown): SnmpCommunity[] {
  return readEntries<SnmpCommunity, 'name'>(child(snmp, 'community'), {
    id: 'name',
    blank: BLANK_SNMP_COMMUNITY,
    fields: COMMUNITY_PATHS,
  })
}

export function parseSnmp(node: unknown): SnmpConfig {
  return {
    ...readFields(node, BLANK, PATHS),
    enabled: node !== undefined,
    communities: parseSnmpCommunities(node),
    listenAddresses: readEntries<SnmpListenAddress, 'address'>(child(node, 'listen-address'), LISTEN_ADDRESS),
    scripts: readEntries<SnmpScript, 'name'>(scriptsPath.reduce(child, node), SCRIPT),
    trapTargets: childEntries(node, 'trap-target').map(([address, target]) => ({
      ...readFields(target, { port: '' }, { port: ['port'] }),
      address,
      community: undefined,
      hasCommunity: isFlagPresent(target, 'community'),
    })),
  }
}

export function snmpToOps(before: SnmpValues, after: SnmpValues): ConfigOp[] {
  const target = ({ address, community, port }: SnmpTrapTarget) => ({ address, community, port })
  return [
    ...fieldOps(snmpPath(), before, after, PATHS),
    ...entryOps<SnmpListenAddress, 'address'>({
      path: snmpPath('listen-address'),
      before: before.listenAddresses,
      after: after.listenAddresses,
      ...LISTEN_ADDRESS,
    }),
    ...entryOps<Omit<SnmpTrapTarget, 'hasCommunity'>, 'address'>({
      path: snmpPath('trap-target'),
      id: 'address',
      before: before.trapTargets.map(target),
      after: after.trapTargets.map(target),
      blank: { community: undefined, port: '' },
      fields: { community: ['community'], port: ['port'] },
    }),
    ...entryOps<SnmpScript, 'name'>({
      path: snmpPath(...scriptsPath),
      before: before.scripts,
      after: after.scripts,
      ...SCRIPT,
    }),
  ]
}

/** `before` is undefined for a new community. */
export function snmpCommunityToOps(
  name: string,
  before: SnmpCommunityValues | undefined,
  after: SnmpCommunityValues,
): ConfigOp[] {
  const path = snmpCommunityPath(name)
  const ops = fieldOps(path, before ?? BLANK_SNMP_COMMUNITY, after, COMMUNITY_PATHS)
  return before ? ops : [{ op: 'set', path }, ...ops]
}

// --- v3

export const SNMP_SECURITY_LEVELS = ['noauth', 'auth', 'priv']
export const SNMP_AUTH_TYPES = ['md5', 'sha']
export const SNMP_PRIVACY_TYPES = ['des', 'aes']
export const SNMP_TRAP_TYPES = ['inform', 'trap']

const v3Path = (...rest: string[]) => snmpPath('v3', ...rest)

export const snmpEngineIdPath = () => v3Path('engineid')
export const snmpViewPath = (name: string) => v3Path('view', name)
export const snmpGroupPath = (name: string) => v3Path('group', name)
export const snmpUserPath = (name: string) => v3Path('user', name)
export const snmpV3TrapTargetPath = (address: string) => v3Path('trap-target', address)

export interface SnmpEngineId {
  engineId: string
}

export function parseSnmpEngineId(snmp: unknown): SnmpEngineId {
  return readFields(child(snmp, 'v3'), { engineId: '' }, { engineId: ['engineid'] })
}

export function snmpEngineIdToOps(before: SnmpEngineId, after: SnmpEngineId): ConfigOp[] {
  return fieldOps(v3Path(), before, after, { engineId: ['engineid'] })
}

export function engineIdError(input: string) {
  const value = input.trim()
  if (value && !/^([0-9a-f]{2}){1,18}$/.test(value))
    return 'Enter an even number of digits from 0 to 9 and a to f, at most 36.'
}

/** In the format of the SNMP daemon for random IDs. */
export function randomEngineId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return `80001f8880${[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

export interface SnmpViewOid {
  oid: string
  exclude: string[]
  mask: string
}

export interface SnmpView {
  name: string
  oids: SnmpViewOid[]
}

const VIEW_OID = {
  id: 'oid' as const,
  blank: { exclude: [], mask: '' },
  fields: { exclude: ['exclude'], mask: ['mask'] },
}

export const blankSnmpViewOid = (): SnmpViewOid => ({ oid: '', ...VIEW_OID.blank })

export function parseSnmpViews(snmp: unknown): SnmpView[] {
  return childEntries(child(snmp, 'v3'), 'view').map(([name, view]) => ({
    name,
    oids: readEntries<SnmpViewOid, 'oid'>(child(view, 'oid'), VIEW_OID),
  }))
}

export function snmpViewToOps(name: string, before: SnmpViewOid[], after: SnmpViewOid[]): ConfigOp[] {
  return entryOps<SnmpViewOid, 'oid'>({ path: [...snmpViewPath(name), 'oid'], before, after, ...VIEW_OID })
}

export interface SnmpGroupValues {
  mode: string
  securityLevel: string
  view: string
}

export interface SnmpGroup extends SnmpGroupValues {
  name: string
}

export const BLANK_SNMP_GROUP: SnmpGroupValues = { mode: '', securityLevel: '', view: '' }

const GROUP_PATHS: FieldPaths<SnmpGroupValues> = { mode: ['mode'], securityLevel: ['seclevel'], view: ['view'] }

export function parseSnmpGroups(snmp: unknown): SnmpGroup[] {
  return readEntries<SnmpGroup, 'name'>(child(child(snmp, 'v3'), 'group'), {
    id: 'name',
    blank: BLANK_SNMP_GROUP,
    fields: GROUP_PATHS,
  })
}

export function snmpGroupToOps(name: string, before: SnmpGroupValues | undefined, after: SnmpGroupValues): ConfigOp[] {
  return fieldOps(snmpGroupPath(name), before ?? BLANK_SNMP_GROUP, after, GROUP_PATHS)
}

/** The two passwords of a user or a trap target. */
export interface SnmpKeyValues {
  authPassword: Secret
  authType: string
  privacyPassword: Secret
  privacyType: string
}

/** What is known about the passwords that are set already. */
export interface SnmpKeyState {
  hasAuthPassword: boolean
  hasPrivacyPassword: boolean
  /** Whether VyOS only has a hash of it. That is made from the password, the
   * type of authentication and the engine ID, and only fits those. */
  isAuthHashed: boolean
  isPrivacyHashed: boolean
}

const BLANK_KEYS: SnmpKeyValues = { authPassword: undefined, authType: '', privacyPassword: undefined, privacyType: '' }

const KEY_PATHS: FieldPaths<SnmpKeyValues> = {
  authPassword: ['auth', 'plaintext-password'],
  authType: ['auth', 'type'],
  privacyPassword: ['privacy', 'plaintext-password'],
  privacyType: ['privacy', 'type'],
}

function parseKeyState(node: unknown): SnmpKeyState {
  const [auth, privacy] = [child(node, 'auth'), child(node, 'privacy')]
  const isAuthHashed = isFlagPresent(auth, 'encrypted-password')
  const isPrivacyHashed = isFlagPresent(privacy, 'encrypted-password')
  return {
    isAuthHashed,
    isPrivacyHashed,
    hasAuthPassword: isAuthHashed || isFlagPresent(auth, 'plaintext-password'),
    hasPrivacyPassword: isPrivacyHashed || isFlagPresent(privacy, 'plaintext-password'),
  }
}

/** VyOS rejects a trap target with both a new password and an old hash. */
function oldHashOps(path: string[], before: SnmpKeyState | undefined, after: SnmpKeyValues): ConfigOp[] {
  const ops: ConfigOp[] = []
  if (before?.isAuthHashed && after.authPassword)
    ops.push({ op: 'delete', path: [...path, 'auth', 'encrypted-password'] })
  if (before?.isPrivacyHashed && after.privacyPassword) {
    ops.push({ op: 'delete', path: [...path, 'privacy', 'encrypted-password'] })
  }
  return ops
}

export interface SnmpUserValues extends SnmpKeyValues {
  group: string
  mode: string
}

export interface SnmpUser extends SnmpUserValues, SnmpKeyState {
  name: string
}

export const BLANK_SNMP_USER: SnmpUserValues = { ...BLANK_KEYS, group: '', mode: '' }

const USER_PATHS: FieldPaths<SnmpUserValues> = { ...KEY_PATHS, group: ['group'], mode: ['mode'] }

export function parseSnmpUsers(snmp: unknown): SnmpUser[] {
  return childEntries(child(snmp, 'v3'), 'user').map(([name, user]) => ({
    ...readFields(user, BLANK_SNMP_USER, USER_PATHS),
    ...parseKeyState(user),
    name,
  }))
}

export function snmpUserToOps(name: string, before: SnmpUser | undefined, after: SnmpUserValues): ConfigOp[] {
  const path = snmpUserPath(name)
  return [...oldHashOps(path, before, after), ...fieldOps(path, before ?? BLANK_SNMP_USER, after, USER_PATHS)]
}

export interface SnmpV3TrapTargetValues extends SnmpKeyValues {
  user: string
  type: string
  protocol: string
  port: string
}

export interface SnmpV3TrapTarget extends SnmpV3TrapTargetValues, SnmpKeyState {
  /** Its address. */
  name: string
}

export const BLANK_SNMP_V3_TRAP_TARGET: SnmpV3TrapTargetValues = {
  ...BLANK_KEYS,
  user: '',
  type: '',
  protocol: '',
  port: '',
}

const TRAP_TARGET_PATHS: FieldPaths<SnmpV3TrapTargetValues> = {
  ...KEY_PATHS,
  user: ['user'],
  type: ['type'],
  protocol: ['protocol'],
  port: ['port'],
}

export function parseSnmpV3TrapTargets(snmp: unknown): SnmpV3TrapTarget[] {
  return childEntries(child(snmp, 'v3'), 'trap-target').map(([name, target]) => ({
    ...readFields(target, BLANK_SNMP_V3_TRAP_TARGET, TRAP_TARGET_PATHS),
    ...parseKeyState(target),
    name,
  }))
}

export function snmpV3TrapTargetToOps(
  address: string,
  before: SnmpV3TrapTarget | undefined,
  after: SnmpV3TrapTargetValues,
): ConfigOp[] {
  const path = snmpV3TrapTargetPath(address)
  return [
    ...oldHashOps(path, before, after),
    ...fieldOps(path, before ?? BLANK_SNMP_V3_TRAP_TARGET, after, TRAP_TARGET_PATHS),
  ]
}
