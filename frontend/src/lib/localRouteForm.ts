import { fieldOps } from './configOps'
import { localRouteRulePath } from './policyParse'
import type { LocalRouteFamily, LocalRouteRule } from './policyTypes'
import type { ConfigOp } from './vyosApi'

export interface LocalRouteFormValues {
  sourceAddresses: string[]
  sourcePort: string
  destinationAddresses: string[]
  destinationPort: string
  protocol: string
  fwmark: string
  inboundInterface: string
  table: string
  vrf: string
}

export function blankLocalRouteFormValues(): LocalRouteFormValues {
  return {
    sourceAddresses: [],
    sourcePort: '',
    destinationAddresses: [],
    destinationPort: '',
    protocol: '',
    fwmark: '',
    inboundInterface: '',
    table: '',
    vrf: '',
  }
}

export function localRouteToFormValues(rule: LocalRouteRule): LocalRouteFormValues {
  return {
    sourceAddresses: rule.sourceAddresses,
    sourcePort: rule.sourcePort ?? '',
    destinationAddresses: rule.destinationAddresses,
    destinationPort: rule.destinationPort ?? '',
    protocol: rule.protocol ?? '',
    fwmark: rule.fwmark ?? '',
    inboundInterface: rule.inboundInterface ?? '',
    table: rule.table ?? '',
    vrf: rule.vrf ?? '',
  }
}

/** An empty `source` or `destination` counts as a condition for VyOS, one
 * that matches all traffic, so clearing the last field in it deletes it. */
export function localRouteFormToOps(
  family: LocalRouteFamily,
  ruleNumber: string,
  before: LocalRouteRule | undefined,
  values: LocalRouteFormValues,
): ConfigOp[] {
  return fieldOps(
    localRouteRulePath(family, ruleNumber),
    before ? localRouteToFormValues(before) : blankLocalRouteFormValues(),
    values,
    {
      sourceAddresses: ['source', 'address'],
      sourcePort: ['source', 'port'],
      destinationAddresses: ['destination', 'address'],
      destinationPort: ['destination', 'port'],
      protocol: ['protocol'],
      fwmark: ['fwmark'],
      inboundInterface: ['inbound-interface'],
      table: ['set', 'table'],
      vrf: ['set', 'vrf'],
    },
    [['source'], ['destination']],
  )
}
