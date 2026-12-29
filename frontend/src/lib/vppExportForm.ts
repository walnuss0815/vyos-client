import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import { ipAddressError } from './fieldChecks'
import { sflowPath } from './trafficExportForm'
import type { ConfigOp } from './vyosApi'
import { vppPath } from './vppForm'

// --- IPFIX -----------------------------------------------------------------------

export const ipfixPath = (...rest: string[]) => vppPath('ipfix', ...rest)

interface IpfixInterface {
  name: string
  direction: string
  variant: string
}

interface IpfixCollector {
  address: string
  port: string
  sourceAddress: string
  templateInterval: string
  pathMtu: string
  checksum: boolean
}

interface IpfixFields {
  layers: string[]
  activeTimeout: string
  inactiveTimeout: string
}

export interface IpfixValues extends IpfixFields {
  interfaces: IpfixInterface[]
  collectors: IpfixCollector[]
}

const IPFIX_BLANK: IpfixFields = { layers: [], activeTimeout: '', inactiveTimeout: '' }
const IPFIX_PATHS: FieldPaths<IpfixFields> = {
  layers: ['flowprobe-record'],
  activeTimeout: ['active-timeout'],
  inactiveTimeout: ['inactive-timeout'],
}

const INTERFACES = {
  id: 'name' as const,
  blank: { direction: '', variant: '' },
  fields: { direction: ['direction'], variant: ['flow-variant'] },
}

const COLLECTORS = {
  id: 'address' as const,
  blank: { port: '', sourceAddress: '', templateInterval: '', pathMtu: '', checksum: false },
  fields: {
    port: ['port'],
    sourceAddress: ['source-address'],
    templateInterval: ['template-interval'],
    pathMtu: ['path-mtu'],
    checksum: ['udp-checksum'],
  },
}

export const blankIpfixInterface = (): IpfixInterface => ({ name: '', ...INTERFACES.blank })
export const blankIpfixCollector = (): IpfixCollector => ({ address: '', ...COLLECTORS.blank })

export function parseIpfix(vpp: unknown): IpfixValues & { enabled: boolean } {
  const node = child(vpp, 'ipfix')
  return {
    ...readFields(node, IPFIX_BLANK, IPFIX_PATHS),
    enabled: node !== undefined,
    interfaces: readEntries<IpfixInterface, 'name'>(child(node, 'interface'), INTERFACES),
    collectors: readEntries<IpfixCollector, 'address'>(child(node, 'collector'), COLLECTORS),
  }
}

export const ipfixToOps = (before: IpfixValues, after: IpfixValues): ConfigOp[] => [
  ...fieldOps<IpfixFields>(ipfixPath(), before, after, IPFIX_PATHS),
  ...entryOps<IpfixInterface, 'name'>({
    ...INTERFACES,
    path: ipfixPath('interface'),
    before: before.interfaces,
    after: after.interfaces,
  }),
  ...entryOps<IpfixCollector, 'address'>({
    ...COLLECTORS,
    path: ipfixPath('collector'),
    before: before.collectors,
    after: after.collectors,
  }),
]

/** VyOS compares them, also with the values that it uses by itself. */
export function timeoutsError({ activeTimeout, inactiveTimeout }: IpfixFields): string | undefined {
  const [active, inactive] = [activeTimeout.trim() || '15', inactiveTimeout.trim() || '120']
  if (Number(active) > Number(inactive)) return `Not longer than for quiet connections: ${inactive}.`
}

export function collectorSourceError({ address, sourceAddress }: IpfixCollector): string | undefined {
  const family = address.trim() ? (address.includes(':') ? 'IPv6' : 'IPv4') : undefined
  return ipAddressError(sourceAddress, family)
}

// --- sFlow -----------------------------------------------------------------------

export const vppSflowPath = (...rest: string[]) => vppPath('sflow', ...rest)

export interface VppSflow {
  interfaces: string[]
  headerBytes: string
}

const SFLOW_PATHS: FieldPaths<VppSflow> = { interfaces: ['interface'], headerBytes: ['header-bytes'] }

export const SFLOW_HEADERS = ['64', '96', '128', '160', '192', '224', '256']

export function parseVppSflow(vpp: unknown): VppSflow & { enabled: boolean } {
  const node = child(vpp, 'sflow')
  return { ...readFields(node, { interfaces: [], headerBytes: '' }, SFLOW_PATHS), enabled: node !== undefined }
}

/** Also lets the sFlow service of the router take the samples of VPP, unless
 * it already does. */
export const vppSflowToOps =
  (takesVpp: boolean) =>
  (before: VppSflow, after: VppSflow): ConfigOp[] => {
    const ops = fieldOps(vppSflowPath(), before, after, SFLOW_PATHS)
    return ops.length > 0 && !takesVpp ? [{ op: 'set', path: sflowPath('vpp') }, ...ops] : ops
  }
