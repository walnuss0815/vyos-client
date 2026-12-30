import { passwordLeaf, type PasswordLeaf } from '../lib/wirelessForm'
import { useQueuedConfig } from './useQueuedConfig'
import { useRouterOptions } from './useRouterOptions'
import { useSystemInfo } from './useSystemInfo'

/** What this version of VyOS calls the Wi-Fi password. */
export function usePasswordLeaf(): PasswordLeaf {
  const { data } = useQueuedConfig('interfaces')
  const { has } = useRouterOptions()
  return passwordLeaf(data?.data, useSystemInfo().data?.version, has)
}
