import { fieldOps, type Secret } from './configOps'
import { asString, child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

/** A key that both sides of an OpenVPN tunnel have. VyOS calls it a shared
 * secret, also if it only protects the start of a connection. */
export interface OpenvpnKey {
  name: string
  hasKey: boolean
  version: string
}

export interface OpenvpnKeyValues {
  key: Secret
  version: string
}

export const openvpnKeyPath = (name: string, ...rest: string[]) => ['pki', 'openvpn', 'shared-secret', name, ...rest]

export const parseOpenvpnKeys = (pki: unknown): OpenvpnKey[] =>
  childEntries(child(pki, 'openvpn'), 'shared-secret').map(([name, node]) => ({
    name,
    hasKey: child(node, 'key') !== undefined,
    version: asString(child(node, 'version')) ?? '',
  }))

/** The digits between the BEGIN and END lines, or the whole text without them.
 * A single-line field drops the line breaks of a pasted file. */
const keyBody = (text: string) =>
  (/-----BEGIN OpenVPN Static key V1-----(.*?)-----END/s.exec(text)?.[1] ?? text).replace(/\s/g, '')

export function openvpnKeyError(text: string): string | undefined {
  if (text.trim() && !/^[\da-f]{512}$/i.test(keyBody(text))) {
    return 'This is no OpenVPN static key. Paste the whole file, from BEGIN to END.'
  }
}

export const openvpnKeyOps = (name: string, before: OpenvpnKey | undefined, values: OpenvpnKeyValues): ConfigOp[] =>
  fieldOps<OpenvpnKeyValues>(
    openvpnKeyPath(name),
    { key: undefined, version: before?.version ?? '' },
    { ...values, key: values.key && keyBody(values.key) },
    { key: ['key'], version: ['version'] },
  )
