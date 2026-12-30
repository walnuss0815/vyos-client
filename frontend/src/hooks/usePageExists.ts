import { useCallback } from 'react'
import { pageExists } from '../lib/switchedPages'
import { useRouterOptions } from './useRouterOptions'
import { useSystemInfo } from './useSystemInfo'

/** Returns whether there is a page at an address, see pageExists. */
export function usePageExists(): (address: string) => boolean | undefined {
  const { data: info } = useSystemInfo()
  const { has, isCurrent } = useRouterOptions()
  return useCallback((address) => pageExists(address, info, isCurrent ? has : undefined), [info, has, isCurrent])
}
