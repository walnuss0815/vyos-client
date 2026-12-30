import { entryOps, readEntries } from './configOps'
import { child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

/** Where the multicast of a sender comes from: a router or an interface. */
export interface MulticastWay {
  via: string
  distance: string
  disabled: boolean
}

export interface MulticastRoute {
  /** The network of the senders. */
  name: string
  ways: MulticastWay[]
}

const WAY = {
  id: 'via' as const,
  blank: { distance: '', disabled: false },
  fields: { distance: ['distance'], disabled: ['disable'] },
}

export const blankMulticastWay = (): MulticastWay => ({ via: '', ...WAY.blank })
export const blankMulticastRoute = (): MulticastRoute => ({ name: '', ways: [blankMulticastWay()] })

export const multicastRoutePath = (network: string) => ['protocols', 'static', 'mroute', network]

export const parseMulticastRoutes = (protocols: unknown): MulticastRoute[] =>
  childEntries(child(protocols, 'static'), 'mroute').map(([name, node]) => ({
    name,
    ways: ['next-hop', 'interface'].flatMap((kind) => readEntries<MulticastWay, 'via'>(child(node, kind), WAY)),
  }))

const isAddress = (via: string) => /^\d+(\.\d+){3}$/.test(via.trim())

export function multicastRouteToOps(before: MulticastRoute | undefined, after: MulticastRoute): ConfigOp[] {
  return (['next-hop', 'interface'] as const).flatMap((kind) => {
    const ofKind = (route?: MulticastRoute) =>
      (route?.ways ?? []).filter(({ via }) => via.trim() && isAddress(via) === (kind === 'next-hop'))
    return entryOps<MulticastWay, 'via'>({
      ...WAY,
      path: [...multicastRoutePath(after.name.trim()), kind],
      before: ofKind(before),
      after: ofKind(after),
    })
  })
}
