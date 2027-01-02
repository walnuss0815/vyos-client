import { interfaceWithAddress } from '../lib/interfaceType'
import { useInterfaces } from './useInterfaces'

/** Whether the interface that the browser is connected through is known. With a
 * name in the address, or while the interfaces load, it isn't, and a warning
 * about a lockout has to be general. */
export function useConnectionKnown() {
  return interfaceWithAddress(window.location.hostname, useInterfaces().data) !== undefined
}
