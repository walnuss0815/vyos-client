import { isSince } from '../lib/vyosVersion'
import { useSystemInfo } from './useSystemInfo'

/** Whether the router has this version of VyOS or a later one, also as long as
 * its version isn't known. */
export function useIsSince(year: number, month: number): boolean {
  const { data } = useSystemInfo()
  return !data || isSince(data.version, year, month)
}
