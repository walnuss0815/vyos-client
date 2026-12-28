export interface KeyPair {
  privateKey: string
  publicKey: string
}

// What comes before the 32 bytes of an X25519 key in the format that browsers read.
const PKCS8_START = [0x30, 0x2e, 2, 1, 0, 0x30, 5, 6, 3, 0x2b, 0x65, 0x6e, 4, 0x22, 4, 0x20]

const toBytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
const fromJwk = (text = '') => `${text.replaceAll('-', '+').replaceAll('_', '/')}=`

/** Creates the keys in the browser. Fails if it can't, because it is old or
 * the page wasn't opened with HTTPS. */
export async function createKeyPair(): Promise<KeyPair> {
  const keys = (await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair
  const { d, x } = await crypto.subtle.exportKey('jwk', keys.privateKey)
  return { privateKey: fromJwk(d), publicKey: fromJwk(x) }
}

/** The public key that belongs to a private one. */
export async function publicKeyOf(privateKey: string): Promise<string> {
  const bytes = Uint8Array.from([...PKCS8_START, ...toBytes(privateKey)])
  const key = await crypto.subtle.importKey('pkcs8', bytes, { name: 'X25519' }, true, ['deriveBits'])
  return fromJwk((await crypto.subtle.exportKey('jwk', key)).x)
}

export function createPresharedKey(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
}

/** A private, public or preshared key. */
export function wireguardKeyError(input: string): string | undefined {
  const key = input.trim()
  if (key && !/^[A-Za-z0-9+/]{43}=$/.test(key)) return 'Enter a key with 44 characters that ends with =.'
}
