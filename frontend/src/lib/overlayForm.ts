import { child } from './configTree'
import { ipAddressError, numberError } from './fieldChecks'
import { interfaceNode } from './interfaceParse'
import { hexError } from './tunnelForm'

/** What VXLAN and GENEVE have in common: the number of the network, and the
 * packets that carry it. */
export interface OverlayFields {
  vni: string
  port: string
  ttl: string
  tos: string
  dontFragment: string
  flowLabel: string
}

export const blankOverlay: OverlayFields = { vni: '', port: '', ttl: '', tos: '', dontFragment: '', flowLabel: '' }

export const OVERLAY_PATHS: Record<keyof OverlayFields, string[]> = {
  vni: ['vni'],
  port: ['port'],
  ttl: ['parameters', 'ip', 'ttl'],
  tos: ['parameters', 'ip', 'tos'],
  dontFragment: ['parameters', 'ip', 'df'],
  flowLabel: ['parameters', 'ipv6', 'flowlabel'],
}

export const LARGEST_VNI = 16777214

/** `ends` are the addresses of both sides. */
export function overlayErrors(values: OverlayFields, ends: string[]): Partial<Record<keyof OverlayFields, string>> {
  const { vni, port, ttl, tos, flowLabel } = values
  return {
    vni: numberError(vni, 0, LARGEST_VNI),
    port: numberError(port, 1, 65535),
    ttl: numberError(ttl, 0, 255),
    tos: numberError(tos, 0, 99),
    // VyOS also accepts "inherit" and IPv4, but Linux doesn't.
    flowLabel:
      hexError(flowLabel, 5) ??
      (flowLabel.trim() && !ends.some((end) => end.includes(':')) ? 'Only possible between IPv6 addresses.' : undefined),
  }
}

/** For addresses that have to be of the same family. */
export function familyError(address: string, others: string[]): string | undefined {
  const isMixed = address.trim() && others.some((other) => other.trim() && other.includes(':') !== address.includes(':'))
  return ipAddressError(address) ?? (isMixed ? 'Use IPv4 or IPv6 for both sides.' : undefined)
}

/** What is wrong with an MTU below the smallest that VyOS accepts here. */
export const overlayMtuError = (mtu: string) =>
  mtu.trim() && Number(mtu) < 1200 ? 'Enter a number from 1200 to 16000.' : undefined

/** Whether the interface runs over one that is too small for its packets.
 * `lower` is the MTU of that one, if it is known. */
export function lowerMtuError(mtu: number, overhead: number, source: string, lower: number | undefined) {
  if (lower === undefined || mtu <= lower - overhead) return
  return `Enter at most ${lower - overhead}. ${source.trim()} has ${lower}, and ${overhead} of them are needed on the way.`
}

/** Which other MACsec or pseudo-Ethernet interface keeps `name` from using
 * `source`. VyOS lets nothing share the interface of a MACsec one. */
export function sourceUserError(source: string, name: string, interfaces: unknown, types: string[]): string | undefined {
  for (const type of types) {
    const other = Object.keys(child(interfaces, type) ?? {}).find(
      (other) => other !== name && child(interfaceNode(other, interfaces), 'source-interface') === source.trim(),
    )
    if (other && source.trim()) return `${other} already uses ${source.trim()}.`
  }
}
