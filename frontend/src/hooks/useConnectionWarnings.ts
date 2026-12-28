import { defaultRouteInterfaces, interfacesUnder } from '../lib/interfaceParse'
import { interfaceWithAddress } from '../lib/interfaceType'
import { useInterfaces } from './useInterfaces'

/** Warnings for the interfaces that the browser's connection to this app
 * needs, or can need for its way back through the default route. `interfaces` is the configuration on the router now, not what is
 * queued. */
export function useConnectionWarnings(interfaces: unknown) {
  const own = interfaceWithAddress(window.location.hostname, useInterfaces().data)
  const underOwn = own ? interfacesUnder(own, interfaces) : []

  /** How the browser is connected, if that needs the interface `name`. */
  const connection = (name: string) =>
    underOwn.includes(name)
      ? `You are connected to this app through ${own}${own === name ? '' : ', which runs over this interface'}.`
      : undefined

  /** Why the default route needs the interface `name`. */
  function defaultRoute(name: string) {
    const last = defaultRouteInterfaces(interfaces).find((other) => interfacesUnder(other, interfaces).includes(name))
    return last && `The router has a default route through ${last}${last === name ? '' : ', which runs over this interface'}.`
  }

  return {
    connection,
    edit: (name: string) =>
      connection(name) &&
      `${connection(name)} If you ${
        own === name ? 'change its addresses or VRF, or disable it' : 'change or disable it'
      }, you can lose access. Use Safe apply for such a change.`,
    delete(name: string) {
      if (connection(name)) return `${connection(name)} If you delete it, you can lose access.`
      return (
        defaultRoute(name) &&
        `${defaultRoute(name)} If you delete it, connections to the internet can stop, and you can lose access from other networks.`
      )
    },
  }
}
