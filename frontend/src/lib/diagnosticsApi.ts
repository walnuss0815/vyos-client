import { apiRequest } from './api'

// Targets and addresses go into the body, because the addresses of requests
// can end up in the logs of other servers on the way.

export interface PingResult {
  /** False if this version of VyOS has no ping in its API. */
  available: boolean
  output: string
}

export function ping(body: { target: string; count: number }): Promise<PingResult> {
  return apiRequest('/api/diagnostics/ping', { body })
}

/** A router on the way to the target, or the target itself. */
export interface Hop {
  number: number
  /** Empty if it didn't answer. */
  host: string
  /** Missing if it didn't answer. */
  milliseconds?: number
}

export function traceroute(body: { target: string }): Promise<{ hops: Hop[] }> {
  return apiRequest('/api/diagnostics/traceroute', { body })
}

export interface AddressConnection {
  protocol: string
  /** Empty for protocols without one, such as UDP. */
  state: string
  source: string
  destination: string
  /** After NAT, if it changes something. */
  translatedSource?: string
  translatedDestination?: string
}

export interface AddressConnections {
  /** How many connections of the same address family the router tracks. */
  tracked: number
  /** How many of them are of the address. */
  total: number
  /** The first of them. */
  connections: AddressConnection[]
}

export function getConnectionsOf(body: { address: string }): Promise<AddressConnections> {
  return apiRequest('/api/diagnostics/connections', { body })
}

export interface Process {
  id: number
  /** VyOS cuts off long names, with a "+" at the end. */
  name: string
  user: string
  memoryBytes: number
  memoryPercent: number
}

export function getProcesses(): Promise<{ processes: Process[] }> {
  return apiRequest('/api/diagnostics/processes')
}
