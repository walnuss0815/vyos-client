import type {
  StaticHostMapping,
  SyslogFacilityRule,
  SyslogRemoteHost,
  SystemGeneralSettings,
  SystemUser,
  SystemUserPublicKey,
} from './systemTypes'
import { isRecord, asString, asStringArray, child, isFlagPresent } from './configTree'

// --- general settings --------------------------------------------------

export function parseGeneralSettings(system: unknown): SystemGeneralSettings {
  const configManagement = child(system, 'config-management')
  return {
    hostName: asString(child(system, 'host-name')),
    domainName: asString(child(system, 'domain-name')),
    domainSearch: asStringArray(child(system, 'domain-search')),
    nameServers: asStringArray(child(system, 'name-server')),
    timeZone: asString(child(system, 'time-zone')),
    undoAction: asString(child(child(configManagement, 'commit-confirm'), 'action')),
    commitRevisions: asString(child(configManagement, 'commit-revisions')),
  }
}

export function parseStaticHostMappings(system: unknown): StaticHostMapping[] {
  const root = child(child(system, 'static-host-mapping'), 'host-name')
  if (!isRecord(root)) return []
  return Object.entries(root)
    .map(([hostName, raw]) => ({
      hostName,
      addresses: asStringArray(child(raw, 'inet')),
      aliases: asStringArray(child(raw, 'alias')),
    }))
    .sort((a, b) => a.hostName.localeCompare(b.hostName))
}

// --- users -----------------------------------------------------------

function parsePublicKey(identifier: string, raw: unknown): SystemUserPublicKey {
  return {
    identifier,
    type: asString(child(raw, 'type')),
    options: asString(child(raw, 'options')),
    hasKey: child(raw, 'key') !== undefined,
  }
}

function parseUser(username: string, raw: unknown): SystemUser {
  const authRoot = child(raw, 'authentication')
  const publicKeysRoot = child(authRoot, 'public-keys')
  const publicKeys = isRecord(publicKeysRoot)
    ? Object.entries(publicKeysRoot)
        .map(([identifier, keyRaw]) => parsePublicKey(identifier, keyRaw))
        .sort((a, b) => a.identifier.localeCompare(b.identifier))
    : []

  return {
    username,
    fullName: asString(child(raw, 'full-name')),
    disabled: isFlagPresent(raw, 'disable'),
    hasPassword: child(authRoot, 'encrypted-password') !== undefined,
    hasPlaintextPassword: child(authRoot, 'plaintext-password') !== undefined,
    publicKeys,
  }
}

export function parseUsers(system: unknown): SystemUser[] {
  const root = child(child(system, 'login'), 'user')
  if (!isRecord(root)) return []
  return Object.entries(root)
    .map(([username, raw]) => parseUser(username, raw))
    .sort((a, b) => a.username.localeCompare(b.username))
}

// --- syslog ------------------------------------------------------------

function parseFacilityRules(root: unknown): SyslogFacilityRule[] {
  const facilityRoot = child(root, 'facility')
  if (!isRecord(facilityRoot)) return []
  return Object.entries(facilityRoot)
    .map(([facility, raw]) => ({ facility, level: asString(child(raw, 'level')) }))
    .sort((a, b) => a.facility.localeCompare(b.facility))
}

function parseRemoteHost(address: string, raw: unknown): SyslogRemoteHost {
  return {
    address,
    facilities: parseFacilityRules(raw),
    protocol: asString(child(raw, 'protocol')),
    port: asString(child(raw, 'port')),
  }
}

export function parseSyslogLocal(system: unknown): SyslogFacilityRule[] {
  return parseFacilityRules(child(child(system, 'syslog'), 'local'))
}

export function parseSyslogRemote(system: unknown): SyslogRemoteHost[] {
  const root = child(child(system, 'syslog'), 'remote')
  if (!isRecord(root)) return []
  return Object.entries(root)
    .map(([address, raw]) => parseRemoteHost(address, raw))
    .sort((a, b) => a.address.localeCompare(b.address))
}

// --- path builders -----------------------------------------------------

export function systemPath(...rest: string[]): string[] {
  return ['system', ...rest]
}

export function staticHostMappingPath(hostName: string, ...rest: string[]): string[] {
  return systemPath('static-host-mapping', 'host-name', hostName, ...rest)
}

export function userPath(username: string, ...rest: string[]): string[] {
  return systemPath('login', 'user', username, ...rest)
}

export function syslogLocalPath(...rest: string[]): string[] {
  return systemPath('syslog', 'local', ...rest)
}

export function syslogRemotePath(address: string, ...rest: string[]): string[] {
  return systemPath('syslog', 'remote', address, ...rest)
}
