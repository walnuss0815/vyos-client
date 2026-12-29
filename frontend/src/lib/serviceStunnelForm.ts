import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child, childEntries } from './configTree'
import { quotesError } from './fieldChecks'
import { keptEntries } from './formFields'
import type { Queued } from './queuedRows'
import type { ConfigOp } from './vyosApi'

/** A server takes TLS off, a client puts it on. */
export type StunnelMode = 'server' | 'client'

export interface StunnelKey {
  name: string
  /** What the other side calls itself. */
  id: string
  secret: Secret
  isSet: { secret: boolean }
}

interface StunnelFields {
  listenAddress: string
  listenPort: string
  connectAddress: string
  connectPort: string
  protocol: string
  certificate: string
  cas: string[]
  // Only for clients:
  authentication: string
  username: Secret
  password: Secret
  domain: string
  hostAddress: string
  hostPort: string
}

export interface StunnelEntry extends StunnelFields {
  name: string
  keys: StunnelKey[]
  isSet: { username: boolean; password: boolean }
}

const BLANK: StunnelFields = {
  listenAddress: '',
  listenPort: '',
  connectAddress: '',
  connectPort: '',
  protocol: '',
  certificate: '',
  cas: [],
  authentication: '',
  username: undefined,
  password: undefined,
  domain: '',
  hostAddress: '',
  hostPort: '',
}

const PATHS: FieldPaths<StunnelFields> = {
  listenAddress: ['listen', 'address'],
  listenPort: ['listen', 'port'],
  connectAddress: ['connect', 'address'],
  connectPort: ['connect', 'port'],
  protocol: ['protocol'],
  certificate: ['ssl', 'certificate'],
  cas: ['ssl', 'ca-certificate'],
  authentication: ['options', 'authentication'],
  username: ['options', 'username'],
  password: ['options', 'password'],
  domain: ['options', 'domain'],
  hostAddress: ['options', 'host', 'address'],
  hostPort: ['options', 'host', 'port'],
}

/** VyOS rejects these when they are empty. */
const NODES = [['connect'], ['options'], ['options', 'host'], ['ssl']]

const KEY = {
  id: 'name' as const,
  blank: { id: '', secret: undefined, isSet: { secret: false } },
  fields: { id: ['id'], secret: ['secret'] },
}

export const stunnelPath = (...rest: string[]) => ['service', 'stunnel', ...rest]

export const newStunnelKey = (): StunnelKey => ({ name: '', ...KEY.blank })

export const blankStunnelEntry = (): StunnelEntry => ({
  name: '',
  ...BLANK,
  keys: [],
  isSet: { username: false, password: false },
})

/** `node` is `service stunnel`. */
export const parseStunnelEntries = (node: unknown, mode: StunnelMode): StunnelEntry[] =>
  childEntries(node, mode).map(([name, entry]) => {
    const keys = child(entry, 'psk')
    const options = child(entry, 'options')
    return {
      name,
      ...readFields(entry, BLANK, PATHS),
      keys: readEntries<StunnelKey, 'name'>(keys, KEY).map((key) => ({
        ...key,
        isSet: { secret: child(child(keys, key.name), 'secret') !== undefined },
      })),
      isSet: {
        username: child(options, 'username') !== undefined,
        password: child(options, 'password') !== undefined,
      },
    }
  })

/** What the protocols of a client can log in with. The others have no options. */
export const STUNNEL_LOGINS: Record<string, string[]> = { connect: ['basic', 'ntlm'], smtp: ['plain', 'login'] }

/** Without what VyOS rejects together with the protocol. */
function withoutUnusable(mode: StunnelMode, values: StunnelEntry): StunnelEntry {
  const usable = { ...values }
  if (!needsTarget(mode, values)) Object.assign(usable, { connectAddress: '', connectPort: '' })
  if (values.protocol !== 'connect') Object.assign(usable, { domain: '', hostAddress: '', hostPort: '' })
  const logins = STUNNEL_LOGINS[values.protocol]
  if (!logins?.includes(values.authentication)) usable.authentication = ''
  if (!logins) Object.assign(usable, { username: null, password: null })
  return usable
}

/** A server for SOCKS has no fixed target: each connection names its own. */
export const needsTarget = (mode: StunnelMode, { protocol }: Pick<StunnelEntry, 'protocol'>) =>
  !(mode === 'server' && protocol === 'socks')

export function stunnelEntryToOps(mode: StunnelMode, before: StunnelEntry | undefined, after: StunnelEntry): ConfigOp[] {
  const path = stunnelPath(mode, after.name.trim())
  const old = before ?? blankStunnelEntry()
  // Without a login on the router, the node of the options is empty as soon as the
  // other fields are.
  const known = (values: StunnelEntry) => ({
    ...values,
    username: old.isSet.username ? values.username : (values.username ?? null),
    password: old.isSet.password ? values.password : (values.password ?? null),
  })
  return [
    ...fieldOps<StunnelFields>(path, known(old), known(withoutUnusable(mode, after)), PATHS, NODES),
    ...entryOps<StunnelKey, 'name'>({ path: [...path, 'psk'], before: old.keys, after: after.keys, ...KEY }),
  ]
}

/** Whether a server only lets in who has a key. With a certificate, it also
 * accepts connections without one. */
export const needsKey = ({ keys, certificate }: Pick<StunnelEntry, 'keys' | 'certificate'>) =>
  keys.length > 0 && !certificate.trim()

const joined = (address: string, port: string) =>
  `${address.includes(':') ? `[${address}]` : address}${port && `:${port}`}`

export const describeListen = ({ listenAddress, listenPort }: StunnelEntry) =>
  listenAddress ? joined(listenAddress, listenPort) : `port ${listenPort}`

export function describeTarget({ protocol, connectAddress, connectPort, hostAddress, hostPort }: StunnelEntry) {
  if (!connectPort) return protocol === 'socks' ? 'as the client asks' : ''
  const target = joined(connectAddress || 'this router', connectPort)
  return hostAddress ? `${joined(hostAddress, hostPort)} through ${target}` : target
}

// --- checks ------------------------------------------------------------------------

/** The other entry that already listens on the same port. */
export function listensOnSamePort(entry: StunnelEntry, others: Queued<StunnelEntry>[]): StunnelEntry | undefined {
  const address = entry.listenAddress.trim()
  return keptEntries(others).find(
    (other) =>
      other.listenPort === entry.listenPort.trim() &&
      (!address || !other.listenAddress || other.listenAddress === address),
  )
}

export function stunnelNameError(name: string): string | undefined {
  if (/[\s/\]['"]/.test(name)) return "Can't contain spaces, quotes, / or brackets."
}

export function keyIdError(input: string): string | undefined {
  return input.includes(':') ? "Can't contain a colon." : quotesError(input)
}

export function keySecretError(input: Secret): string | undefined {
  if (input && !/^([0-9a-f]{2}){16,}$/i.test(input.trim())) {
    return 'Enter an even number of digits from 0 to 9 and a to f, at least 32.'
  }
}

// --- settings ------------------------------------------------------------------------

export const STUNNEL_LOG_LEVELS = ['emerg', 'alert', 'crit', 'err', 'warning', 'notice', 'info', 'debug']

export interface StunnelSettings {
  logLevel: string
}

export const parseStunnelSettings = (node: unknown): StunnelSettings =>
  readFields(node, { logLevel: '' }, { logLevel: ['log', 'level'] })

export const stunnelSettingsToOps = (before: StunnelSettings, after: StunnelSettings) =>
  fieldOps(stunnelPath(), before, after, { logLevel: ['log', 'level'] }, [['log']])
