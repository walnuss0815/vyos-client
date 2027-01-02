import { entryOps, readEntries, type FieldPaths } from './configOps'
import { asString, child, childEntries } from './configTree'
import { formatWith, type InterfaceFormat } from './interfaceConfigForm'
import type { InterfaceOptions } from './interfaceOptions'
import { interfaceNode } from './interfaceParse'
import {
  blankOverlay,
  familyError,
  LARGEST_VNI,
  lowerMtuError,
  overlayErrors,
  overlayMtuError,
  OVERLAY_PATHS,
  type OverlayFields,
} from './overlayForm'

/** A VLAN of the bridge, or a range of them, and its number in the VXLAN. */
export interface VlanMapping {
  vlan: string
  vni: string
  description: string
}

interface OwnFields extends OverlayFields {
  remotes: string[]
  source: string
  sourceInterface: string
  group: string
  external: boolean
  vniFilter: boolean
  noLearning: boolean
  neighborSuppress: boolean
  gbp: boolean
  gpe: boolean
}

export type VxlanValues = InterfaceOptions & OwnFields & { mappings: VlanMapping[] }

const PATHS: FieldPaths<OwnFields> = {
  ...OVERLAY_PATHS,
  remotes: ['remote'],
  source: ['source-address'],
  sourceInterface: ['source-interface'],
  group: ['group'],
  external: ['parameters', 'external'],
  vniFilter: ['parameters', 'vni-filter'],
  noLearning: ['parameters', 'nolearning'],
  neighborSuppress: ['parameters', 'neighbor-suppress'],
  gbp: ['gbp'],
  gpe: ['gpe'],
}
const single = formatWith<OwnFields>(
  {
    ...blankOverlay,
    remotes: [],
    source: '',
    sourceInterface: '',
    group: '',
    external: false,
    vniFilter: false,
    noLearning: false,
    neighborSuppress: false,
    gbp: false,
    gpe: false,
  },
  PATHS,
)
const MAPPING = {
  id: 'vlan' as const,
  blank: { vni: '', description: '' },
  fields: { vni: ['vni'], description: ['description'] },
}

export const vxlanFormat: InterfaceFormat<VxlanValues> = {
  blank: { ...single.blank, mappings: [] },
  parse: (node) => ({
    ...single.parse(node),
    mappings: readEntries<VlanMapping, 'vlan'>(child(node, 'vlan-to-vni'), MAPPING),
  }),
  toOps: (path, before, after) => [
    ...single.toOps(path, before, after),
    ...entryOps<VlanMapping, 'vlan'>({
      path: [...path, 'vlan-to-vni'],
      before: before?.mappings ?? [],
      after: after.mappings,
      ...MAPPING,
    }),
  ],
}

type Errors = Partial<Record<keyof VxlanValues, string>>

const endsOf = ({ remotes, source, group }: VxlanValues) => [...remotes, source, group].map((end) => end.trim()).filter(Boolean)
const portOf = ({ port }: VxlanValues) => Number(port.trim() || '4789')
const isIpv6 = (vxlan: VxlanValues) => endsOf(vxlan).some((end) => end.includes(':'))

/** What a VXLAN interface still needs before VyOS accepts it. */
export function vxlanMissing(values: VxlanValues): Errors {
  return {
    vni: values.vni.trim() || values.external ? undefined : 'Enter a number.',
    remotes:
      endsOf(values).length > 0 || values.sourceInterface.trim()
        ? undefined
        : 'Enter the other side, or an address or interface of this router.',
  }
}

/** What is wrong with the values. `others` are the other VXLAN interfaces. */
export function vxlanErrors(values: VxlanValues, others: (VxlanValues & { name: string })[]): Errors {
  const { vni, remotes, source, sourceInterface, group, external } = values
  const errors = overlayErrors(values, endsOf(values))
  const same = others.find(
    (other) =>
      vni.trim() !== '' &&
      other.vni !== '' &&
      Number(other.vni) === Number(vni) &&
      portOf(other) === portOf(values) &&
      isIpv6(other) === isIpv6(values),
  )

  return {
    ...errors,
    vni:
      errors.vni ??
      (external && vni.trim() ? 'Not possible together with "The routing protocol chooses the network". Remove it.' : undefined) ??
      (same && `${same.name} already has this number. Use another one, or another port.`),
    source: familyError(source, [...remotes, group]),
    remotes: remotes.map((remote) => familyError(remote, remotes)).find(Boolean),
    sourceInterface: group.trim() && !sourceInterface.trim() ? 'Multicast needs an interface.' : undefined,
    group:
      group.trim() && !isMulticast(group)
        ? 'Enter a multicast address like 239.0.0.1 or ff05::1.'
        : group.trim() && remotes.length > 0
          ? 'Not possible together with remote addresses.'
          : undefined,
    vniFilter: values.vniFilter && !external ? 'Only possible if the routing protocol chooses the network.' : undefined,
    gpe: !values.gpe
      ? undefined
      : values.gbp
        ? 'Not possible together with groups.'
        : external
          ? undefined
          : 'Only possible if the routing protocol chooses the network.',
  }
}

