import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import type { ConfigOp } from './vyosApi'

export const ipsecPath = (...rest: string[]) => ['vpn', 'ipsec', ...rest]

export interface IpsecSettings {
  interface: string
  retransmissionAttempts: string
  retransmissionBase: string
  retransmissionTimeout: string
  noRoutes: boolean
  flexvpn: boolean
  virtualIp: boolean
  noUniqueIds: boolean
}

export interface Ipsec extends IpsecSettings {
  enabled: boolean
}

const PATHS: FieldPaths<IpsecSettings> = {
  interface: ['options', 'interface'],
  retransmissionAttempts: ['options', 'retransmission', 'attempts'],
  retransmissionBase: ['options', 'retransmission', 'base'],
  retransmissionTimeout: ['options', 'retransmission', 'timeout'],
  noRoutes: ['options', 'disable-route-autoinstall'],
  flexvpn: ['options', 'flexvpn'],
  virtualIp: ['options', 'virtual-ip'],
  noUniqueIds: ['disable-uniqreqids'],
}

export function parseIpsec(vpn: unknown): Ipsec {
  const ipsec = child(vpn, 'ipsec')
  const blank: IpsecSettings = {
    interface: '',
    retransmissionAttempts: '',
    retransmissionBase: '',
    retransmissionTimeout: '',
    noRoutes: false,
    flexvpn: false,
    virtualIp: false,
    noUniqueIds: false,
  }
  return { ...readFields(ipsec, blank, PATHS), enabled: ipsec !== undefined }
}

export function ipsecSettingsToOps(before: IpsecSettings, after: IpsecSettings): ConfigOp[] {
  return fieldOps(ipsecPath(), before, after, PATHS)
}
