import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { child } from '../lib/configTree'
import { parseInterfaceNames } from '../lib/interfaceParse'
import { interfaceUses } from '../lib/interfaceUses'
import { applyChanges } from '../lib/queuedRows'
import { getConfigTree } from '../lib/vyosApi'
import { usePendingChangesStore } from '../store/pendingChanges'

/** Only the kernel does what is configured here. */
const KERNEL_PARTS = ['firewall', 'nat', 'nat66', 'nat64', 'qos', 'load-balancing']

/** What stops working for the traffic between the cards of VPP, such as
 * "Firewall: Zone wan", for a card and its VLANs. */
export function useKernelRules(): (card: string) => string[] {
  const { data } = useQuery({ queryKey: ['config-tree'], queryFn: () => getConfigTree() })
  const changes = usePendingChangesStore((s) => s.changes)

  return useMemo(() => {
    const config = applyChanges(data?.data, changes)
    const kernel = Object.fromEntries(KERNEL_PARTS.map((part) => [part, child(config, part)]))
    const names = parseInterfaceNames(child(config, 'interfaces')).map(({ name }) => name)
    return (card) => [
      ...new Set(
        [card, ...names.filter((name) => name.startsWith(`${card}.`))].flatMap((name) => interfaceUses(kernel, name)),
      ),
    ]
  }, [data, changes])
}
