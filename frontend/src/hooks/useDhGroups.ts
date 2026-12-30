import { DH_GROUPS } from '../lib/vpnCryptoForm'
import { useIsSince } from './useIsSince'

/** The DH groups for IPsec that this router accepts: those above 32 since 2026.11. */
export function useDhGroups(): string[] {
  const hasAll = useIsSince(2026, 11)
  return hasAll ? DH_GROUPS : DH_GROUPS.filter((group) => Number(group) <= 32)
}
