import { entryOps, fieldOps, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import { BLANK_REMOTE_OPTIONS, REMOTE_OPTION_PATHS, syslogRemotePath, systemPath } from './systemParse'
import type { SyslogFacilityRule, SyslogRemoteHost, SyslogRemoteOptions } from './systemTypes'
import type { ConfigOp } from './vyosApi'

export interface SyslogRuleFormValues {
  facility: string
  level: string
}

export interface SyslogRemoteFormValues {
  protocol: string
  port: string
  rules: SyslogRuleFormValues[]
  options: SyslogRemoteOptions
}

export const TLS_AUTH_MODES = ['anon', 'certvalid', 'name', 'fingerprint']

export const blankRemoteFormValues = (): SyslogRemoteFormValues => ({
  protocol: '',
  port: '',
  rules: [],
  options: BLANK_REMOTE_OPTIONS,
})

const ruleToFormValues = ({ facility, level = '' }: SyslogFacilityRule): SyslogRuleFormValues => ({ facility, level })

function ruleOps(path: string[], before: SyslogRuleFormValues[], after: SyslogRuleFormValues[]): ConfigOp[] {
  return entryOps({ path, id: 'facility', before, after, blank: { level: '' }, fields: { level: ['level'] } })
}

/** `path` is the list of rules, for the local log or the console. */
export function ruleFormToOps(
  path: string[],
  before: SyslogFacilityRule | undefined,
  after: SyslogRuleFormValues,
): ConfigOp[] {
  return ruleOps(path, before ? [ruleToFormValues(before)] : [], [after])
}

export function remoteToFormValues(host: SyslogRemoteHost): SyslogRemoteFormValues {
  const { protocol = '', port = '', facilities, options } = host
  return { protocol, port, rules: facilities.map(ruleToFormValues), options }
}

/** What VyOS doesn't accept about TLS, by the field where it can be solved. */
export function tlsErrors({ protocol, options }: SyslogRemoteFormValues) {
  const { tls, authMode, caCertificate, permittedPeers } = options
  if (!tls) return {}
  const verifies = authMode !== '' && authMode !== 'anon'
  return {
    protocol: protocol !== 'tcp' ? 'TLS needs tcp.' : undefined,
    caCertificate: verifies && !caCertificate.trim() ? 'Needed to check the certificate of the server.' : undefined,
    permittedPeers:
      ['name', 'fingerprint'].includes(authMode) && permittedPeers.length === 0
        ? `Enter the ${authMode} of the server's certificate.`
        : undefined,
  }
}

export interface SyslogSettings {
  preserveFqdn: boolean
  noMarker: boolean
  markerInterval: string
}

const SETTINGS_PATHS: FieldPaths<SyslogSettings> = {
  preserveFqdn: ['preserve-fqdn'],
  noMarker: ['marker', 'disable'],
  markerInterval: ['marker', 'interval'],
}

export const parseSyslogSettings = (system: unknown): SyslogSettings =>
  readFields(child(system, 'syslog'), { preserveFqdn: false, noMarker: false, markerInterval: '' }, SETTINGS_PATHS)

export const syslogSettingsToOps = (before: SyslogSettings, after: SyslogSettings): ConfigOp[] =>
  fieldOps(systemPath('syslog'), before, after, SETTINGS_PATHS, [['marker']])

export function remoteFormToOps(
  address: string,
  before: SyslogRemoteHost | undefined,
  after: SyslogRemoteFormValues,
): ConfigOp[] {
  const old = before ? remoteToFormValues(before) : blankRemoteFormValues()
  // Without TLS, its options go with the node.
  const { authMode, caCertificate, certificate, permittedPeers } = old.options
  const options = after.options.tls ? after.options : { ...after.options, authMode, caCertificate, certificate, permittedPeers }
  const ops = [
    ...fieldOps(syslogRemotePath(address), old, after, { protocol: ['protocol'], port: ['port'] }),
    ...fieldOps(syslogRemotePath(address), old.options, options, REMOTE_OPTION_PATHS, [['format']]),
    ...ruleOps(syslogRemotePath(address, 'facility'), old.rules, after.rules),
  ]
  return before || ops.length > 0 ? ops : [{ op: 'set', path: syslogRemotePath(address) }]
}
