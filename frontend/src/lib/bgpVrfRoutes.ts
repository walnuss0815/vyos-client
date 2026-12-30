import { BGP_FAMILIES, type BgpFamily } from './bgpForm'
import { asArray, child, childEntries, isRecord } from './configTree'

/** The name that VyOS has for the router itself in a list of VRFs. */
export const ROUTER = 'default'

const nameOf = (vrf: string) => (vrf === ROUTER ? 'The router itself' : `VRF ${vrf}`)

/** The BGP of the router and of each VRF, as it is in the configuration. */
export type BgpByVrf = Record<string, unknown>

export function parseBgpByVrf(protocols: unknown, vrf: unknown): BgpByVrf {
  const all: [string, unknown][] = [[ROUTER, protocols]]
  for (const [name, options] of childEntries(vrf, 'name')) all.push([name, child(options, 'protocols')])
  return Object.fromEntries(all.map(([name, node]) => [name, child(node, 'bgp')]).filter(([, bgp]) => bgp !== undefined))
}

const familyNode = (bgp: unknown, family: BgpFamily) => child(child(bgp, 'address-family'), `${family}-unicast`)

const importsOf = (bgp: unknown, family: BgpFamily) => asArray(child(child(familyNode(bgp, family), 'import'), 'vrf'))

const isUsed = (node: unknown) => isRecord(node) && Object.keys(node).length > 0

/** The VRFs that take over routes of `vrf`. VyOS rejects its deletion then. */
export const importersOf = (bgps: BgpByVrf, vrf: string, families = BGP_FAMILIES.map(({ key }) => key)) =>
  Object.keys(bgps).filter(
    (name) => name !== vrf && families.some((family) => importsOf(bgps[name], family).includes(vrf)),
  )

/** Why VyOS rejects the import of routes from one of the VRFs. */
export function importError(bgps: BgpByVrf, family: BgpFamily, sources: string[]): string | undefined {
  const vpn = sources.find((source) => {
    const node = familyNode(bgps[source], family)
    return isUsed(child(node, 'rd')) || isUsed(child(node, 'route-target'))
  })
  return vpn && `${nameOf(vpn)} exchanges routes with VPNs. VyOS does not allow both.`
}

/** What VyOS rejects together with a route distinguisher or targets. */
export function importedError(bgps: BgpByVrf, family: BgpFamily, vrf: string): string | undefined {
  const [importer] = importersOf(bgps, vrf, [family])
  return importer && `${nameOf(importer)} takes over routes from here. VyOS does not allow both.`
}

export interface MissingStep {
  text: string
  /** The page to do it on. */
  to: string
}

export const bgpPage = (tab: string, vrf: string) =>
  `/protocols/bgp/${tab}${vrf === ROUTER ? '' : `?vrf=${encodeURIComponent(vrf)}`}`

/** What is still missing until the routes from `sources` are of use in `vrf`.
 * VyOS accepts all of it without a word. */
export function missingForImport(bgps: BgpByVrf, vrf: string, family: BgpFamily, sources: string[]): MissingStep[] {
  const label = family === 'ipv4' ? 'IPv4' : 'IPv6'
  return sources
    .filter((source) => source !== vrf)
    .flatMap((source) => {
      const to = bgpPage('networks', source)
      const bgp = bgps[source]
      if (bgp === undefined) return [{ text: `${nameOf(source)} has no BGP yet. Switch it on there.`, to }]
      const node = familyNode(bgp, family)
      const redistributes = isUsed(child(node, 'redistribute'))
      const hasNetworks = isUsed(child(node, 'network'))
      const canLearn = ['neighbor', 'listen'].some((key) => isUsed(child(bgp, key))) || importsOf(bgp, family).length > 0
      return [
        ...(!redistributes && !hasNetworks && !canLearn
          ? [{ text: `${nameOf(source)} has no ${label} routes in BGP yet. Add "connected" to its redistribution.`, to }]
          : []),
        ...(source === ROUTER && hasNetworks && !redistributes
          ? [
              {
                text: `The ${label} networks of the router itself don't work in a VRF. Add "connected" or "static" to its redistribution instead.`,
                to,
              },
            ]
          : []),
        ...(!importsOf(bgp, family).includes(vrf)
          ? [{ text: `${nameOf(source)} doesn't take over ${label} routes from here, so answers can't find the way back.`, to }]
          : []),
      ]
    })
}
