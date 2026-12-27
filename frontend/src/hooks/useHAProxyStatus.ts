import { useQuery } from '@tanstack/react-query'
import { getHAProxyStatus } from '../lib/vyosApi'

/** The live state of the HAProxy services, backends and servers. VyOS only
 * has one while HAProxy is on, so `enabled` tells whether it is. */
export function useHAProxyStatus(enabled: boolean) {
  return useQuery({
    queryKey: ['load-balancing-status', 'haproxy'],
    queryFn: getHAProxyStatus,
    // VyOS adds a backend of its own to renew certificates.
    select: (res) => res.rows.filter((row) => row.proxyName !== 'buildin_acme_certbot'),
    enabled,
  })
}
