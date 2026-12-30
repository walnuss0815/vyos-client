import type { FieldPaths } from './configOps'
import {
  BLANK_DHCP_OPTIONS,
  DHCP_OPTION_PATHS,
  entryWithDhcpOptionsOps,
  readEntriesWithDhcpOptions,
  textError,
  type DhcpOptions,
} from './dhcpOptions'
import { child } from './configTree'
import { dhcpServerPath } from './serviceDhcpServerForm'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

/** Devices that say the same about themselves, and what they get. */
export interface DhcpClass extends DhcpOptions {
  name: string
  disabled: boolean
  /** Either a part of the text, or all of it. */
  vendorPart: string
  vendorExact: string
  hostNamePart: string
  hostNameExact: string
  /** Added by a relay or a switch. */
  circuitId: string
  remoteId: string
}

const BLANK: Omit<DhcpClass, 'name'> = {
  ...BLANK_DHCP_OPTIONS,
  disabled: false,
  vendorPart: '',
  vendorExact: '',
  hostNamePart: '',
  hostNameExact: '',
  circuitId: '',
  remoteId: '',
}

export const BLANK_DHCP_CLASS: DhcpClass = { ...BLANK, name: '' }

const CLASS_PATHS: FieldPaths<Omit<DhcpClass, 'name'>> = {
  ...DHCP_OPTION_PATHS,
  disabled: ['disable'],
  vendorPart: ['vendor-class-id', 'substring', 'value'],
  vendorExact: ['vendor-class-id', 'value'],
  hostNamePart: ['hostname', 'substring', 'value'],
  hostNameExact: ['hostname', 'value'],
  circuitId: ['relay-agent-information', 'circuit-id'],
  remoteId: ['relay-agent-information', 'remote-id'],
}

const CLASS = { id: 'name' as const, blank: BLANK, fields: CLASS_PATHS }

const classesPath = (base: string[]) => [...dhcpServerPath(base), 'client-class']

export const dhcpClassPath = (base: string[], name: string) => [...classesPath(base), name]

export const parseDhcpClasses = (service: unknown): DhcpClass[] =>
  readEntriesWithDhcpOptions<DhcpClass>(child(child(service, 'dhcp-server'), 'client-class'), CLASS).sort((a, b) =>
    compareNames(a.name, b.name),
  )

export function dhcpClassToOps(base: string[], before: DhcpClass | undefined, after: DhcpClass): ConfigOp[] {
  return entryWithDhcpOptionsOps<DhcpClass>({
    path: classesPath(base),
    before: before ? [before] : [],
    after: [after],
    ...CLASS,
    // VyOS rejects each of them without a value in it.
    nodes: [
      ['vendor-class-id', 'substring'],
      ['vendor-class-id'],
      ['hostname', 'substring'],
      ['hostname'],
      ['relay-agent-information'],
    ],
  })
}

/** What the devices of a class have in common, as a text for each condition. */
export function describeDhcpClass(values: DhcpClass): string[] {
  const conditions = [
    ['vendor class contains', values.vendorPart],
    ['vendor class is', values.vendorExact],
    ['host name contains', values.hostNamePart],
    ['host name is', values.hostNameExact],
    ['circuit ID is', values.circuitId],
    ['remote ID is', values.remoteId],
  ]
  return conditions.filter(([, text]) => text.trim()).map(([label, text]) => `${label} ${text}`)
}

export function classPartError(input: string): string | undefined {
  if (input.trim().startsWith('0x')) return 'Bytes like 0x1a2b only work for the whole text, not for a part of it.'
  return textError(input)
}

export function classExactError(input: string): string | undefined {
  if (input.trim().startsWith('0x') && !/^0x[\da-f]+$/i.test(input.trim())) {
    return 'After 0x, use only the digits 0 to 9 and a to f.'
  }
  return textError(input)
}
