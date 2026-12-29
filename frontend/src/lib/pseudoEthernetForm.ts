import { formatWith } from './interfaceConfigForm'
import type { InterfaceOptions } from './interfaceOptions'

interface OwnFields {
  sourceInterface: string
  /** Empty for the default, private. */
  mode: string
  anycastGateway: boolean
}

export type PseudoEthernetValues = InterfaceOptions & OwnFields

export const pseudoEthernetFormat = formatWith<OwnFields>(
  { sourceInterface: '', mode: '', anycastGateway: false },
  { sourceInterface: ['source-interface'], mode: ['mode'], anycastGateway: ['anycast-gateway'] },
)

/** Linux allows only one interface in the mode passthru on another one.
 * `others` are the other pseudo-Ethernet interfaces. */
export function modeError(
  { sourceInterface, mode }: PseudoEthernetValues,
  others: (PseudoEthernetValues & { name: string })[],
): string | undefined {
  const other = others.find(
    (other) => other.sourceInterface === sourceInterface.trim() && [mode, other.mode].includes('passthru'),
  )
  return other && `Not possible, because ${other.name} is on the same interface. With passthru, there can only be one.`
}

/** What VyOS needs for an anycast gateway. */
export function anycastError({ sourceInterface, mac, anycastGateway }: PseudoEthernetValues): string | undefined {
  if (!anycastGateway) return
  if (!sourceInterface.trim().startsWith('br')) return 'Only possible on a bridge or a VLAN of one.'
  if (!mac.trim()) return 'Enter the MAC address that all gateways share.'
}
