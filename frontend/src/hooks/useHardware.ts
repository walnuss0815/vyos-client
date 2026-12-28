import { useQuery } from '@tanstack/react-query'
import { checkDisks, getHardware, getSensors } from '../lib/vyosApi'
import { useRefetchInterval } from '../store/refreshSettings'

/** Loaded once, because it only changes with a restart. */
export function useHardware() {
  return useQuery({ queryKey: ['hardware'], queryFn: getHardware, staleTime: Infinity })
}

/** Temperatures and fans. Not a useLiveState: if there are none, VyOS must not
 * be asked again, because it searches the whole hardware each time. */
export function useSensors() {
  const interval = useRefetchInterval()
  return useQuery({
    queryKey: ['sensors'],
    queryFn: getSensors,
    select: (res) => res.sensors,
    gcTime: Infinity,
    staleTime: ({ state }) => (state.data?.sensors.length === 0 ? Infinity : 0),
    refetchInterval: ({ state }) => (state.data?.sensors.length ? interval : false),
  })
}

/** Only loaded with a LoadButton: it can wake up sleeping disks. The last
 * result is kept until the app is closed. */
export function useDiskCheck() {
  return useQuery({ queryKey: ['disks'], queryFn: checkDisks, enabled: false, gcTime: Infinity })
}
