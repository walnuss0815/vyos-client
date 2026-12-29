import { useMemo } from 'react'
import { keptEntries } from '../lib/formFields'
import { parseVrfs, vrfPath } from '../lib/interfaceParse'
import { parseRoutingTables, tableState } from '../lib/routingTables'
import { parseStaticRoutes, staticRoutePath, tablePath, type RouteFamily } from '../lib/staticRouteForm'
import { useQueuedConfig } from './useQueuedConfig'

/** The routing tables besides the main one, as they will be after the commit,
 * with their static routes. */
export function useRoutingTables() {
  const protocols = useQueuedConfig('protocols')
  const vrf = useQueuedConfig('vrf')
  const { rows, loaded, isError } = protocols
  const { rows: vrfRows } = vrf

  return useMemo(() => {
    const tables = rows(parseRoutingTables, ({ number }) => tablePath(number))
    const vrfs = keptEntries(vrfRows(parseVrfs, ({ name }) => vrfPath(name)))
    const routesOf = (table: string | undefined, family: RouteFamily) =>
      rows(
        (tree) => parseStaticRoutes(tree, family, table),
        ({ destination }) => staticRoutePath(['protocols'], family, destination, table),
      )
    return {
      loaded,
      isError,
      tables,
      /** Of a table, or without one the normal ones. */
      routesOf,
      /** What a table does with traffic, see tableState. */
      stateOf: (table: string, family: RouteFamily) => tableState(keptEntries(routesOf(table, family))),
      /** The VRF that a table belongs to, if any: its routes are elsewhere. */
      vrfOf: (table: string) => vrfs.find((other) => other.table === table)?.name,
      hasVrfs: vrfs.length > 0,
    }
  }, [rows, vrfRows, loaded, isError])
}
