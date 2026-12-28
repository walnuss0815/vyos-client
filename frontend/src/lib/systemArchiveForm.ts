import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { asArray, asString, child, entriesOf, isRecord } from './configTree'
import type { ConfigOp } from './vyosApi'

export const archivePath = (...rest: string[]) => ['system', 'config-management', 'commit-archive', ...rest]

export const ARCHIVE_PROTOCOLS = ['scp', 'sftp', 'ssh', 'ftp', 'ftps', 'http', 'https', 'tftp', 'git']
export const GIT_TRANSPORTS = ['https', 'http', 'ssh', 'file']

/** Whether locations have a name and settings (T6304). Before that, each was
 * a URL. What the router already has tells it for certain. */
export function hasNamedLocations(system: unknown, version = ''): boolean {
  const locations = locationsOf(system)
  if (locations !== undefined) return isRecord(locations)
  const [, year, month] = /^(\d{4})\.(\d{1,2})\b/.exec(version) ?? []
  return Number(year) * 12 + Number(month) >= 2026 * 12 + 10
}

// --- settings -----------------------------------------------------------------

export interface ArchiveSettings {
  revisions: string
  sourceAddress: string
  vrf: string
}

const SETTINGS_PATHS: FieldPaths<ArchiveSettings> = {
  revisions: ['commit-revisions'],
  sourceAddress: ['commit-archive', 'source-address'],
  vrf: ['commit-archive', 'vrf'],
}

export interface ArchiveConfig extends ArchiveSettings {
  /** VyOS needs revisions to undo a commit without a reboot. */
  needsRevisions: boolean
}

export function parseArchiveSettings(system: unknown): ArchiveConfig {
  const node = child(system, 'config-management')
  return {
    ...readFields(node, { revisions: '', sourceAddress: '', vrf: '' }, SETTINGS_PATHS),
    needsRevisions: asString(child(child(node, 'commit-confirm'), 'action')) === 'reload',
  }
}

export const archiveSettingsToOps = (before: ArchiveSettings, after: ArchiveSettings): ConfigOp[] =>
  fieldOps(['system', 'config-management'], before, after, SETTINGS_PATHS)

// --- locations ----------------------------------------------------------------

export interface ArchiveLocation {
  name: string
  protocol: string
  /** Only for git. */
  transport: string
  server: string
  port: string
  path: string
  username: string
  password: Secret
  isSet: { password: boolean }
}

type LocationFields = Omit<ArchiveLocation, 'name' | 'protocol' | 'isSet'>

const LOCATION_PATHS: FieldPaths<LocationFields> = {
  transport: ['transport'],
  server: ['server'],
  port: ['port'],
  path: ['path'],
  username: ['authentication', 'username'],
  password: ['authentication', 'password'],
}

export const blankLocation = (): ArchiveLocation => ({
  name: '',
  protocol: '',
  transport: '',
  server: '',
  port: '',
  path: '',
  username: '',
  password: undefined,
  isSet: { password: false },
})

export const isLocalRepository = ({ protocol, transport }: Pick<ArchiveLocation, 'protocol' | 'transport'>) =>
  protocol === 'git' && transport === 'file'

/** Whether everybody on the way can read what is sent. */
export const isUnencrypted = ({ protocol, transport }: Pick<ArchiveLocation, 'protocol' | 'transport'>) =>
  ['ftp', 'http', 'tftp'].includes(protocol) || (protocol === 'git' && transport === 'http')

const locationsOf = (system: unknown) =>
  child(child(child(system, 'config-management'), 'commit-archive'), 'location')

export function parseLocations(system: unknown): ArchiveLocation[] {
  return entriesOf(locationsOf(system)).map(([name, node]) => {
    const [protocol = '', settings] = entriesOf(node)[0] ?? []
    return {
      ...readFields<LocationFields>(settings, blankLocation(), LOCATION_PATHS),
      name,
      protocol,
      isSet: { password: child(child(settings, 'authentication'), 'password') !== undefined },
    }
  })
}

/** Without the options that VyOS refuses for its protocol. */
function usable(location: ArchiveLocation): ArchiveLocation {
  const { protocol, transport } = location
  const none = { username: '', password: null }
  if (isLocalRepository(location)) return { ...location, server: '', port: '', ...none }
  return { ...location, transport: protocol === 'git' ? transport : '', ...(protocol === 'tftp' ? none : {}) }
}

export function locationToOps(before: ArchiveLocation | undefined, after: ArchiveLocation): ConfigOp[] {
  const path = archivePath('location', after.name.trim())
  const { protocol } = after
  const same = before?.protocol === protocol
  const old = same ? before : blankLocation()
  // Without a password, the node of both is empty as soon as the name is.
  const secret = (value: Secret) => (old.isSet.password ? value : (value ?? null))
  const now = usable(after)
  return [
    ...(before && !same ? [{ op: 'delete', path: [...path, before.protocol] } satisfies ConfigOp] : []),
    ...fieldOps<LocationFields>(
      [...path, protocol],
      { ...old, password: secret(old.password) },
      { ...now, password: secret(now.password) },
      LOCATION_PATHS,
      [['authentication']],
    ),
  ]
}

/** The address of a location, without its user and password. */
export function locationAddress({ protocol, transport, server, port, path }: ArchiveLocation): string {
  const scheme = protocol === 'git' ? `git+${transport || 'https'}` : protocol
  const host = server.includes(':') ? `[${server}]` : server
  return `${scheme}://${host}${port && `:${port}`}${path && !path.startsWith('/') ? '/' : ''}${path}`
}

/** The URL for the versions of VyOS that have no names for locations. */
export function locationUrl(location: ArchiveLocation): string {
  const fields = usable({ ...location, server: location.server.trim(), port: location.port.trim() })
  // Everything that VyOS's check of URLs or its quotes don't allow.
  const encode = (text: string) =>
    encodeURIComponent(text).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  const path = fields.path.trim().split('/').map(encode).join('/')
  const login = [encode(fields.username.trim()), ...(fields.password ? [encode(fields.password)] : [])].join(':')
  return locationAddress({ ...fields, path }).replace('://', () => (login ? `://${login}@` : '://'))
}

/** The locations on an older version. A user name and password are masked. */
export function parseLocationUrls(system: unknown): string[] {
  const locations = locationsOf(system)
  return isRecord(locations) ? [] : asArray(locations)
}

export const countLocations = (system: unknown) => parseLocations(system).length + parseLocationUrls(system).length

/** `queued` are the real values of what is queued, by their masked form. */
export function locationUrlsToOps(
  before: string[],
  after: { kept: string[]; added: ArchiveLocation[] },
  queued: Map<string, string>,
): ConfigOp[] {
  const path = archivePath('location')
  return [
    ...before
      .filter((url) => !after.kept.includes(url))
      .map((url): ConfigOp => ({ op: 'delete', path, value: queued.get(url) ?? url })),
    ...after.added.map((location): ConfigOp => ({ op: 'set', path, value: locationUrl(location), additive: true })),
  ]
}
