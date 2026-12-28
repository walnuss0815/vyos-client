import { ipv4ToInt } from './ipv4'
import type { NATTranslation } from './vyosApi'

/** A translation with what a table sorts by. ICMP connections can look the
 * same, so `index` is the key. */
export interface TranslationRow extends NATTranslation {
  index: number
  sourceOrder: number
  destinationOrder: number
}

/** The numbers are read once, because reading them for each comparison is slow
 * with thousands of rows. */
export function translationRows(translations: NATTranslation[]): TranslationRow[] {
  return translations.map((translation, index) => ({
    ...translation,
    index,
    sourceOrder: endpointOrder(translation.source),
    destinationOrder: endpointOrder(translation.destination),
  }))
}

/** By address, then by port. What can't be read comes last. */
export function endpointOrder(endpoint: string): number {
  const [address, port = '0'] = endpoint.split(':')
  const value = ipv4ToInt(address)
  return value === undefined || !/^\d+$/.test(port) ? Number.MAX_SAFE_INTEGER : value * 65536 + Number(port)
}
