import { useEffect, useState } from 'react'
import { publicKeyOf } from '../lib/wireguardKeys'
import { wireguardPath } from '../lib/wireguardForm'
import { pendingValue, usePendingChangesStore } from '../store/pendingChanges'

/** Returns the public key for a private one, once it is derived. */
export function usePublicKeys(privateKeys: (string | null | undefined)[]) {
  // Not useQuery: private keys must not get into its cache.
  const [derived, setDerived] = useState<{ privateKey: string; publicKey: string }[]>([])
  const missing = privateKeys.find((key) => key && !derived.some(({ privateKey }) => privateKey === key))

  useEffect(() => {
    if (!missing) return
    let current = true
    void publicKeyOf(missing)
      .catch(() => '')
      .then((publicKey) => current && setDerived((keys) => [...keys, { privateKey: missing, publicKey }]))
    return () => {
      current = false
    }
  }, [missing])

  return (key: string | null | undefined) => derived.find(({ privateKey }) => privateKey === key)?.publicKey || undefined
}

/** The public keys of the interfaces `names` after the commit. The router
 * knows them only for the keys it has, not for queued ones. */
export function useRouterPublicKeys(names: string[], onRouter: (name: string) => string | undefined) {
  const changes = usePendingChangesStore((s) => s.changes)
  const queued = (name: string) => pendingValue(changes, wireguardPath(name, 'private-key'))
  const derived = usePublicKeys(names.map(queued))
  return (name: string) => (queued(name) ? derived(queued(name)) : onRouter(name))
}