const isMulticast = (address: string) => /^(22[4-9]|23\d)\.|^ff/i.test(address.trim()) && !familyError(address, [])

/** `mtuOf` returns the MTU of another interface, if it is known. */
export function vxlanMtuError(values: VxlanValues, mtuOf: (name: string) => number | undefined): string | undefined {
  const { mtu, sourceInterface } = values
  const overhead = endsOf(values).some((end) => end.includes(':')) ? 70 : 50
  return (
    overlayMtuError(mtu) ??
    // Linux refuses it, while VyOS only warns.
    lowerMtuError(Number(mtu.trim() || '1500'), overhead, sourceInterface, mtuOf(sourceInterface.trim()))
  )
}

// --- VLANs ---------------------------------------------------------------------

function rangeOf(input: string, largest: number): [number, number] | undefined {
  if (!/^\d+(-\d+)?$/.test(input.trim())) return
  const [from, to = from] = input.trim().split('-').map(Number)
  return from <= to && to <= largest ? [from, to] : undefined
}

const overlap = (a: [number, number], b: [number, number]) => a[0] <= b[1] && b[0] <= a[1]

/** What is wrong with an entry of the list. */
export function mappingErrors(mappings: VlanMapping[], index: number): { vlan?: string; vni?: string } {
  const { vlan, vni } = mappings[index]
  const others = mappings.filter((_, i) => i !== index)
  const vlans = rangeOf(vlan, 4094)
  const vnis = rangeOf(vni, LARGEST_VNI)
  const isTaken = (range: [number, number], key: 'vlan' | 'vni', largest: number) =>
    others.some((other) => {
      const taken = rangeOf(other[key], largest)
      return taken && overlap(range, taken)
    })
  return {
    vlan: !vlans
      ? vlan.trim()
        ? 'Enter a number from 0 to 4094, or a range like 10-20.'
        : undefined
      : isTaken(vlans, 'vlan', 4094)
        ? 'Already in the list. Enter another one.'
        : undefined,
    vni: !vnis
      ? vni.trim()
        ? `Enter a number from 0 to ${LARGEST_VNI}, or a range like 10010-10020.`
        : undefined
      : isTaken(vnis, 'vni', LARGEST_VNI)
        ? 'Already in the list. Enter another one.'
        : vlans && (vlans[1] - vlans[0] !== vnis[1] - vnis[0] || vlan.includes('-') !== vni.includes('-'))
          ? 'Enter as many numbers as there are VLANs.'
          : undefined,
  }
}

// --- all interfaces ----------------------------------------------------------------

/** Whether Linux receives the packets of both at the same place. With
 * `external`, that is for IPv4 and IPv6. */
function sharesSocket(a: VxlanValues, b: VxlanValues, interfaces: unknown): boolean {
  const vrfOf = ({ sourceInterface }: VxlanValues) => asString(child(interfaceNode(sourceInterface.trim(), interfaces), 'vrf'))
  const [vrf, other] = [vrfOf(a), vrfOf(b)]
  return (
    portOf(a) === portOf(b) &&
    (a.external || b.external || isIpv6(a) === isIpv6(b)) &&
    // Without a VRF, it is for all of them.
    (!vrf || !other || vrf === other)
  )
}

/** What keeps VyOS from accepting the VXLAN interfaces, beyond the form of
 * each. `interfaces` is the configuration after the commit. */
export function vxlanProblems(vxlans: (VxlanValues & { name: string })[], interfaces: unknown): string[] {
  const bridged = childEntries(interfaces, 'bridge').flatMap(([, bridge]) =>
    Object.keys(child(child(bridge, 'member'), 'interface') ?? {}),
  )
  return vxlans.flatMap((vxlan) => {
    const { name, mappings, neighborSuppress, external, vniFilter, gbp } = vxlan
    const others = vxlans.filter((other) => other.name !== name)
    const otherGbp = others.find((other) => other.gbp !== gbp && sharesSocket(vxlan, other, interfaces))
    return [
      ...((mappings.length > 0 || neighborSuppress) && !bridged.includes(name)
        ? [`${name} has VLANs or answers ARP itself. Add it to a bridge for that.`]
        : []),
      ...(external && others.length > 0 && (!vniFilter || !others.some((other) => other.vniFilter))
        ? [`With several VXLAN interfaces, ${name} and another one need "Only accept known networks".`]
        : []),
      ...(gbp && otherGbp ? [`${name} uses groups, but ${otherGbp.name} doesn't. Give one of them another port.`] : []),
    ]
  })
}
