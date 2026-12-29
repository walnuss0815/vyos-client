import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import { numberError } from './fieldChecks'
import type { ConfigOp } from './vyosApi'

export const NTP_LEAP_SECOND_MODES = ['ignore', 'smear', 'system', 'timezone']

export interface NtpServerValues {
  prefer: boolean
  pool: boolean
  noselect: boolean
  nts: boolean
  ptp: boolean
  interleave: boolean
  extraPrecision: boolean
  /** As powers of two: 6 means 64 seconds. */
  minPoll: string
  maxPoll: string
  presend: string
}

/** A network card, or "all" of them, that notes when packets pass. */
export interface NtpTimestamping {
  interface: string
  receiveFilter: string
}

export interface NtpServer extends NtpServerValues {
  /** Its address or host name. */
  name: string
}

export interface NtpValues {
  allowClientAddresses: string[]
  listenAddresses: string[]
  sourceAddresses: string[]
  interface: string
  sourceInterface: string
  vrf: string
  leapSecond: string
  localStratum: string
  ptp: boolean
  ptpPort: string
  timestamping: NtpTimestamping[]
}

export interface NtpConfig extends NtpValues {
  enabled: boolean
}

export const BLANK_NTP_SERVER: NtpServerValues = {
  prefer: false,
  pool: false,
  noselect: false,
  nts: false,
  ptp: false,
  interleave: false,
  extraPrecision: false,
  minPoll: '',
  maxPoll: '',
  presend: '',
}

const SERVER_PATHS: FieldPaths<NtpServerValues> = {
  prefer: ['prefer'],
  pool: ['pool'],
  noselect: ['noselect'],
  nts: ['nts'],
  ptp: ['ptp'],
  interleave: ['interleave'],
  extraPrecision: ['extfield-f323'],
  minPoll: ['minpoll'],
  maxPoll: ['maxpoll'],
  presend: ['presend'],
}

const TIMESTAMPING = {
  id: 'interface' as const,
  blank: { receiveFilter: '' },
  fields: { receiveFilter: ['receive-filter'] },
}

export const blankNtpTimestamping = (): NtpTimestamping => ({ interface: '', ...TIMESTAMPING.blank })

const BLANK: NtpValues = {
  allowClientAddresses: [],
  listenAddresses: [],
  sourceAddresses: [],
  interface: '',
  sourceInterface: '',
  vrf: '',
  leapSecond: '',
  localStratum: '',
  ptp: false,
  ptpPort: '',
  timestamping: [],
}

const PATHS: FieldPaths<NtpValues> = {
  allowClientAddresses: ['allow-client', 'address'],
  listenAddresses: ['listen-address'],
  sourceAddresses: ['source-address'],
  interface: ['interface'],
  sourceInterface: ['source-interface'],
  vrf: ['vrf'],
  leapSecond: ['leap-second'],
  localStratum: ['local-stratum'],
  ptp: ['ptp'],
  ptpPort: ['ptp', 'port'],
}

export const ntpPath = () => ['service', 'ntp']
export const ntpServerPath = (name: string) => [...ntpPath(), 'server', name]

export function parseNtp(node: unknown): NtpConfig {
  return {
    ...readFields(node, BLANK, PATHS),
    enabled: node !== undefined,
    timestamping: readEntries<NtpTimestamping, 'interface'>(
      child(child(node, 'timestamp'), 'interface'),
      TIMESTAMPING,
    ),
  }
}

export function parseNtpServers(ntp: unknown): NtpServer[] {
  return readEntries<NtpServer, 'name'>(child(ntp, 'server'), {
    id: 'name',
    blank: BLANK_NTP_SERVER,
    fields: SERVER_PATHS,
  })
}

export function ntpToOps(before: NtpValues, after: NtpValues): ConfigOp[] {
  return [
    ...fieldOps(ntpPath(), before, { ...after, ptpPort: after.ptp ? after.ptpPort : '' }, PATHS, [['ptp']]),
    ...entryOps<NtpTimestamping, 'interface'>({
      path: [...ntpPath(), 'timestamp', 'interface'],
      before: before.timestamping,
      after: after.timestamping,
      ...TIMESTAMPING,
    }),
  ]
}

/** What is wrong with a time between requests, and otherwise how long it is. */
export function describePoll(input: string): { error?: string; seconds?: string } {
  const error = numberError(input, 0, 24)
  return error || !input.trim() ? { error } : { seconds: `${2 ** Number(input)} seconds` }
}

/** `before` is undefined for a new server. */
export function ntpServerToOps(name: string, before: NtpServerValues | undefined, after: NtpServerValues): ConfigOp[] {
  const path = ntpServerPath(name)
  const ops = fieldOps(path, before ?? BLANK_NTP_SERVER, after, SERVER_PATHS)
  return before ? ops : [{ op: 'set', path }, ...ops]
}
