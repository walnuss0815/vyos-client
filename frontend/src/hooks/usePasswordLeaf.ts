import { passwordLeaf, type PasswordLeaf } from '../lib/wirelessForm'
import { useQueuedConfig } from './useQueuedConfig'
import { useSystemInfo } from './useSystemInfo'

/** What this version of VyOS calls the Wi-Fi password. */
export function usePasswordLeaf(): PasswordLeaf {
  const { data } = useQueuedConfig('interfaces')
  return passwordLeaf(data?.data, useSystemInfo().data?.version)
}
