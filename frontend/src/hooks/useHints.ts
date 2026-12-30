import type { UseQueryResult } from '@tanstack/react-query'
import { useEffect } from 'react'
import {
  bgpHints,
  bondHints,
  containerHints,
  diskHints,
  ospfHints,
  sortHints,
  tunnelHints,
  vrfBgpHints,
  type Hint,
} from '../lib/hints'
import { parseOspf, type OspfVersion } from '../lib/ospfForm'
import { lastingProblems, useHintsStore } from '../store/hints'
import { useBgpNeighborStates } from './useBgpNeighborStates'
import { useContainerStates } from './useContainerStates'
import { useDiskCheck } from './useHardware'
import { useInterfaces } from './useInterfaces'
import { useIpsecTunnels } from './useIpsecTunnels'
import { isNotConfigured } from './useLiveState'
import { useOspfNeighbors } from './useOspfNeighbors'

interface Source {
  name: string
  /** Says whether there is anything to ask for. */
  config?: { data: unknown; isError: boolean }
  query: Pick<UseQueryResult, 'dataUpdatedAt' | 'error' | 'isEnabled' | 'isError' | 'isSuccess'>
  /** Whether the answer is from before the last commit. */
  isOutdated?: boolean
  hints: Hint[]
}

const hasFailed = ({ config, query }: Source) =>
  !!config?.isError || (query.isEnabled && query.isError && !isNotConfigured(query.error))

const isLoaded = ({ config, query }: Source) =>
  (!config || config.data !== undefined) && (!query.isEnabled || query.isSuccess)

/**
 * What needs attention on the router, and the names of the states that could
 * not be loaded. Asks only for what is configured. A problem has to be in two
 * answers in a row, because right after a commit much is still starting. Until
 * the first answer after a commit, the hints stay as they were.
 */
export function useHints(): { hints: Hint[]; unchecked: string[] } {
  const containers = useContainerStates()
  const tunnels = useIpsecTunnels()
  const bgp = useBgpNeighborStates()
  const protocols = bgp.config
  const isOspfEnabled = (version: OspfVersion) => parseOspf(protocols.data?.data, version).enabled
  const ospf = useOspfNeighbors('ospf', '', isOspfEnabled('ospf'))
  const ospfv3 = useOspfNeighbors('ospfv3', '', isOspfEnabled('ospfv3'))
  const interfaces = useInterfaces()
  const disks = useDiskCheck()
  const store = useHintsStore()

  const sources: Source[] = [
    { ...containers, name: 'containers', hints: containerHints(containers.names, containers.stateOf) },
    { ...tunnels, name: 'VPN tunnels', hints: tunnelHints(tunnels.names, tunnels.stateOf) },
    { ...bgp, name: 'BGP', hints: [...bgpHints(bgp.names, bgp.stateOf), ...vrfBgpHints(bgp.all)] },
    {
      name: 'OSPF',
      config: protocols,
      query: ospf,
      hints: isOspfEnabled('ospf') ? ospfHints('ospf', ospf.data ?? []) : [],
    },
    {
      name: 'OSPFv3',
      config: protocols,
      query: ospfv3,
      hints: isOspfEnabled('ospfv3') ? ospfHints('ospfv3', ospfv3.data ?? []) : [],
    },
    { name: 'interfaces', query: interfaces, hints: bondHints(interfaces.data ?? []) },
  ]

  const usable = sources.filter((source) => isLoaded(source) && !hasFailed(source))

  const { report } = store
  useEffect(() => {
    for (const { name, query, isOutdated, hints } of usable) {
      if (!isOutdated) report(name, hints, query.dataUpdatedAt)
    }
  })

  const withNewErrors = (interfaces.isSuccess ? interfaces.data : []).filter(({ name }) => {
    const errors = store.errors[name]
    return errors && errors.last > errors.first
  })

  return {
    hints: sortHints([
      ...usable.flatMap(({ name }) => lastingProblems(store, name)),
      ...withNewErrors.map(({ name }): Hint => ({ text: `${name} has new errors`, to: '/interfaces/live', severity: 'yellow' })),
      ...diskHints(disks.data?.disks ?? []),
    ]),
    unchecked: sources.filter(hasFailed).map(({ name }) => name),
  }
}
