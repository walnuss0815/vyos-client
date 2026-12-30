import { DATA_CIPHERS } from '../lib/openvpnForm'
import { useIsSince } from './useIsSince'

/** The ciphers for OpenVPN that this router accepts: chacha20poly1305 since 2026.11. */
export function useDataCiphers(): string[] {
  const hasAll = useIsSince(2026, 11)
  return hasAll ? DATA_CIPHERS : DATA_CIPHERS.filter((cipher) => cipher !== 'chacha20poly1305')
}
