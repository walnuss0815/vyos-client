// One-time codes as authenticator apps create them (RFC 6238): 6 digits from
// SHA-1, new every 30 seconds. VyOS doesn't support anything else for logins.

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const STEP_SECONDS = 30

/** A new random secret of 160 bits. */
export function newOtpSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (byte) => BASE32[byte % 32]).join('')
}

/** What an authenticator app reads from the QR code. */
export function otpAuthUrl(secret: string, user: string, host: string): string {
  const query = new URLSearchParams({ secret, issuer: host, algorithm: 'SHA1', digits: '6', period: '30' })
  // Some apps show a + for a space.
  return `otpauth://totp/${encodeURIComponent(`${host}:${user}`)}?${query.toString().replaceAll('+', '%20')}`
}

/** Browsers only calculate codes on pages that were loaded over HTTPS. */
export const canCheckOtp = () => globalThis.crypto?.subtle !== undefined

export async function otpCode(secret: string, step: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', fromBase32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const counter = new DataView(new ArrayBuffer(8))
  counter.setBigUint64(0, BigInt(step))
  const hash = new DataView(await crypto.subtle.sign('HMAC', key, counter))
  const number = hash.getUint32(hash.getUint8(19) & 15) & 0x7fffffff
  return String(number % 1_000_000).padStart(6, '0')
}

/** Whether `code` is valid now. Like VyOS, it also accepts the codes right
 * before and after the current one. */
export async function isOtpCode(secret: string, code: string, now = Date.now()): Promise<boolean> {
  const step = Math.floor(now / 1000 / STEP_SECONDS)
  const codes = await Promise.all([step - 1, step, step + 1].map((step) => otpCode(secret, step)))
  return codes.includes(code)
}

function fromBase32(text: string): Uint8Array<ArrayBuffer> {
  const bits = Array.from(text.toUpperCase(), (char) => BASE32.indexOf(char).toString(2).padStart(5, '0')).join('')
  return Uint8Array.from(bits.match(/.{8}/g) ?? [], (byte) => parseInt(byte, 2))
}
