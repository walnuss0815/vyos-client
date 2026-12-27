import { fieldOps } from './configOps'
import { containerNetworkPath } from './containerParse'
import type { ContainerNetwork } from './containerTypes'
import type { ConfigOp } from './vyosApi'

export interface ContainerNetworkFormValues {
  description: string
  prefixes: string[]
  gateways: string[]
  mtu: string
  noNameServer: boolean
  /** Empty = the default, a bridge. */
  type: string
  macvlanMode: string
  macvlanParent: string
  vrf: string
}

export function blankContainerNetworkFormValues(): ContainerNetworkFormValues {
  return {
    description: '',
    prefixes: [],
    gateways: [],
    mtu: '',
    noNameServer: false,
    type: '',
    macvlanMode: '',
    macvlanParent: '',
    vrf: '',
  }
}

export function containerNetworkToFormValues(network: ContainerNetwork): ContainerNetworkFormValues {
  return {
    description: network.description ?? '',
    prefixes: network.prefixes,
    gateways: network.gateways,
    mtu: network.mtu ?? '',
    noNameServer: network.noNameServer,
    type: network.type ?? '',
    macvlanMode: network.macvlan?.mode ?? '',
    macvlanParent: network.macvlan?.parent ?? '',
    vrf: network.vrf ?? '',
  }
}

export function containerNetworkFormToOps(
  name: string,
  before: ContainerNetwork | undefined,
  values: ContainerNetworkFormValues,
): ConfigOp[] {
  return fieldOps(
    containerNetworkPath(name),
    stored(before ? containerNetworkToFormValues(before) : blankContainerNetworkFormValues()),
    stored(values),
    {
      description: ['description'],
      prefixes: ['prefix'],
      gateways: ['gateway'],
      mtu: ['mtu'],
      noNameServer: ['no-name-server'],
      vrf: ['vrf'],
      isBridge: ['type', 'bridge'],
      macvlanMode: ['type', 'macvlan', 'mode'],
      macvlanParent: ['type', 'macvlan', 'parent'],
    },
    [['type', 'macvlan']],
  )
}

/** The type is a node of its own, not a value. */
function stored({ type, macvlanMode, macvlanParent, ...values }: ContainerNetworkFormValues) {
  const isMacvlan = type === 'macvlan'
  return {
    ...values,
    isBridge: type === 'bridge',
    macvlanMode: isMacvlan ? macvlanMode : '',
    macvlanParent: isMacvlan ? macvlanParent : '',
  }
}
