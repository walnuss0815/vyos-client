import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import { networkError } from './fieldChecks'
import { blankTask, taskToOps, type SystemTask } from './systemTaskForm'
import type { ConfigOp } from './vyosApi'

export const SURICATA_LOG_TYPES = [
  'alert',
  'anomaly',
  'dcerpc',
  'dhcp',
  'dnp3',
  'dns',
  'drop',
  'files',
  'flow',
  'ftp',
  'http',
  'http2',
  'ikev2',
  'krb5',
  'mqtt',
  'netflow',
  'nfs',
  'rdp',
  'rfb',
  'sip',
  'smb',
  'smtp',
  'snmp',
  'ssh',
  'tftp',
  'tls',
]

/** A named list for the rules: `home-net` is $HOME_NET in them. */
export interface SuricataGroup {
  name: string
  /** Networks or ports, with ! in front for all others. */
  members: string[]
  /** Other groups, likewise. */
  groups: string[]
}

interface SuricataFields {
  interfaces: string[]
  logTypes: string[]
  logDestination: string
  logFile: string
}

export interface SuricataValues extends SuricataFields {
  addressGroups: SuricataGroup[]
  portGroups: SuricataGroup[]
}

const BLANK: SuricataFields = { interfaces: [], logTypes: [], logDestination: '', logFile: '' }

const PATHS: FieldPaths<SuricataFields> = {
  interfaces: ['interface'],
  logTypes: ['log', 'eve', 'type'],
  logDestination: ['log', 'eve', 'filetype'],
  logFile: ['log', 'eve', 'filename'],
}

const groupFormat = (member: string) => ({
  id: 'name' as const,
  blank: { members: [], groups: [] },
  fields: { members: [member], groups: ['group'] },
})
const ADDRESS_GROUPS = groupFormat('address')
const PORT_GROUPS = groupFormat('port')

export const HOME_GROUP = 'home-net'

export const blankGroup = (): SuricataGroup => ({ name: '', members: [], groups: [] })

const group = (name: string, members: string[], groups: string[] = []): SuricataGroup => ({ name, members, groups })

/** What the rules of Emerging Threats Open and VyOS's own settings refer to.
 * Suricata refuses the whole download if some of them are missing. */
export const USUAL_ADDRESS_GROUPS: SuricataGroup[] = [
  group(HOME_GROUP, ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']),
  group('external-net', [], [`!${HOME_GROUP}`]),
  ...['dns-servers', 'http-servers', 'smtp-servers', 'sql-servers', 'telnet-servers'].map((name) =>
    group(name, [], [HOME_GROUP]),
  ),
]
export const USUAL_PORT_GROUPS: SuricataGroup[] = [
  group('http-ports', ['80']),
  group('shellcode-ports', ['!80']),
  group('oracle-ports', ['1521']),
  group('ssh-ports', ['22']),
  group('geneve-ports', ['6081']),
  group('teredo-ports', ['3544']),
  group('vxlan-ports', ['4789']),
]

export const suricataPath = (...rest: string[]) => ['service', 'suricata', ...rest]

export function parseSuricata(node: unknown): SuricataValues & { enabled: boolean } {
  return {
    ...readFields(node, BLANK, PATHS),
    enabled: node !== undefined,
    addressGroups: readEntries<SuricataGroup, 'name'>(child(node, 'address-group'), ADDRESS_GROUPS),
    portGroups: readEntries<SuricataGroup, 'name'>(child(node, 'port-group'), PORT_GROUPS),
  }
}

export function suricataToOps(before: SuricataValues, after: SuricataValues): ConfigOp[] {
  return [
    ...fieldOps<SuricataFields>(suricataPath(), before, after, PATHS),
    ...entryOps<SuricataGroup, 'name'>({
      path: suricataPath('address-group'),
      before: before.addressGroups,
      after: after.addressGroups,
      ...ADDRESS_GROUPS,
    }),
    ...entryOps<SuricataGroup, 'name'>({
      path: suricataPath('port-group'),
      before: before.portGroups,
      after: after.portGroups,
      ...PORT_GROUPS,
    }),
  ]
}

const sorted = (groups: SuricataGroup[]) =>
  groups
    .map(({ name, members, groups }) => JSON.stringify([name.trim(), [...members].sort(), [...groups].sort()]))
    .sort()
    .join()

/** Whether the groups are the usual ones, apart from the own networks. */
export function hasUsualGroups({ addressGroups, portGroups }: SuricataValues): boolean {
  const others = (groups: SuricataGroup[]) => groups.filter(({ name }) => name !== HOME_GROUP)
  return (
    sorted(others(addressGroups)) === sorted(others(USUAL_ADDRESS_GROUPS)) &&
    sorted(portGroups) === sorted(USUAL_PORT_GROUPS)
  )
}

/** The usual groups that are missing. */
export function missingGroups(usual: SuricataGroup[], groups: SuricataGroup[]): SuricataGroup[] {
  return usual.filter(({ name }) => !groups.some((other) => other.name.trim() === name))
}

export const groupNameError = (name: string) =>
  !/^[a-z0-9-]+$/.test(name) ? 'Use only small letters, digits and -.' : undefined

export const memberNetworkError = (value: string) => networkError(value.replace(/^!/, ''))

export function memberPortError(value: string): string | undefined {
  const [, from, to = from] = /^!?(\d+)(?:-(\d+))?$/.exec(value) ?? []
  if (!from || +from < 1 || +from > +to || +to > 65535) return 'Enter a port or a range like 8000-8010.'
}

/** What is wrong with `other` as a part of the group `name`. */
export function groupReferenceError(name: string, other: string, groups: SuricataGroup[]): string | undefined {
  const bare = (reference: string) => reference.replace(/^!/, '')
  const find = (reference: string) => groups.find((group) => group.name.trim() === bare(reference))
  if (!find(other)) return 'There is no such group.'
  const seen = new Set<string>()
  const next = [bare(other)]
  while (next.length > 0) {
    const current = next.pop()!
    if (current === name.trim()) return 'It would include itself.'
    if (seen.has(current)) continue
    seen.add(current)
    next.push(...(find(current)?.groups ?? []).map(bare))
  }
}

/** Where Suricata writes what it finds, or undefined for the system log. */
export function logPath({ logDestination, logFile }: Pick<SuricataValues, 'logDestination' | 'logFile'>) {
  if (logDestination === 'syslog') return undefined
  const file = logFile || 'eve.json'
  return file.startsWith('/') ? file : `/var/log/suricata/${file}`
}

// --- rules ------------------------------------------------------------------------

export const UPDATE_CRON = '30 4 * * *'
const UPDATE_SCRIPT = '/usr/libexec/vyos/op_mode/update_suricata.sh'

/** The scheduled task that downloads new rules. */
export const updateTaskOf = (tasks: SystemTask[]) =>
  tasks.find(({ program, arguments: args }) => `${program} ${args}`.includes('update_suricata'))

export function updateTaskOps(): ConfigOp[] {
  const task = {
    ...blankTask(),
    name: 'suricata-rules',
    schedule: 'cron',
    cron: UPDATE_CRON,
    program: UPDATE_SCRIPT,
  } as const
  return taskToOps(undefined, task)
}
