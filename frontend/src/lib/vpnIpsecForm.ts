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
  /** All if empty. */
  listenOn: string[]
  threads: string
  cookieThreshold: string
  cookiePerPeer: string
  blockThreshold: string
  halfOpenTimeout: string
  dropHalfOpen: string
  dropJobs: string
  logLevel: string
  logSubsystems: string[]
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
  listenOn: ['interface'],
  threads: ['options', 'threads'],
  cookieThreshold: ['options', 'dos-protection', 'cookie-threshold'],
  cookiePerPeer: ['options', 'dos-protection', 'cookie-threshold-per-peer'],
  blockThreshold: ['options', 'dos-protection', 'block-threshold'],
  halfOpenTimeout: ['options', 'dos-protection', 'half-open-timeout'],
  dropHalfOpen: ['options', 'dos-protection', 'init-limit-half-open'],
  dropJobs: ['options', 'dos-protection', 'init-limit-job-load'],
  logLevel: ['log', 'level'],
  logSubsystems: ['log', 'subsystem'],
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
    listenOn: [],
    threads: '',
    cookieThreshold: '',
    cookiePerPeer: '',
    blockThreshold: '',
    halfOpenTimeout: '',
    dropHalfOpen: '',
    dropJobs: '',
    logLevel: '',
    logSubsystems: [],
  }
  return { ...readFields(ipsec, blank, PATHS), enabled: ipsec !== undefined }
}

/** Whether VyOS restarts IPsec for a change, which cuts all tunnels. */
export const restartsIpsec = (before: IpsecSettings, after: IpsecSettings) =>
  ipsecSettingsToOps(before, after).some(({ path }) => path.includes('threads') || path.includes('dos-protection'))

export function ipsecSettingsToOps(before: IpsecSettings, after: IpsecSettings): ConfigOp[] {
  return fieldOps(ipsecPath(), before, after, PATHS)
}
