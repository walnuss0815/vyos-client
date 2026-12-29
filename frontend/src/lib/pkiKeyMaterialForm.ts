import { fieldOps, type Secret } from './configOps'
import { pemBody, pemError, storedPrivateKey, type PrivateKeyValues } from './pem'
import { pkiDHPath, pkiKeyPairPath, pkiOpensshPath } from './pkiParse'
import type { PKIDHParams, PKIKeyPair, PKIOpensshKey } from './pkiTypes'
import type { ConfigOp } from './vyosApi'

export interface PKIKeyPairFormValues extends PrivateKeyValues {
  /** Not a secret, but masked like one, see pkiTypes.ts. */
  publicKey: Secret
}

export function blankKeyPairFormValues(): PKIKeyPairFormValues {
  return { publicKey: undefined, privateKey: undefined, passwordProtected: false }
}

export function keyPairToFormValues(keyPair: PKIKeyPair): PKIKeyPairFormValues {
  return { ...blankKeyPairFormValues(), passwordProtected: keyPair.passwordProtected }
}

export function keyPairFormToOps(
  name: string,
  before: PKIKeyPair | undefined,
  values: PKIKeyPairFormValues,
): ConfigOp[] {
  const base = pkiKeyPairPath(name)
  const ops = fieldOps<PKIKeyPairFormValues>(
    base,
    before ? keyPairToFormValues(before) : blankKeyPairFormValues(),
    { publicKey: values.publicKey && pemBody(values.publicKey, 'publicKey'), ...storedPrivateKey(values) },
    {
      publicKey: ['public', 'key'],
      privateKey: ['private', 'key'],
      passwordProtected: ['private', 'password-protected'],
    },
    [['public'], ['private']],
  )
  // VyOS accepts a key pair without any options.
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}

/** Takes a public key apart: a line such as "ssh-rsa AAAA... name", or only the
 * key itself. */
function opensshPublicKey(text: string) {
  const words = text.trim().split(/\s+/)
  return words[0].startsWith('AAAA') ? { type: 'ssh-rsa', key: words.join('') } : { type: words[0], key: words[1] ?? '' }
}

export function opensshPublicKeyError(text: Secret): string | undefined {
  if (!text?.trim()) return
  if (text.includes('PRIVATE KEY')) return 'This is a private key. It belongs into the field below.'
  const { type, key } = opensshPublicKey(text)
  if (/^(ssh|ecdsa|sk)-/.test(type) && type !== 'ssh-rsa') {
    return `VyOS only accepts keys of the type ssh-rsa here, not ${type}.`
  }
  // The key starts with its type too: "ssh-rsa" with its length in front.
  if (type !== 'ssh-rsa' || !/^AAAAB3NzaC1yc2E[A-Za-z0-9+/]+={0,2}$/.test(key)) {
    return 'Paste the whole line of the .pub file, which starts with ssh-rsa.'
  }
}

export function opensshPrivateKeyError({ privateKey }: PrivateKeyValues): string | undefined {
  return privateKey ? pemError(privateKey, 'opensshKey') : undefined
}

export function opensshFormToOps(
  name: string,
  before: PKIOpensshKey | undefined,
  values: PKIKeyPairFormValues,
): ConfigOp[] {
  const base = pkiOpensshPath(name)
  const { publicKey } = values
  const type = before?.type ?? ''
  const stored = publicKey ? opensshPublicKey(publicKey) : { key: publicKey, type: publicKey === null ? '' : type }
  const ops = fieldOps<PKIKeyPairFormValues & { type: string }>(
    base,
    { ...(before ? keyPairToFormValues(before) : blankKeyPairFormValues()), type },
    { publicKey: stored.key, type: stored.type, ...storedPrivateKey(values, 'opensshKey') },
    {
      type: ['public', 'type'],
      publicKey: ['public', 'key'],
      privateKey: ['private', 'key'],
      passwordProtected: ['private', 'password-protected'],
    },
    [['public'], ['private']],
  )
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}

export function dhFormToOps(name: string, before: PKIDHParams | undefined, parameters: string): ConfigOp[] {
  return fieldOps(
    pkiDHPath(name),
    { parameters: pemBody(before?.parameters ?? '', 'dh') },
    { parameters: pemBody(parameters, 'dh') },
    { parameters: ['parameters'] },
  )
}
