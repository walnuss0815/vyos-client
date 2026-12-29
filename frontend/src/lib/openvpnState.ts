import type { OpenvpnValues } from './openvpnForm'

export interface TunnelState {
  label: string
  color: string
}

const UNKNOWN: TunnelState = { label: 'Unknown', color: 'gray' }

/** What VyOS can tell about an interface from whether it is up. OpenVPN only
 * switches that of a client on when it is connected, and off again when it
 * notices that the server is gone. A persistent one stays on. That of a
 * site-to-site tunnel is always on, and VyOS has nothing else to ask. */
export function openvpnState({ mode, persistent }: Pick<OpenvpnValues, 'mode' | 'persistent'>, up: boolean): TunnelState {
  if (mode === 'client') {
    if (!up) return { label: 'Not connected', color: 'red' }
    return persistent ? UNKNOWN : { label: 'Connected', color: 'green' }
  }
  if (!up) return { label: 'Not running', color: 'red' }
  return mode === 'server' ? { label: 'Running', color: 'green' } : UNKNOWN
}
