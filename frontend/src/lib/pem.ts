import type { Secret } from './configOps'

/** What a PEM file can contain, and the text after BEGIN that marks it. */
const KINDS = {
  certificate: { name: 'a certificate', label: /^CERTIFICATE$/ },
  privateKey: { name: 'a private key', label: /PRIVATE KEY$/ },
  publicKey: { name: 'a public key', label: /PUBLIC KEY$/ },
  crl: { name: 'a revocation list', label: /^X509 CRL$/ },
  opensshKey: { name: 'a private key in the format of OpenSSH', label: /^OPENSSH PRIVATE KEY$/ },
  dh: { name: 'DH parameters', label: /^DH PARAMETERS$/ },
}
export type PemKind = keyof typeof KINDS

// VyOS adds the BEGIN line itself, and only tries these.
const READABLE_KEYS = ['PRIVATE KEY', 'EC PRIVATE KEY', 'ENCRYPTED PRIVATE KEY', 'PUBLIC KEY']

function blocksOf(text: string) {
  return [...text.matchAll(/-----BEGIN ([^-]+)-----(.*?)-----END \1-----/gs)].map(([, label, body]) => ({ label, body }))
}

/** The base64 text between the BEGIN and END lines, which is what VyOS
 * stores, or the whole text if it has no such lines. A single-line field
 * turns line breaks into spaces or drops them, both is fine. */
export function pemBody(text: string, kind: PemKind): string {
  const block = blocksOf(text).find(({ label }) => KINDS[kind].label.test(label))
  return (block?.body ?? text).replace(/\s/g, '')
}

/** What is wrong with a pasted PEM text, if anything. */
export function pemError(text: string, kind: PemKind): string | undefined {
  if (text.trim() === '') return
  const { name, label } = KINDS[kind]
  const blocks = blocksOf(text)
  const matching = blocks.filter((block) => label.test(block.label))
  if (blocks.length > 0 && matching.length === 0) return `This is not ${name}: it starts with BEGIN ${blocks[0].label}.`
  if (matching.length > 1) return `Paste only one of them, this has ${matching.length}.`
  const isPemKey = kind === 'privateKey' || kind === 'publicKey'
  if (matching.length === 1 && isPemKey && !READABLE_KEYS.includes(matching[0].label)) {
    const how = kind === 'privateKey' ? 'to PKCS#8, for example with "openssl pkcs8 -topk8 -nocrypt"' : 'to BEGIN PUBLIC KEY'
    return `VyOS can't read a key that starts with BEGIN ${matching[0].label}. Convert it ${how}.`
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(pemBody(text, kind))) return 'This is incomplete or not in PEM format.'
}

/** A PEM file, from what VyOS stores. */
const pemFile = (label: string, body: string) =>
  [`-----BEGIN ${label}-----`, ...(body.match(/.{1,64}/g) ?? []), `-----END ${label}-----`, ''].join('\n')
export const publicKeyFile = (body: string) => pemFile('PUBLIC KEY', body)
export const certificateFile = (body: string) => pemFile('CERTIFICATE', body)

export interface PrivateKeyValues {
  privateKey: Secret
  passwordProtected: boolean
}

export function privateKeyError({ privateKey, passwordProtected }: PrivateKeyValues): string | undefined {
  if (!privateKey) return
  const error = pemError(privateKey, 'privateKey')
  if (error) return error
  if (!passwordProtected && privateKey.includes('BEGIN ENCRYPTED')) {
    return 'This key is protected with a password. Tick the box below.'
  }
}

/** The values as VyOS stores them. */
export function storedPrivateKey(
  { privateKey, passwordProtected }: PrivateKeyValues,
  kind: PemKind = 'privateKey',
): PrivateKeyValues {
  return {
    privateKey: privateKey && pemBody(privateKey, kind),
    passwordProtected: passwordProtected && privateKey !== null,
  }
}
