import { useMemo } from 'react'
import { child } from '../lib/configTree'
import { accelPppBasePath, parseAccelPppConfig } from '../lib/vpnAccelPppParse'
import type { AccelPppKind } from '../lib/vpnAccelPppTypes'
import { ipsecPath, parseIPsecConfig } from '../lib/vpnIpsecParse'
import { openconnectPath, parseOpenconnectConfig } from '../lib/vpnOpenconnectParse'
import { useQueuedConfig } from './useQueuedConfig'

/** Shared data source for the VPN pages, like useServiceConfig. */
export function useVpnConfig() {
  const { node, ...config } = useQueuedConfig('vpn')

  const servers = useMemo(() => {
    const accelPpp = (kind: AccelPppKind) =>
      node((vpn) => parseAccelPppConfig(kind, child(vpn, kind)), accelPppBasePath(kind))

    return {
      ipsec: node((vpn) => parseIPsecConfig(child(vpn, 'ipsec')), ipsecPath()),
      l2tp: accelPpp('l2tp'),
      pptp: accelPpp('pptp'),
      sstp: accelPpp('sstp'),
      openconnect: node((vpn) => parseOpenconnectConfig(child(vpn, 'openconnect')), openconnectPath()),
    }
  }, [node])

  return { ...config, ...servers }
}
