import { asArray, isRecord } from './configTree'
import { titleOf } from './interfaceUses'
import type { PolicyNode } from './policyParse'

/** The last words of a path that only say in which direction a list works. */
const DIRECTIONS = ['import', 'export', 'in', 'out', 'vrf', 'vpn']

const ROUTE_MAP_LEAVES = [
  'route-map',
  'call',
  'advertise-map',
  'exist-map',
  'non-exist-map',
  'unsuppress-map',
]
const ACCESS_LIST_LEAVES = [
  'access-list',
  'distribute-list',
  'filter-access-list',
  'neighbor-access-list',
  // Of an OSPF area.
  'import-list',
  'export-list',
]

/** Everything in the configuration that uses a list or route map, such as
 * "Protocols: BGP neighbor 192.0.2.1". */
export function policyUses(config: unknown, node: PolicyNode, name: string): string[] {
  const uses = new Set<string>()

  function walk(value: unknown, path: string[]) {
    if (!isRecord(value)) {
      if (kindAt(path) === node && asArray(value).includes(name)) uses.add(titleOf(path))
      return
    }
    // Two options have the list as the name of an entry.
    const isNamed = isTagged(path) && kindAt(path) === node
    for (const [key, child] of Object.entries(value)) {
      if (isNamed && key === name) uses.add(titleOf(path))
      // A route map can't call itself.
      if (path[0] !== 'policy' || path.length !== 2 || path[1] !== node || key !== name) walk(child, [...path, key])
    }
  }

  walk(config, [])
  return [...uses]
}

const isTagged = (path: string[]) =>
  (path.at(-1) === 'access-list' && path.at(-2) === 'ospf') || (path.at(-1) === 'prefix-list' && path.at(-2) === 'remote')

/** What kind of list or route map the option at `path` expects, if any. */
function kindAt(path: string[]): PolicyNode | undefined {
  const end = path.findLastIndex((key) => !DIRECTIONS.includes(key))
  const [parent, key] = [path[end - 1], path[end]]
  // The names of route maps, rules and VRFs say nothing about the kind.
  const inRouteMap = path[0] === 'policy' && path[1] === 'route-map'
  const scope = path.slice(path[0] === 'vrf' ? 3 : inRouteMap ? 5 : 0, end)
  const family = scope.indexOf('address-family')
  const ipv6 =
    family >= 0
      ? scope[family + 1]?.startsWith('ipv6')
      : scope.some((word) => ['ipv6', 'ripng', 'ospfv3', 'pim6'].includes(word))

  if (path[0] === 'policy' && !inRouteMap) return
  if (ROUTE_MAP_LEAVES.includes(key)) return 'route-map'
  if (ACCESS_LIST_LEAVES.includes(key)) return ipv6 ? 'access-list6' : 'access-list'
  if (key?.endsWith('access-list6')) return 'access-list6'
  if (key === 'prefix-list') return ipv6 ? 'prefix-list6' : 'prefix-list'
  if (key === 'prefix-list6') return 'prefix-list6'
  if (key === 'filter-list') return 'as-path-list'
  if (!inRouteMap) return
  if (parent === 'match' && key === 'as-path') return 'as-path-list'
  if (parent === 'match' && key === 'extcommunity') return 'extcommunity-list'
  if (key === 'community-list' || (parent === 'community' && key === 'delete')) return 'community-list'
  if (key === 'large-community-list' || (parent === 'large-community' && key === 'delete')) return 'large-community-list'
}
