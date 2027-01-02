import { defaultRouteInterfaces, interfacesUnder, isConfiguredInterface } from '../lib/interfaceParse'
import { interfaceWithAddress } from '../lib/interfaceType'
import { redirectedTo } from '../lib/redirects'
import { getAccessAddresses } from '../lib/vyosApi'
import { useInterfaces } from './useInterfaces'
import { useLiveState } from './useLiveState'

/** What a change of the default route that an interface brings can do. */
export const DEFAULT_ROUTE_CHANGE =
  'This can change the default route of the router. If you reach this app from another network, you can lose access. Use Safe apply for such a change.'

/** For a form, where one line is enough and it isn't red. */
const UNKNOWN_NOTE = "The app can't tell which interface you are connected through, so it can't warn you about lost access."

const UNKNOWN_CONNECTION =
  "The app can't tell which interface you are connected through. If it is this one, you can lose access. Use Safe apply for such a change."

/** Warnings for the interfaces that the browser's connection to this app
 * needs, or can need for its way back through the default route. `interfaces` is the configuration on the router now, not what is
 * queued. */
export function useConnectionWarnings(interfaces: unknown) {
  const live = useInterfaces()
  const access = useLiveState({ queryKey: ['access-addresses'], queryFn: getAccessAddresses, refetchInterval: false })
  // A query without data goes back to pending with each new try, so only the first one counts.
  const isFirst = (query: { isPending: boolean; errorUpdateCount: number }) =>
    query.isPending && query.errorUpdateCount === 0

  // Two things say how the browser is connected, and both count. The address in the address
  // bar, if an interface of the configuration has it: the way to that interface. And the
  // interface of the route to the browser, which the backend only names if it is certain and
  // there is no proxy: the way back. They differ for somebody who opens the app at the
  // address of another interface, or of a dummy one. Policy routes aren't in that route,
  // so the answer can still be wrong there.
  const named = interfaceWithAddress(window.location.hostname, live.data)
  const byAddress = named && isConfiguredInterface(named, interfaces) ? named : undefined
  const byRoute = access.data?.proxied ? undefined : access.data?.clientInterface
  const owns = [...new Set([byAddress, byRoute].filter((name) => name !== undefined))]
  const under = owns.map((own) => ({ own, names: interfacesUnder(own, interfaces) }))
  /** The interface of the connection that `name` is, or is below. */
  const through = (name: string) => under.find(({ names }) => names.includes(name))?.own

  /** How the browser is connected, if that needs the interface `name`. */
  const connection = (name: string) => {
    const own = through(name)
    return own
      ? `You are connected to this app through ${own}${own === name ? '' : ', which runs over this interface'}.`
      : undefined
  }

  /** Why the default route needs the interface `name`. */
  function defaultRoute(name: string) {
    const last = defaultRouteInterfaces(interfaces).find((other) => interfacesUnder(other, interfaces).includes(name))
    return last && `The router has a default route through ${last}${last === name ? '' : ', which runs over this interface'}.`
  }

  const isLoading = isFirst(live) || isFirst(access)
  // Without the way back, the address alone doesn't tell the way for the other interfaces.
  const isUnknown = !byRoute && !isLoading
  /** What to ask about an interface that the connection isn't known to need. */
  const unknownFor = (name: string) => (isUnknown && !connection(name) ? UNKNOWN_CONNECTION : undefined)

  return {
    /** Whether the first answer is still to come: the other texts are incomplete until then. */
    loading: isLoading,
    /** What to ask about the interface `name` if the connection isn't known, and it isn't the one
     * that the address bar names. */
    unknown: unknownFor,
    /** What a form of it says about that, in one line. */
    unknownNote: (name: string) => (isUnknown && !connection(name) ? UNKNOWN_NOTE : undefined),
    connection,
    edit: (name: string) =>
      connection(name) &&
      `${connection(name)} If you ${
        through(name) === name ? 'change more than its description' : 'change or disable it'
      }, you can lose access. Use Safe apply for such a change.`,
    /** What can stop working while the interface `name` is disabled. A form has its own line if the
     * connection isn't known: `askUnknown` is for the button. */
    disable(name: string, askUnknown = true) {
      const lost = redirectedTo(name, interfaces)
      const route = defaultRoute(name)
      return (
        [
          connection(name) &&
            `${connection(name)} If you disable it, you can lose access. Use Safe apply for such a change.`,
          askUnknown && unknownFor(name),
          route && `${route} If you disable it, connections to the internet can stop, and you can lose access from other networks.`,
          lost.length > 0 &&
            `Everything that comes in through ${new Intl.ListFormat('en').format(lost)} is redirected to it, and is lost while it is disabled.`,
        ]
          .filter(Boolean)
          .join(' ') || undefined
      )
    },
    /** What enabling the interface `values` can do. `defaultRoute` is the one of its form. */
    enable: <V extends { disabled: boolean }>(values: V, defaultRoute?: (values: V) => string | undefined) =>
      defaultRoute?.({ ...values, disabled: false }) === undefined ? undefined : DEFAULT_ROUTE_CHANGE,
    delete(name: string) {
      const route = defaultRoute(name)
      return (
        [
          connection(name) && `${connection(name)} If you delete it, you can lose access.`,
          unknownFor(name),
          route && `${route} If you delete it, connections to the internet can stop, and you can lose access from other networks.`,
        ]
          .filter(Boolean)
          .join(' ') || undefined
      )
    },
  }
}
