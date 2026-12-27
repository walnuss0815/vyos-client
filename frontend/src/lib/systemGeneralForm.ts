import { fieldOps } from './configOps'
import { staticHostMappingPath, systemPath } from './systemParse'
import type { StaticHostMapping, SystemGeneralSettings } from './systemTypes'
import type { ConfigOp } from './vyosApi'

export interface SystemGeneralFormValues {
  hostName: string
  domainName: string
  timeZone: string
  nameServers: string[]
  domainSearch: string[]
  /** What VyOS does when a commit isn't confirmed. */
  undoAction: string
  /** Not a field of the form, see generalFormToOps. */
  commitRevisions: string
}

export function generalToFormValues(settings: SystemGeneralSettings): SystemGeneralFormValues {
  return {
    hostName: settings.hostName ?? '',
    domainName: settings.domainName ?? '',
    timeZone: settings.timeZone ?? '',
    nameServers: settings.nameServers,
    domainSearch: settings.domainSearch,
    undoAction: settings.undoAction ?? '',
    commitRevisions: settings.commitRevisions ?? '',
  }
}

export function generalFormToOps(before: SystemGeneralFormValues, after: SystemGeneralFormValues): ConfigOp[] {
  // VyOS rejects `reload` unless it keeps old revisions. 100 is what a new
  // installation is set to.
  const commitRevisions = after.commitRevisions || (after.undoAction === 'reload' ? '100' : '')
  return fieldOps(
    systemPath(),
    before,
    { ...after, commitRevisions },
    {
      hostName: ['host-name'],
      domainName: ['domain-name'],
      timeZone: ['time-zone'],
      nameServers: ['name-server'],
      domainSearch: ['domain-search'],
      undoAction: ['config-management', 'commit-confirm', 'action'],
      commitRevisions: ['config-management', 'commit-revisions'],
    },
    [['config-management', 'commit-confirm']],
  )
}

export interface HostMappingFormValues {
  addresses: string[]
  aliases: string[]
}

export function hostMappingFormToOps(
  hostName: string,
  before: StaticHostMapping | undefined,
  after: HostMappingFormValues,
): ConfigOp[] {
  return fieldOps<HostMappingFormValues>(
    staticHostMappingPath(hostName),
    before ?? { addresses: [], aliases: [] },
    after,
    { addresses: ['inet'], aliases: ['alias'] },
  )
}
