import { formatBytes } from '../lib/formatBytes'
import { getQosCakeStatus, getQosShaperStatus, type QosShaperClassStats } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

export type QosClassStatus = Omit<QosShaperClassStats, 'queued'> & { waiting: string; interface: string }

/** The live state of the classes of these interfaces. VyOS has none for
 * policies of other types. */
export function useQosStatus(interfaces: { shaper: string[]; cake: string[] }) {
  return useLiveState({
    queryKey: ['qos-status', interfaces],
    queryFn: async (): Promise<QosClassStatus[]> => {
      const statuses = await Promise.all([
        ...interfaces.shaper.map((name) => getQosShaperStatus(name)),
        ...interfaces.cake.map(async (name) => {
          const { classes, ...status } = await getQosCakeStatus(name)
          return { ...status, classes: classes.map((row) => ({ ...row, bytes: formatBytes(Number(row.bytes)) })) }
        }),
      ])
      return statuses.flatMap((status) =>
        // In a table row, `queued` is about the pending changes.
        status.classes.map(({ queued, ...row }) => ({ ...row, waiting: queued, interface: status.interface })),
      )
    },
    enabled: interfaces.shaper.length + interfaces.cake.length > 0,
    refetchInterval: false,
  })
}
