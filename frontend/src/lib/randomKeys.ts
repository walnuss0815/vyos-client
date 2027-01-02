/** Random bytes as hexadecimal digits, like VyOS's own commands for MACsec keys
 * and pre-shared keys create them. Also for IDs: crypto.randomUUID needs HTTPS. */
export function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** The file of a new OpenVPN static key, like "openvpn --genkey secret". */
export function createOpenvpnKey(): string {
  const lines = Array.from({ length: 16 }, () => randomHex(16))
  return ['-----BEGIN OpenVPN Static key V1-----', ...lines, '-----END OpenVPN Static key V1-----', ''].join('\n')
}
