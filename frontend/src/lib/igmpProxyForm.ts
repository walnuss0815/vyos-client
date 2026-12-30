import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import type { ConfigOp } from './vyosApi'

export interface IgmpProxyInterface {
  name: string
  /** "upstream", "disabled", or "downstream", which is also the default. */
  role: string
  altSubnets: string[]
  whitelist: string[]
  threshold: string
}

export interface IgmpProxySettings {
  interfaces: IgmpProxyInterface[]
  noQuickleave: boolean
}

export interface IgmpProxy extends IgmpProxySettings {
  enabled: boolean
  disabled: boolean
}

const FIELDS: FieldPaths<IgmpProxySettings> = { noQuickleave: ['disable-quickleave'] }

const blankInterface = { role: '', altSubnets: [] as string[], whitelist: [] as string[], threshold: '' }
const INTERFACE = {
  id: 'name' as const,
  blank: blankInterface,
  fields: { role: ['role'], altSubnets: ['alt-subnet'], whitelist: ['whitelist'], threshold: ['threshold'] },
}

export const newIgmpInterface = (role = ''): IgmpProxyInterface => ({ ...blankInterface, name: '', role })

export const igmpProxyPath = () => ['protocols', 'igmp-proxy']

/** Reads the proxy from the configuration below `protocols`. */
export function parseIgmpProxy(protocols: unknown): IgmpProxy {
  const node = child(protocols, 'igmp-proxy')
  return {
    ...readFields<IgmpProxySettings>(node, { interfaces: [], noQuickleave: false }, FIELDS),
    interfaces: readEntries<IgmpProxyInterface, 'name'>(child(node, 'interface'), INTERFACE).sort(
      (a, b) => Number(b.role === 'upstream') - Number(a.role === 'upstream'),
    ),
    enabled: node !== undefined,
    disabled: child(node, 'disable') !== undefined,
  }
}

export function igmpProxyToOps(before: IgmpProxySettings, after: IgmpProxySettings): ConfigOp[] {
  const named = ({ interfaces }: IgmpProxySettings) => interfaces.filter(({ name }) => name.trim())
  return [
    ...entryOps<IgmpProxyInterface, 'name'>({
      path: [...igmpProxyPath(), 'interface'],
      before: named(before),
      after: named(after),
      ...INTERFACE,
    }),
    ...fieldOps(igmpProxyPath(), before, after, FIELDS),
  ]
}

/** What VyOS rejects about the proxy next to PIM for IPv4. */
export function igmpProxyConflict(protocols: unknown): string[] {
  const { enabled, disabled } = parseIgmpProxy(protocols)
  return enabled && !disabled && child(protocols, 'pim') !== undefined
    ? ['The IGMP proxy and PIM are both configured, and VyOS runs only one of them. Pause or remove the IGMP proxy, or remove PIM.']
    : []
}

/** What VyOS rejects about the interfaces as a whole. */
export function igmpInterfacesError(interfaces: IgmpProxyInterface[]): string | undefined {
  const upstream = interfaces.filter(({ role }) => role === 'upstream').length
  if (upstream === 0) return 'One interface has to lead to the provider.'
  if (upstream > 1) return 'Only one interface can lead to the provider.'
  if (interfaces.length < 2) return 'Add an interface where devices watch.'
}
