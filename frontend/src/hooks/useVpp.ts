import { parseInterfaceNames } from '../lib/interfaceParse'
import { compareNames } from '../lib/sortable'
import { parseVpp, vppPath } from '../lib/vppForm'
import { leftWithoutVpp, vppProblems } from '../lib/vppProblems'
import { getVppStatus } from '../lib/vyosApi'
import { useRefetchInterval } from '../store/refreshSettings'
import { useLiveState } from './useLiveState'
import { useQueuedConfig } from './useQueuedConfig'

/** The configuration of VPP with the queue, and what exists in it. */
export function useVpp() {
  const vpp = useQueuedConfig('vpp')
  const interfaces = useQueuedConfig('interfaces')
  const service = useQueuedConfig('service')
  const system = useQueuedConfig('system')
  const queries = [vpp, interfaces, service, system]

  const after = (config: typeof vpp, root: string) => config.node((tree) => ({ tree }), [root]).tree
  const trees = {
    vpp: after(vpp, 'vpp'),
    interfaces: after(interfaces, 'interfaces'),
    service: after(service, 'service'),
    system: after(system, 'system'),
  }
  const settings = vpp.node(parseVpp, vppPath())
  const cards = settings.cards.map(({ name }) => name).sort(compareNames)
  const names = parseInterfaceNames(trees.interfaces)
    .filter(({ name, path }) => path[1] === 'vpp' || cards.includes(name.split('.')[0]))
    .map(({ name }) => name)

  return {
    ...vpp,
    loaded: queries.every(({ loaded }) => loaded),
    isError: queries.some(({ isError }) => isError),
    trees,
    settings,
    /** The network cards that VPP will have after the commit. */
    cards,
    /** These cards, the interfaces inside VPP, and the VLANs of both. */
    names: [...new Set([...cards, ...names])].sort(compareNames),
    problems: vppProblems(trees),
    left: leftWithoutVpp(trees),
  }
}

/** What is wrong with the name of an interface that has to belong to VPP. */
export function useVppInterfaceError() {
  const { names } = useVpp()
  return (name: string) => (name && !names.includes(name) ? `${name} doesn't belong to VPP.` : undefined)
}

// VyOS needs almost a second for it.
const REFRESH_MS = 30_000

/** Whether VPP runs, and its interfaces. */
export function useVppStatus() {
  return useLiveState({
    queryKey: ['vpp-status'],
    queryFn: getVppStatus,
    refetchInterval: useRefetchInterval(REFRESH_MS),
  })
}
