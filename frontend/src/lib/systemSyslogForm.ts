import { entryOps, fieldOps } from './configOps'
import { syslogLocalPath, syslogRemotePath } from './systemParse'
import type { SyslogFacilityRule, SyslogRemoteHost } from './systemTypes'
import type { ConfigOp } from './vyosApi'

export interface SyslogRuleFormValues {
  facility: string
  level: string
}

export interface SyslogRemoteFormValues {
  protocol: string
  port: string
  rules: SyslogRuleFormValues[]
}

const ruleToFormValues = ({ facility, level = '' }: SyslogFacilityRule): SyslogRuleFormValues => ({ facility, level })

function ruleOps(path: string[], before: SyslogRuleFormValues[], after: SyslogRuleFormValues[]): ConfigOp[] {
  return entryOps({ path, id: 'facility', before, after, blank: { level: '' }, fields: { level: ['level'] } })
}

export function localRuleFormToOps(before: SyslogFacilityRule | undefined, after: SyslogRuleFormValues): ConfigOp[] {
  return ruleOps(syslogLocalPath('facility'), before ? [ruleToFormValues(before)] : [], [after])
}

export function remoteToFormValues({ protocol = '', port = '', facilities }: SyslogRemoteHost): SyslogRemoteFormValues {
  return { protocol, port, rules: facilities.map(ruleToFormValues) }
}

export function remoteFormToOps(
  address: string,
  before: SyslogRemoteHost | undefined,
  after: SyslogRemoteFormValues,
): ConfigOp[] {
  const old = before ? remoteToFormValues(before) : { protocol: '', port: '', rules: [] }
  const ops = [
    ...fieldOps(syslogRemotePath(address), old, after, { protocol: ['protocol'], port: ['port'] }),
    ...ruleOps(syslogRemotePath(address, 'facility'), old.rules, after.rules),
  ]
  return before || ops.length > 0 ? ops : [{ op: 'set', path: syslogRemotePath(address) }]
}
