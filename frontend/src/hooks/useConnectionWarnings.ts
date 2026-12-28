import { interfacesUnder } from '../lib/interfaceParse'
import { interfaceWithAddress } from '../lib/interfaceType'
import { useInterfaces } from './useInterfaces'

/** Warnings for the interfaces that the browser's connection to this app
 * needs. `interfaces` is the configuration on the router now, not what is
 * queued. */
export function useConnectionWarnings(interfaces: unknown) {
  const own = interfaceWithAddress(window.location.hostname, useInterfaces().data)
  const underOwn = own ? interfacesUnder(own, interfaces) : []

  /** How the browser is connected, if that needs the interface `name`. */
  const connection = (name: string) =>
    underOwn.includes(name)
      ? `You are connected to this app through ${own}${own === name ? '' : ', which runs over this interface'}.`
      : undefined

  return {
    edit: (name: string) =>
      connection(name) &&
      `${connection(name)} If you ${
        own === name ? 'change its addresses or VRF, or disable it' : 'change or disable it'
      }, you can lose access. Use Safe apply for such a change.`,
    delete: (name: string) => connection(name) && `${connection(name)} If you delete it, you can lose access.`,
  }
}
