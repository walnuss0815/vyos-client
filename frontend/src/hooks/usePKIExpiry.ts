import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getPKIExpiry, type PKIExpiryEntry } from '../lib/vyosApi'

/** When the CAs and certificates on the router expire, by name. The backend
 * reads that from the certificates, see pki_handlers.go. */
export function usePKIExpiry() {
  const query = useQuery({
    queryKey: ['pki-expiry'],
    queryFn: getPKIExpiry,
  })

  const certificates = useMemo(
    () => toNameMap(query.data?.certificates),
    [query.data],
  )
  const cas = useMemo(() => toNameMap(query.data?.cas), [query.data])

  return { ...query, certificates, cas }
}

function toNameMap(entries: PKIExpiryEntry[] | undefined): Map<string, PKIExpiryEntry> {
  return new Map((entries ?? []).map((entry) => [entry.name, entry]))
}
