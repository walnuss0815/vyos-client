import { bgpPath, vrfOf } from './bgpForm'
import { bgpPage, ROUTER, type MissingStep } from './bgpVrfRoutes'
import { entryOps, fieldOps, readEntries, readFields, type EntryOpsOptions, type FieldPaths } from './configOps'
import { asString, child, childEntries, isRecord } from './configTree'
import type { ConfigOp } from './vyosApi'
import { vxlanFormat } from './vxlanForm'

/** The settings of one network number (VNI). */
export interface EvpnVni {
  vni: string
  rd: string
  targetsBoth: string[]
  targetsImport: string[]
  targetsExport: string[]
  advertiseGateway: boolean
  advertiseSvi: boolean
}

interface EvpnFields extends Omit<EvpnVni, 'vni'> {
  advertiseAll: boolean
  targetsAutomatic: boolean
  siteOfOrigin: string
  floodingOff: boolean
  floodingReplicate: boolean

  advertiseIpv4: boolean
  advertiseIpv4RouteMap: string
  advertiseIpv6: boolean
  advertiseIpv6RouteMap: string
  defaultIpv4: boolean
  defaultIpv6: boolean
  /** Only in a VRF. */
  primaryAddress: string

  noEadReceive: boolean
  noEadSend: boolean
  eadLimit: string
  eadTargets: string[]
}

export interface BgpEvpn extends EvpnFields {
  vnis: EvpnVni[]
}

const COMMON_PATHS: FieldPaths<Omit<EvpnVni, 'vni'>> = {
  rd: ['rd'],
  targetsBoth: ['route-target', 'both'],
  targetsImport: ['route-target', 'import'],
  targetsExport: ['route-target', 'export'],
  advertiseGateway: ['advertise-default-gw'],
  advertiseSvi: ['advertise-svi-ip'],
}

const PATHS: FieldPaths<EvpnFields> = {
  ...COMMON_PATHS,
  advertiseAll: ['advertise-all-vni'],
  targetsAutomatic: ['rt-auto-derive'],
  siteOfOrigin: ['mac-vrf', 'soo'],
  floodingOff: ['flooding', 'disable'],
  floodingReplicate: ['flooding', 'head-end-replication'],
  advertiseIpv4: ['advertise', 'ipv4', 'unicast'],
  advertiseIpv4RouteMap: ['advertise', 'ipv4', 'unicast', 'route-map'],
  advertiseIpv6: ['advertise', 'ipv6', 'unicast'],
  advertiseIpv6RouteMap: ['advertise', 'ipv6', 'unicast', 'route-map'],
  defaultIpv4: ['default-originate', 'ipv4'],
  defaultIpv6: ['default-originate', 'ipv6'],
  primaryAddress: ['advertise-pip'],
  noEadReceive: ['disable-ead-evi-rx'],
  noEadSend: ['disable-ead-evi-tx'],
  eadLimit: ['ead-es-frag', 'evi-limit'],
  eadTargets: ['ead-es-route-target', 'export'],
}

const NODES = [
  ['route-target'],
  ['mac-vrf'],
  ['flooding'],
  ['advertise'],
  ['advertise', 'ipv4'],
  ['advertise', 'ipv6'],
  ['default-originate'],
  ['ead-es-frag'],
  ['ead-es-route-target'],
]

const blankCommon = (): Omit<EvpnVni, 'vni'> => ({
  rd: '',
  targetsBoth: [],
  targetsImport: [],
  targetsExport: [],
  advertiseGateway: false,
  advertiseSvi: false,
})

export const blankEvpnVni = (): EvpnVni => ({ vni: '', ...blankCommon() })

export const blankBgpEvpn = (): BgpEvpn => ({
  ...blankCommon(),
  advertiseAll: false,
  targetsAutomatic: false,
  siteOfOrigin: '',
  floodingOff: false,
  floodingReplicate: false,
  advertiseIpv4: false,
  advertiseIpv4RouteMap: '',
  advertiseIpv6: false,
  advertiseIpv6RouteMap: '',
  defaultIpv4: false,
  defaultIpv6: false,
  primaryAddress: '',
  noEadReceive: false,
  noEadSend: false,
  eadLimit: '',
  eadTargets: [],
  vnis: [],
})

const VNIS: Pick<EntryOpsOptions<EvpnVni, 'vni'>, 'id' | 'blank' | 'fields' | 'nodes'> = {
  id: 'vni',
  blank: blankCommon(),
  fields: COMMON_PATHS,
  nodes: [['route-target']],
}

export const bgpEvpnPath = (root: string[]) => bgpPath(root, 'address-family', 'l2vpn-evpn')

export function parseBgpEvpn(protocols: unknown): BgpEvpn {
  const node = ['bgp', 'address-family', 'l2vpn-evpn'].reduce(child, protocols)
  return { ...blankBgpEvpn(), ...readFields<EvpnFields>(node, blankBgpEvpn(), PATHS), vnis: readEntries(child(node, 'vni'), VNIS) }
}

