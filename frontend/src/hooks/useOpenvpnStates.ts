import { useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { parseInterfaces } from '../lib/interfaceParse'
import { openvpnFormat } from '../lib/openvpnForm'
import { getOpenvpnServers, type OpenvpnConnection } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'
import { useQueuedConfig } from './useQueuedConfig'

const queryKey = ['openvpn-servers']

/** Who is connected to the OpenVPN servers of this router. */
export function useOpenvpnStates() {
  const queryClient = useQueryClient()
  const config = useQueuedConfig('interfaces')
  const committed = config.data?.data
  const interfaces = useMemo(() => parseInterfaces(committed, 'openvpn', openvpnFormat.parse), [committed])
  const servers = interfaces.filter(({ mode, disabled }) => mode === 'server' && !disabled)
  const query = useLiveState({ queryKey, queryFn: getOpenvpnServers, enabled: servers.length > 0 })
  // After a commit, the last answer can be from before a restart.
  const isOutdated = query.isError || (query.isFetching && queryClient.getQueryState(queryKey)?.isInvalidated)

  return {
    config,
    query,
    /** On the router, without what is queued. */
    interfaces,
    /** Undefined if it isn't known, or if the server doesn't run. */
    connectionsOf: (server: string): OpenvpnConnection[] | undefined =>
      isOutdated || !servers.some(({ name }) => name === server)
        ? undefined
        : query.data?.servers.find(({ name }) => name === server)?.clients,
  }
}
