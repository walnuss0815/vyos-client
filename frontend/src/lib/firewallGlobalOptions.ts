import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'

/** An option is '' if it is not set. */
export const blankGlobalOptions = {
  allPing: '',
  broadcastPing: '',
  synCookies: '',
  logMartians: '',
  ipSrcRoute: '',

  establishedAction: '',
  establishedLog: false,
  establishedLogLevel: '',
  relatedAction: '',
  relatedLog: false,
  relatedLogLevel: '',
  invalidAction: '',
  invalidLog: false,
  invalidLogLevel: '',

  sourceValidation: '',
  ipv6SourceValidation: '',
  receiveRedirects: '',
  sendRedirects: '',
  ipv6ReceiveRedirects: '',
  ipv6SrcRoute: '',
  directedBroadcast: '',
  twaHazardsProtection: '',

  timeoutTcpEstablished: '',
  timeoutTcpSynSent: '',
  timeoutTcpSynRecv: '',
  timeoutTcpFinWait: '',
  timeoutTcpCloseWait: '',
  timeoutTcpLastAck: '',
  timeoutTcpTimeWait: '',
  timeoutTcpClose: '',
  timeoutUdpStream: '',
  timeoutUdpOther: '',
  timeoutIcmp: '',
  timeoutOther: '',

  bridgedIpv4: false,
  bridgedIpv6: false,
  bridgedAcceptInvalid: [] as string[],
  offloadTarget: '',
}

export type FirewallGlobalOptions = typeof blankGlobalOptions

const PATHS: FieldPaths<FirewallGlobalOptions> = {
  allPing: ['all-ping'],
  broadcastPing: ['broadcast-ping'],
  synCookies: ['syn-cookies'],
  logMartians: ['log-martians'],
  ipSrcRoute: ['ip-src-route'],

  establishedAction: ['state-policy', 'established', 'action'],
  establishedLog: ['state-policy', 'established', 'log'],
  establishedLogLevel: ['state-policy', 'established', 'log-level'],
  relatedAction: ['state-policy', 'related', 'action'],
  relatedLog: ['state-policy', 'related', 'log'],
  relatedLogLevel: ['state-policy', 'related', 'log-level'],
  invalidAction: ['state-policy', 'invalid', 'action'],
  invalidLog: ['state-policy', 'invalid', 'log'],
  invalidLogLevel: ['state-policy', 'invalid', 'log-level'],

  sourceValidation: ['source-validation'],
  ipv6SourceValidation: ['ipv6-source-validation'],
  receiveRedirects: ['receive-redirects'],
  sendRedirects: ['send-redirects'],
  ipv6ReceiveRedirects: ['ipv6-receive-redirects'],
  ipv6SrcRoute: ['ipv6-src-route'],
  directedBroadcast: ['directed-broadcast'],
  twaHazardsProtection: ['twa-hazards-protection'],

  timeoutTcpEstablished: ['timeout', 'tcp', 'established'],
  timeoutTcpSynSent: ['timeout', 'tcp', 'syn-sent'],
  timeoutTcpSynRecv: ['timeout', 'tcp', 'syn-recv'],
  timeoutTcpFinWait: ['timeout', 'tcp', 'fin-wait'],
  timeoutTcpCloseWait: ['timeout', 'tcp', 'close-wait'],
  timeoutTcpLastAck: ['timeout', 'tcp', 'last-ack'],
  timeoutTcpTimeWait: ['timeout', 'tcp', 'time-wait'],
  timeoutTcpClose: ['timeout', 'tcp', 'close'],
  timeoutUdpStream: ['timeout', 'udp', 'stream'],
  timeoutUdpOther: ['timeout', 'udp', 'other'],
  timeoutIcmp: ['timeout', 'icmp'],
  timeoutOther: ['timeout', 'other'],

  bridgedIpv4: ['apply-to-bridged-traffic', 'ipv4'],
  bridgedIpv6: ['apply-to-bridged-traffic', 'ipv6'],
  bridgedAcceptInvalid: ['apply-to-bridged-traffic', 'accept-invalid', 'ethernet-type'],
  offloadTarget: ['state-policy', 'offload', 'offload-target'],
}

/** VyOS rejects the offload node without its flowtable. */
const NODES = [['state-policy', 'offload']]

export const GLOBAL_OPTIONS_PATH = ['firewall', 'global-options']

export const parseGlobalOptions = (firewall: unknown) =>
  readFields(child(firewall, 'global-options'), blankGlobalOptions, PATHS)

export const globalOptionsToOps = (before: FirewallGlobalOptions, after: FirewallGlobalOptions) =>
  fieldOps(GLOBAL_OPTIONS_PATH, before, after, PATHS, NODES)