export function bgpEvpnToOps(root: string[], before: BgpEvpn, values: BgpEvpn): ConfigOp[] {
  const path = bgpEvpnPath(root)
  const after = {
    ...values,
    ...(!values.advertiseIpv4 && { advertiseIpv4RouteMap: '' }),
    ...(!values.advertiseIpv6 && { advertiseIpv6RouteMap: '' }),
  }
  const hasVnis = before.vnis.length > 0 || after.vnis.length > 0
  return [
    ...fieldOps<EvpnFields>(path, before, after, PATHS, hasVnis ? NODES : [[], ...NODES]),
    ...entryOps<EvpnVni, 'vni'>({ path: [...path, 'vni'], before: before.vnis, after: after.vnis, ...VNIS }),
  ]
}

/** What the neighbors of a VRF get as single routes instead of a whole
 * network: this needs a VNI of its own for the VRF. */
export const announcesRoutes = (evpn: BgpEvpn) =>
  evpn.advertiseIpv4 || evpn.advertiseIpv6 || evpn.defaultIpv4 || evpn.defaultIpv6

/** Whether other routers lose networks that this one announces now. */
export const stopsAnnouncing = (before: BgpEvpn, after: BgpEvpn) =>
  (['advertiseAll', 'advertiseIpv4', 'advertiseIpv6', 'defaultIpv4', 'defaultIpv6'] as const).some(
    (key) => before[key] && !after[key],
  )

// --- what else EVPN needs --------------------------------------------------------

interface Overlay {
  name: string
  /** Empty if the VLANs of its bridge have the numbers. */
  vni: string
  source: string
  noLearning: boolean
  /** Whether it carries the network with this number. */
  carries: (vni: number) => boolean
  bridge?: { name: string; vrf: string }
}

function parseOverlays(interfaces: unknown): Overlay[] {
  return childEntries(interfaces, 'vxlan').map(([name, node]) => {
    const { vni, mappings, source, noLearning } = vxlanFormat.parse(node)
    const [bridge, options] =
      childEntries(interfaces, 'bridge').find(([, bridge]) => {
        const members = child(child(bridge, 'member'), 'interface')
        return isRecord(members) && name in members
      }) ?? []
    return {
      name,
      vni,
      source,
      noLearning,
      carries: (number) =>
        [vni, ...mappings.map((mapping) => mapping.vni)].some((range) => {
          const [from, to = from] = range.split('-').map(Number)
          return range !== '' && from <= number && number <= to
        }),
      bridge: bridge === undefined ? undefined : { name: bridge, vrf: asString(child(options, 'vrf')) ?? '' },
    }
  })
}

const VXLAN = '/interfaces/more/vxlan'
const BRIDGE = '/interfaces/bridge'

interface EvpnSurroundings {
  root: string[]
  /** The configuration after the commit. */
  interfaces: unknown
  /** The number of the VRF, if it has one. */
  vrfVni: string
  /** Whether the BGP of the router itself announces all networks. */
  routerAdvertises: boolean
}

const missingFor = ({ name, source, bridge }: Overlay): MissingStep[] => [
  ...(source ? [] : [{ text: `${name} needs a local address. Other routers send to it.`, to: VXLAN }]),
  ...(bridge ? [] : [{ text: `${name} has to be in a bridge.`, to: BRIDGE }]),
]

/** What is still missing until the settings have an effect. VyOS accepts all of
 * it without a word. */
export function missingForEvpn(evpn: BgpEvpn, { root, interfaces, vrfVni, routerAdvertises }: EvpnSurroundings): MissingStep[] {
  const vrf = vrfOf(root)
  const overlays = parseOverlays(interfaces)
  const numbers = evpn.vnis.map(({ vni }) => vni.trim()).filter(Boolean)

  // VyOS 2025.11 accepts them, but its routing service doesn't.
  if (vrf && routerAdvertises && numbers.length > 0) {
    return [{ text: 'The router itself already announces all networks, so remove the numbers here.', to: bgpPage('networks', vrf) }]
  }

  const steps = numbers
    .filter((vni) => !overlays.some((overlay) => overlay.carries(Number(vni))))
    .map((vni): MissingStep => ({ text: `No VXLAN interface has the number ${vni}.`, to: VXLAN }))

  if (evpn.advertiseAll) {
    if (overlays.length === 0) steps.push({ text: 'There is no VXLAN interface yet.', to: VXLAN })
    steps.push(...overlays.flatMap(missingFor))
    for (const { name } of overlays.filter(({ noLearning }) => !noLearning)) {
      steps.push({ text: `${name} should not learn addresses by itself, because EVPN tells them.`, to: VXLAN })
    }
  }

  if (vrf && announcesRoutes(evpn)) {
    if (!routerAdvertises && !evpn.advertiseAll) {
      steps.push({ text: 'The router itself has to announce its VXLAN networks.', to: bgpPage('networks', ROUTER) })
    }
    const overlay = overlays.find(({ carries }) => vrfVni !== '' && carries(Number(vrfVni)))
    if (!vrfVni) steps.push({ text: `VRF ${vrf} needs a number (VNI) for its routes.`, to: '/interfaces/vrfs' })
    else if (!overlay) steps.push({ text: `No VXLAN interface has the number ${vrfVni} of the VRF.`, to: VXLAN })
    else {
      steps.push(...missingFor(overlay))
      if (overlay.vni && overlay.bridge && overlay.bridge.vrf !== vrf) {
        steps.push({ text: `The bridge ${overlay.bridge.name} of ${overlay.name} has to be in VRF ${vrf}.`, to: BRIDGE })
      }
    }
  }
  return steps
}
