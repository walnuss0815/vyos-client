export type LocalRouteFamily = 'ipv4' | 'ipv6'

/** A rule of `policy local-route` or `local-route6`. */
export interface LocalRouteRule {
  family: LocalRouteFamily
  number: string
  protocol?: string
  fwmark?: string
  sourceAddresses: string[]
  sourcePort?: string
  destinationAddresses: string[]
  destinationPort?: string
  inboundInterface?: string
  table?: string
  vrf?: string
}
