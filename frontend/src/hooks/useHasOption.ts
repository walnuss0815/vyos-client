import { useIsSince } from './useIsSince'
import { useRouterOptions } from './useRouterOptions'

/** Whether the router has an option that has another name in other versions of
 * VyOS. Without a list of its options, the version tells: the option is there
 * since `year` and `month`. */
export function useHasOption(path: string[], year: number, month: number): boolean {
  const { has } = useRouterOptions()
  const isSince = useIsSince(year, month)
  // Without a list, there is every option.
  const isKnown = !has(['no such option'])
  return isKnown ? has(path) : isSince
}
