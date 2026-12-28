import { asString, child, childEntries } from './configTree'
import { fieldOps } from './configOps'
import type { StaticRoute } from './staticRouteForm'
import { DISCARD_KINDS, isDefaultRoute, tablePath } from './staticRouteForm'
import type { ConfigOp } from './vyosApi'

/** A routing table besides the main one, for the traffic that a policy sends
 * there. */
export interface RoutingTable {
  number: string
  description: string
}

/** Reads the tables from the configuration below `protocols`. */
export const parseRoutingTables = (protocols: unknown): RoutingTable[] =>
  childEntries(child(protocols, 'static'), 'table').map(([number, raw]) => ({
    number,
    description: asString(child(raw, 'description')) ?? '',
  }))

/** Such as "100 (VPN)". */
export function tableLabel(number: string, tables: RoutingTable[]): string {
  const description = tables.find((table) => table.number === number)?.description
  return description ? `${number} (${description})` : number
}

export function tableToOps(table: string, before: string | undefined, description: string): ConfigOp[] {
  const ops = fieldOps(tablePath(table), { description: before ?? '' }, { description }, { description: ['description'] })
  return before === undefined && ops.length === 0 ? [{ op: 'set', path: tablePath(table) }] : ops
}

/** What happens to traffic for which a table has no working route: Linux then
 * goes on with the main one. */
export type TableState = 'empty' | 'partial' | 'fallback' | 'complete'

/** `routes` are those of one family in the table. */
export function tableState(routes: StaticRoute[]): TableState {
  const discards = (route: StaticRoute) =>
    DISCARD_KINDS.some((kind) => route[kind].active && !route.disabledDiscards.includes(kind))
  const works = (route: StaticRoute) =>
    discards(route) ||
    route.dhcpInterfaces.length > 0 ||
    [...route.nextHops, ...route.interfaces].some((path) => !path.disabled)

  const working = routes.filter(works)
  if (working.length === 0) return 'empty'
  const defaultRoute = working.find((route) => isDefaultRoute(route.destination))
  if (!defaultRoute) return 'partial'
  return discards(defaultRoute) ? 'complete' : 'fallback'
}

export const TABLE_STATES: Record<TableState, string> = {
  empty: 'No routes: the traffic takes the normal route',
  partial: 'No default route: everything else takes the normal route',
  fallback: 'If the path of the default route is down, the traffic takes the normal route',
  complete: 'The traffic never takes the normal route',
}
