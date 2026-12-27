import { fieldOps, readEntries, type FieldPaths } from './configOps'
import { child, isFlagPresent } from './configTree'
import type { ConfigOp } from './vyosApi'

export interface BroadcastRelayValues {
  description: string
  port: string
  interfaces: string[]
  address: string
  disabled: boolean
}

export interface BroadcastRelay extends BroadcastRelayValues {
  /** A number from 1 to 99. */
  name: string
}

export const BLANK_BROADCAST_RELAY: BroadcastRelayValues = {
  description: '',
  port: '',
  interfaces: [],
  address: '',
  disabled: false,
}

const PATHS: FieldPaths<BroadcastRelayValues> = {
  description: ['description'],
  port: ['port'],
  interfaces: ['interface'],
  address: ['address'],
  disabled: ['disable'],
}

export const broadcastRelayServicePath = () => ['service', 'broadcast-relay']
export const broadcastRelayPath = (name: string) => [...broadcastRelayServicePath(), 'id', name]

export function parseBroadcastRelayService(node: unknown) {
  return { enabled: node !== undefined, disabled: isFlagPresent(node, 'disable') }
}

export function parseBroadcastRelays(node: unknown): BroadcastRelay[] {
  return readEntries<BroadcastRelay, 'name'>(child(node, 'id'), {
    id: 'name',
    blank: BLANK_BROADCAST_RELAY,
    fields: PATHS,
  })
}

export function broadcastRelayToOps(
  name: string,
  before: BroadcastRelayValues | undefined,
  after: BroadcastRelayValues,
): ConfigOp[] {
  return fieldOps(broadcastRelayPath(name), before ?? BLANK_BROADCAST_RELAY, after, PATHS)
}
