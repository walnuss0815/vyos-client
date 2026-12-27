import { fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import type { ConfigOp } from './vyosApi'

export const NTP_LEAP_SECOND_MODES = ['ignore', 'smear', 'system', 'timezone']

export interface NtpServerValues {
  prefer: boolean
  pool: boolean
  noselect: boolean
  nts: boolean
  ptp: boolean
  interleave: boolean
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
}

const SERVER_PATHS: FieldPaths<NtpServerValues> = {
  prefer: ['prefer'],
  pool: ['pool'],
  noselect: ['noselect'],
  nts: ['nts'],
  ptp: ['ptp'],
  interleave: ['interleave'],
}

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
}

export const ntpPath = () => ['service', 'ntp']
export const ntpServerPath = (name: string) => [...ntpPath(), 'server', name]

export function parseNtp(node: unknown): NtpConfig {
  return { ...readFields(node, BLANK, PATHS), enabled: node !== undefined }
}

export function parseNtpServers(ntp: unknown): NtpServer[] {
  return readEntries<NtpServer, 'name'>(child(ntp, 'server'), {
    id: 'name',
    blank: BLANK_NTP_SERVER,
    fields: SERVER_PATHS,
  })
}

export function ntpToOps(before: NtpValues, after: NtpValues): ConfigOp[] {
  return fieldOps(ntpPath(), before, after, PATHS)
}

/** `before` is undefined for a new server. */
export function ntpServerToOps(name: string, before: NtpServerValues | undefined, after: NtpServerValues): ConfigOp[] {
  const path = ntpServerPath(name)
  const ops = fieldOps(path, before ?? BLANK_NTP_SERVER, after, SERVER_PATHS)
  return before ? ops : [{ op: 'set', path }, ...ops]
}
