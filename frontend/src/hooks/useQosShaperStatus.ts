import { getQosShaperStatus, type QosShaperClassStats } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

export type ShaperClassStatus = Omit<QosShaperClassStats, 'queued'> & { waiting: string; interface: string }

/** The live state of the shaper classes of these interfaces. VyOS has none
 * for policies of other types. */
export function useQosShaperStatus(interfaces: string[]) {
  return useLiveState({
    queryKey: ['qos-shaper-status', ...interfaces],
    queryFn: async (): Promise<ShaperClassStatus[]> => {
      const statuses = await Promise.all(interfaces.map((name) => getQosShaperStatus(name)))
      return statuses.flatMap((status) =>
        // In a table row, `queued` is about the pending changes.
        status.classes.map(({ queued, ...row }) => ({ ...row, waiting: queued, interface: status.interface })),
      )
    },
    enabled: interfaces.length > 0,
    refetchInterval: false,
  })
}
