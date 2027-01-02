import { useMemo } from 'react'
import { isLoopbackAddress } from '../lib/addressBar'
import { appConnection } from '../lib/appConnection'
import { parseVrrpGroups, parseVrrpSyncGroups } from '../lib/haVrrpForm'
import { interfaceWithAddress } from '../lib/interfaceType'
import { isFirstTry } from '../lib/queryState'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useAccessAddresses } from './useAccessAddresses'
import { useInterfaces } from './useInterfaces'
import { useQueuedConfig } from './useQueuedConfig'

/** What gives the traffic of an interface another name in the rules, or takes it away. */
const MOVING = ['member', 'source-interface', 'vrf']

/** A part of the configuration on the router and with the queue. */
function useBoth(path: string) {
  const { data, node, errorUpdateCount } = useQueuedConfig(path)
  const both = useMemo(() => [data?.data ?? null, node((tree) => ({ tree }), path.split(' ')).tree ?? null], [data, node, path])
  return { both: data ? both : undefined, isLoading: isFirstTry({ data, errorUpdateCount }) }
}

/** How the user is connected, for questions about rules of the firewall and of NAT. While it is `loading`, all
 * of them would ask. */
export function useAppConnection() {
  const access = useAccessAddresses()
  const live = useInterfaces()
  const interfaces = useQueuedConfig('interfaces')
  const firewall = useBoth('firewall')
  const https = useBoth('service https')
  const ha = useBoth('high-availability')
  const movesInterfaces = usePendingChangesStore((s) =>
    s.changes.some(
      ({ op }) =>
        op.path[0] === 'interfaces' &&
        // Short ones delete whole interfaces.
        (op.path.some((word) => MOVING.includes(word)) || (op.op === 'delete' && op.path.length <= 3)),
    ),
  )
  const { client, clientInterface, clientGateways, apiReach, apiPort, appPort, host } = access
  const gateways = clientGateways.join()
  const namedInterface = isLoopbackAddress(host) ? undefined : interfaceWithAddress(host, live.data)
  const { location } = window
  const app = useMemo(
    () =>
      appConnection({
        access: { client, clientInterface, clientGateways: gateways ? gateways.split(',') : [], apiReach, apiPort, appPort },
        location,
        namedInterface,
        interfaces: interfaces.data?.data,
        movesInterfaces,
        firewalls: firewall.both ?? [undefined],
        https: https.both ?? [undefined],
        vrrpGroups: ha.both?.flatMap(parseVrrpGroups),
        vrrpSyncGroups: ha.both?.flatMap(parseVrrpSyncGroups) ?? [],
      }),
    [client, clientInterface, gateways, apiReach, apiPort, appPort, location, namedInterface, interfaces.data, movesInterfaces, firewall.both, https.both, ha.both],
  )
  return {
    app,
    loading:
      access.isLoading || isFirstTry(live) || isFirstTry(interfaces) || firewall.isLoading || https.isLoading || ha.isLoading,
  }
}
