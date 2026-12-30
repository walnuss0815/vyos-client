import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

/** The lists that filter routes. VyOS calls them distribute lists. */
export interface RouteFilter {
  accessIn: string
  accessOut: string
  prefixIn: string
  prefixOut: string
}

export interface InterfaceFilter extends RouteFilter {
  interface: string
}

/** The lists for all interfaces, and further ones for single interfaces. */
export interface RouteFilters extends RouteFilter {
  interfaces: InterfaceFilter[]
}

const PATHS: FieldPaths<RouteFilter> = {
  accessIn: ['access-list', 'in'],
  accessOut: ['access-list', 'out'],
  prefixIn: ['prefix-list', 'in'],
  prefixOut: ['prefix-list', 'out'],
}

const NODES = [['access-list'], ['prefix-list']]

const blankFilter = (): RouteFilter => ({ accessIn: '', accessOut: '', prefixIn: '', prefixOut: '' })
export const blankInterfaceFilter = (): InterfaceFilter => ({ ...blankFilter(), interface: '' })
export const blankRouteFilters = (): RouteFilters => ({ ...blankFilter(), interfaces: [] })

export const isFiltered = ({ interfaces, ...filter }: RouteFilters) =>
  interfaces.length > 0 || Object.values(filter).some(Boolean)

/** `node` is the distribute-list of a routing protocol. */
export function parseRouteFilters(node: unknown): RouteFilters {
  return {
    ...readFields<RouteFilter>(node, blankFilter(), PATHS),
    interfaces: readEntries<InterfaceFilter, 'interface'>(child(node, 'interface'), {
      id: 'interface',
      blank: blankFilter(),
      fields: PATHS,
    }).sort((a, b) => compareNames(a.interface, b.interface)),
  }
}

export function routeFiltersToOps(path: string[], before: RouteFilters, after: RouteFilters): ConfigOp[] {
  if (isFiltered(before) && !isFiltered(after)) return [{ op: 'delete', path }]
  return [
    ...fieldOps<RouteFilter>(path, before, after, PATHS, NODES),
    ...entryOps<InterfaceFilter, 'interface'>({
      path: [...path, 'interface'],
      id: 'interface',
      before: before.interfaces,
      after: after.interfaces,
      blank: blankFilter(),
      fields: PATHS,
      nodes: NODES,
    }),
  ]
}
