import { SimpleGrid } from '@mantine/core'
import { listenAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, type HasField } from '../../lib/formFields'
import type { ListenValues } from '../../lib/serviceMonitoringForm'
import ListField from '../ListField'
import TextField from '../TextField'
import VrfField from '../VrfField'

interface ListenFieldsProps {
  values: ListenValues
  // A method, so that the `update` of a form with more fields fits.
  update<K extends keyof ListenValues>(key: K, value: ListenValues[K]): void
  /** Without it, all fields show. */
  hasField?: HasField
  defaultPort: string
  hint: string
}

/** Where a monitoring server reaches the router. */
export default function ListenFields({ values, update, hasField, defaultPort, hint }: ListenFieldsProps) {
  const field = fieldOf<ListenValues>({ values, update, hasField })
  const vrf = field('vrf')
  return (
    <SimpleGrid cols={{ base: 1, xs: vrf.hidden ? 2 : 3 }} spacing="xs">
      <ListField
        label="Listen addresses"
        placeholder="all"
        {...field('listenAddresses')}
        check={listenAddressError}
        hint={hint}
      />
      <TextField
        label="Port"
        inputMode="numeric"
        placeholder={defaultPort}
        {...field('port')}
        error={numberError(values.port, 1, 65535)}
      />
      <VrfField {...vrf} />
    </SimpleGrid>
  )
}
