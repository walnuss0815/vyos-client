import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

export const NDP_PROXY_MODES = ['static', 'auto', 'interface']

export interface NdpProxyPrefix {
  prefix: string
  mode: string
  /** Only for the mode "interface". */
  interface: string
  disabled: boolean
}

export interface NdpProxyInterfaceValues {
  prefixes: NdpProxyPrefix[]
  enableRouterBit: boolean
  timeout: string
  ttl: string
  disabled: boolean
}

export interface NdpProxyInterface extends NdpProxyInterfaceValues {
  name: string
}

export interface NdpProxySettings {
  routeRefresh: string
}

export const BLANK_NDP_PROXY_INTERFACE: NdpProxyInterfaceValues = {
  prefixes: [],
  enableRouterBit: false,
  timeout: '',
  ttl: '',
  disabled: false,
}

const INTERFACE_PATHS: FieldPaths<NdpProxyInterfaceValues> = {
  enableRouterBit: ['enable-router-bit'],
  timeout: ['timeout'],
  ttl: ['ttl'],
  disabled: ['disable'],
}

const PREFIX = {
  id: 'prefix' as const,
  blank: { mode: '', interface: '', disabled: false },
  fields: { mode: ['mode'], interface: ['interface'], disabled: ['disable'] },
}

const SETTINGS_PATHS: FieldPaths<NdpProxySettings> = { routeRefresh: ['route-refresh'] }

export const ndpProxyPath = () => ['service', 'ndp-proxy']
export const ndpProxyInterfacePath = (name: string) => [...ndpProxyPath(), 'interface', name]

export function parseNdpProxyInterfaces(ndpProxy: unknown): NdpProxyInterface[] {
  return childEntries(ndpProxy, 'interface').map(([name, node]) => ({
    ...readFields(node, BLANK_NDP_PROXY_INTERFACE, INTERFACE_PATHS),
    name,
    prefixes: readEntries<NdpProxyPrefix, 'prefix'>(child(node, 'prefix'), PREFIX),
  }))
}

/** On while there is an interface: without any, it does nothing. */
export function parseNdpProxy(node: unknown): NdpProxySettings & { enabled: boolean } {
  return {
    ...readFields(node, { routeRefresh: '' }, SETTINGS_PATHS),
    enabled: childEntries(node, 'interface').length > 0,
  }
}

export function ndpProxySettingsToOps(before: NdpProxySettings, after: NdpProxySettings): ConfigOp[] {
  return fieldOps(ndpProxyPath(), before, after, SETTINGS_PATHS)
}

/** `before` is undefined for a new interface. */
export function ndpProxyInterfaceToOps(
  name: string,
  before: NdpProxyInterfaceValues | undefined,
  after: NdpProxyInterfaceValues,
): ConfigOp[] {
  const path = ndpProxyInterfacePath(name)
  const old = before ?? BLANK_NDP_PROXY_INTERFACE
  const ops = [
    ...fieldOps(path, old, after, INTERFACE_PATHS),
    ...entryOps<NdpProxyPrefix, 'prefix'>({
      path: [...path, 'prefix'],
      before: old.prefixes,
      // VyOS rejects an interface for the other modes.
      after: after.prefixes.map((entry) => (entry.mode === 'interface' ? entry : { ...entry, interface: '' })),
      ...PREFIX,
    }),
  ]
  return before ? ops : [{ op: 'set', path }, ...ops]
}
