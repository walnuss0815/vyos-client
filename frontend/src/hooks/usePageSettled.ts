import { useIsFetching } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

/**
 * Whether the first page has loaded its data. Older versions of VyOS answer one
 * request after the other, so what every page asks for has to wait until then.
 * Stays true.
 */
export function usePageSettled(): boolean {
  // The recording of the throughput asks for the interfaces all the time.
  const fetching = useIsFetching({ predicate: ({ queryKey }) => queryKey[0] !== 'interfaces' })
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    if (settled) return
    const timer = setTimeout(() => setSettled(true), fetching === 0 ? 500 : 15_000)
    return () => clearTimeout(timer)
  }, [fetching, settled])
  return settled
}
