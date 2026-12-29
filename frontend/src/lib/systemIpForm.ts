import { entryOps, fieldOps, flagOps, readEntries, readFields, readFlags, type FieldPaths } from './configOps'
import { child } from './configTree'
import { get } from './queuedRows'
import type { ConfigOp } from './vyosApi'
import { ipFamilyToOps, parseIpFamily, VRF_PROTOCOLS, type IpFamilyOptions } from './vrfForm'

/** The sizes that VyOS accepts for the ARP and the neighbor table. */
export const NEIGHBOR_TABLE_SIZES = ['1024', '2048', '4096', '8192', '16384', '32768']

/** The routing protocols whose routes a route map can filter. */
export const SYSTEM_PROTOCOLS = { ipv4: [...VRF_PROTOCOLS.ipv4, 'eigrp'].sort(), ipv6: VRF_PROTOCOLS.ipv6 }

/** The parts of FRR that can answer SNMP requests. */
export const FRR_SNMP: Record<string, string> = {
  zebra: 'Routing table',
  bgpd: 'BGP',
  ospfd: 'OSPF',
  ospf6d: 'OSPFv3',
  ripd: 'RIP',
  isisd: 'IS-IS',
  ldpd: 'LDP',
}

export interface ImportTable {
  table: string
  distance: string
  routeMap: string
}

interface PlainOptions {
  hashPorts: boolean
  hashPortsIpv6: boolean
  skipUnreachable: boolean
  arpTableSize: string
  neighborTableSize: string
  strictDad: boolean
  mssProbing: string
  mssBase: string
  mssFloor: string
  frrProfile: string
  frrDescriptors: string
  frrTimeout: string
  frrBmp: boolean
  frrIrdp: boolean
}

export interface SystemIpOptions extends PlainOptions {
  ipv4: IpFamilyOptions
  ipv6: IpFamilyOptions
  importTables: ImportTable[]
  frrSnmp: string[]
}

const BLANK: PlainOptions = {
  hashPorts: false,
  hashPortsIpv6: false,
  skipUnreachable: false,
  arpTableSize: '',
  neighborTableSize: '',
  strictDad: false,
  mssProbing: '',
  mssBase: '',
  mssFloor: '',
  frrProfile: '',
  frrDescriptors: '',
  frrTimeout: '',
  frrBmp: false,
  frrIrdp: false,
}

const PATHS: FieldPaths<PlainOptions> = {
  hashPorts: ['ip', 'multipath', 'layer4-hashing'],
  hashPortsIpv6: ['ipv6', 'multipath', 'layer4-hashing'],
  skipUnreachable: ['ip', 'multipath', 'ignore-unreachable-nexthops'],
  arpTableSize: ['ip', 'arp', 'table-size'],
  neighborTableSize: ['ipv6', 'neighbor', 'table-size'],
  strictDad: ['ipv6', 'strict-dad'],
  mssProbing: ['ip', 'tcp', 'mss', 'probing'],
  mssBase: ['ip', 'tcp', 'mss', 'base'],
  mssFloor: ['ip', 'tcp', 'mss', 'floor'],
  frrProfile: ['frr', 'profile'],
  frrDescriptors: ['frr', 'descriptors'],
  frrTimeout: ['frr', 'watchfrr-timeout'],
  frrBmp: ['frr', 'bmp'],
  frrIrdp: ['frr', 'irdp'],
}

const IMPORT_TABLES = {
  id: 'table' as const,
  blank: { distance: '', routeMap: '' },
  fields: { distance: ['distance'], routeMap: ['route-map'] },
}

export const parseSystemIp = (system: unknown): SystemIpOptions => ({
  ...readFields(system, BLANK, PATHS),
  ipv4: parseIpFamily(child(system, 'ip')),
  ipv6: parseIpFamily(child(system, 'ipv6')),
  importTables: readEntries<ImportTable, 'table'>(get(system, ['ip', 'import-table']), IMPORT_TABLES),
  frrSnmp: readFlags(get(system, ['frr', 'snmp'])),
})

export const systemIpToOps = (before: SystemIpOptions, after: SystemIpOptions): ConfigOp[] => [
  ...fieldOps<PlainOptions>(['system'], before, after, PATHS),
  ...ipFamilyToOps(['system', 'ip'], before.ipv4, after.ipv4),
  ...ipFamilyToOps(['system', 'ipv6'], before.ipv6, after.ipv6),
  ...entryOps<ImportTable, 'table'>({
    ...IMPORT_TABLES,
    path: ['system', 'ip', 'import-table'],
    before: before.importTables,
    after: after.importTables,
  }),
  ...flagOps(['system', 'frr', 'snmp'], before.frrSnmp, after.frrSnmp),
]

export const usesSystemIp = (system: unknown) =>
  JSON.stringify(parseSystemIp(system)) !== JSON.stringify(parseSystemIp(undefined))
