import { SimpleGrid } from '@mantine/core'
import { listenAddressError, numberError } from '../../lib/fieldChecks'
import type { ListenValues } from '../../lib/serviceMonitoringForm'
import ListField from '../ListField'
import TextField from '../TextField'
import VrfField from '../VrfField'

interface ListenFieldsProps {
  values: ListenValues
  // A method, so that the `update` of a form with more fields fits.
  update<K extends keyof ListenValues>(key: K, value: ListenValues[K]): void
  defaultPort: string
  hint: string
}

/** Where a monitoring server reaches the router. */
export default function ListenFields({ values, update, defaultPort, hint }: ListenFieldsProps) {
  return (
    <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
      <ListField
        label="Listen addresses"
        placeholder="all"
        value={values.listenAddresses}
        onChange={(value) => update('listenAddresses', value)}
        check={listenAddressError}
        hint={hint}
      />
      <TextField
        label="Port"
        inputMode="numeric"
        placeholder={defaultPort}
        value={values.port}
        onChange={(value) => update('port', value)}
        error={numberError(values.port, 1, 65535)}
      />
      <VrfField value={values.vrf} onChange={(value) => update('vrf', value)} />
    </SimpleGrid>
  )
}
