import { formatWith } from './interfaceConfigForm'
import type { InterfaceOptions } from './interfaceOptions'
import { numberError } from './fieldChecks'
import { familyError } from './overlayForm'

interface OwnFields {
  source: string
  remote: string
  tunnelId: string
  peerTunnelId: string
  sessionId: string
  peerSessionId: string
  /** Empty for the default, udp. */
  encapsulation: string
  sourcePort: string
  destinationPort: string
}

export type L2tpv3Values = InterfaceOptions & OwnFields

export const l2tpv3Format = formatWith<OwnFields>(
  {
    source: '',
    remote: '',
    tunnelId: '',
    peerTunnelId: '',
    sessionId: '',
    peerSessionId: '',
    encapsulation: '',
    sourcePort: '',
    destinationPort: '',
  },
  {
    source: ['source-address'],
    remote: ['remote'],
    tunnelId: ['tunnel-id'],
    peerTunnelId: ['peer-tunnel-id'],
    sessionId: ['session-id'],
    peerSessionId: ['peer-session-id'],
    encapsulation: ['encapsulation'],
    sourcePort: ['source-port'],
    destinationPort: ['destination-port'],
  },
)

type Errors = Partial<Record<keyof L2tpv3Values, string>>

const IDS = ['tunnelId', 'peerTunnelId', 'sessionId', 'peerSessionId'] as const
const LARGEST_ID = 429496729

export const usesUdp = ({ encapsulation }: L2tpv3Values) => encapsulation !== 'ip'

export function l2tpv3Missing(values: L2tpv3Values): Errors {
  return {
    source: values.source.trim() ? undefined : 'Enter an address of this router.',
    remote: values.remote.trim() ? undefined : 'Enter the address of the other side.',
    ...Object.fromEntries(IDS.filter((id) => !values[id].trim()).map((id) => [id, 'Enter a number.'])),
  }
}

/** What is wrong with the values. `others` are the other L2TPv3 interfaces. */
export function l2tpv3Errors(values: L2tpv3Values, others: (L2tpv3Values & { name: string })[]): Errors {
  const { source, remote, tunnelId, sessionId, sourcePort, destinationPort } = values
  const sourceOf = (other: L2tpv3Values) => `${other.source.trim()} ${other.sourcePort.trim() || '5000'}`
  const tunnelOf = (other: L2tpv3Values) =>
    [
      other.source.trim(),
      other.remote.trim(),
      Number(other.peerTunnelId),
      ...(usesUdp(other) ? [other.sourcePort.trim() || '5000', other.destinationPort.trim() || '5000'] : ['ip']),
    ].join(' ')
  const isSame = (a: string, b: string) => a.trim() !== '' && Number(a) === Number(b)

  const sharing = others.filter((other) => isSame(tunnelId, other.tunnelId))
  const different = sharing.find((other) => tunnelOf(other) !== tunnelOf(values))
  const sameSession = sharing.find((other) => isSame(sessionId, other.sessionId))
  const samePort =
    usesUdp(values) &&
    source.trim() &&
    others.find((other) => usesUdp(other) && !sharing.includes(other) && sourceOf(other) === sourceOf(values))

  return {
    ...Object.fromEntries(IDS.map((id) => [id, numberError(values[id], 1, LARGEST_ID)])),
    source: familyError(source, [remote]),
    remote: familyError(remote, []),
    tunnelId:
      numberError(tunnelId, 1, LARGEST_ID) ??
      (different && `${different.name} has the same number for a tunnel with other settings.`),
    sessionId: numberError(sessionId, 1, LARGEST_ID) ?? (sameSession && `${sameSession.name} already has this number.`),
    sourcePort:
      numberError(sourcePort, 1, 65535) ??
      (samePort ? `${samePort.name} already uses this port. Choose another one.` : undefined),
    destinationPort: numberError(destinationPort, 1, 65535),
  }
}
