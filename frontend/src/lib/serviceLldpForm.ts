import { fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import type { ConfigOp } from './vyosApi'

export const LLDP_MODES = ['disable', 'rx-tx', 'tx', 'rx']
export const LLDP_DATUMS = ['WGS84', 'NAD83', 'MLLW']

export interface LldpInterfaceValues {
  mode: string
  latitude: string
  longitude: string
  altitude: string
  datum: string
  elin: string
}

export interface LldpInterface extends LldpInterfaceValues {
  /** The name of an interface, or "all". */
  name: string
}

export interface LldpValues {
  managementAddresses: string[]
  snmp: boolean
  legacyCdp: boolean
  legacyEdp: boolean
  legacyFdp: boolean
  legacySonmp: boolean
}

export interface LldpConfig extends LldpValues {
  enabled: boolean
}

export const BLANK_LLDP_INTERFACE: LldpInterfaceValues = {
  mode: '',
  latitude: '',
  longitude: '',
  altitude: '',
  datum: '',
  elin: '',
}

const COORDINATES = ['location', 'coordinate-based']

const INTERFACE_PATHS: FieldPaths<LldpInterfaceValues> = {
  mode: ['mode'],
  latitude: [...COORDINATES, 'latitude'],
  longitude: [...COORDINATES, 'longitude'],
  altitude: [...COORDINATES, 'altitude'],
  datum: [...COORDINATES, 'datum'],
  elin: ['location', 'elin'],
}

const BLANK: LldpValues = {
  managementAddresses: [],
  snmp: false,
  legacyCdp: false,
  legacyEdp: false,
  legacyFdp: false,
  legacySonmp: false,
}

const PATHS: FieldPaths<LldpValues> = {
  managementAddresses: ['management-address'],
  snmp: ['snmp'],
  legacyCdp: ['legacy-protocols', 'cdp'],
  legacyEdp: ['legacy-protocols', 'edp'],
  legacyFdp: ['legacy-protocols', 'fdp'],
  legacySonmp: ['legacy-protocols', 'sonmp'],
}

export const lldpPath = () => ['service', 'lldp']
export const lldpInterfacePath = (name: string) => [...lldpPath(), 'interface', name]

export function parseLldp(node: unknown): LldpConfig {
  return { ...readFields(node, BLANK, PATHS), enabled: node !== undefined }
}

export function parseLldpInterfaces(lldp: unknown): LldpInterface[] {
  return readEntries<LldpInterface, 'name'>(child(lldp, 'interface'), {
    id: 'name',
    blank: BLANK_LLDP_INTERFACE,
    fields: INTERFACE_PATHS,
  })
}

export function lldpToOps(before: LldpValues, after: LldpValues): ConfigOp[] {
  return fieldOps(lldpPath(), before, after, PATHS)
}

/** `before` is undefined for a new interface. VyOS rejects an empty
 * `coordinate-based` node. */
export function lldpInterfaceToOps(
  name: string,
  before: LldpInterfaceValues | undefined,
  after: LldpInterfaceValues,
): ConfigOp[] {
  const path = lldpInterfacePath(name)
  const ops = fieldOps(path, before ?? BLANK_LLDP_INTERFACE, after, INTERFACE_PATHS, [COORDINATES])
  return before ? ops : [{ op: 'set', path }, ...ops]
}
