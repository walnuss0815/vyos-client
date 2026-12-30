import { SimpleGrid } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import type { PartialForm } from '../../lib/formFields'
import { ISIS_TIMERS, LSP_DEFAULTS, lspTimerErrors, type IsisCommonSettings } from '../../lib/isisForm'
import CheckField from '../CheckField'
import TextField from '../TextField'

type Form = PartialForm<IsisCommonSettings>

const checkOf =
  ({ values, update }: Form) =>
  (key: 'overload' | 'purgeOriginator' | 'logChanges') => ({
    value: values[key],
    onChange: (value: boolean) => update(key, value),
  })

/** `shortest` is what VyOS accepts: OpenFabric and IS-IS differ a little. */
export function LspTimerFields({ shortest, ...form }: Form & { shortest: { lspLifetime: number; lspRefresh: number } }) {
  const { values, update } = form
  const together = lspTimerErrors(values)
  const field = (key: (typeof ISIS_TIMERS)[number], from: number, to: number) => ({
    inputMode: 'numeric' as const,
    value: values[key],
    onChange: (value: string) => update(key, value),
    error: numberError(values[key], from, to) ?? (key === 'spfInterval' ? undefined : together[key]),
  })
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="What this router announces is valid for (seconds)"
        placeholder={LSP_DEFAULTS.lspLifetime}
        {...field('lspLifetime', shortest.lspLifetime, 65535)}
        hint="Then the others forget it, for example after this router has failed."
      />
      <TextField
        label="Send it again after (seconds)"
        placeholder={LSP_DEFAULTS.lspRefresh}
        {...field('lspRefresh', shortest.lspRefresh, 65235)}
        hint="Has to be at least 300 seconds shorter than the time it is valid."
      />
      <TextField
        label="Between two changes of it, at least (seconds)"
        placeholder={LSP_DEFAULTS.lspGen}
        {...field('lspGen', 1, 120)}
        hint="A shorter time tells the others sooner if a link keeps changing."
      />
      <TextField
        label="Between two calculations of the routes, at least (seconds)"
        placeholder="1"
        {...field('spfInterval', 1, 120)}
      />
    </SimpleGrid>
  )
}

export function OverloadField(form: Form) {
  return (
    <CheckField
      label="Send no traffic through this router"
      {...checkOf(form)('overload')}
      hint="Other routers then take another way (overload bit). Its own networks stay reachable. For maintenance, or for a router that is only connected, but not on the way."
    />
  )
}

export function PurgeOriginatorField(form: Form) {
  return (
    <CheckField
      label="Say who withdraws an announcement"
      {...checkOf(form)('purgeOriginator')}
      hint="Helps to find a router that removes the announcements of others (RFC 6232)."
    />
  )
}

export function LogChangesField(form: Form) {
  return <CheckField label="Log when neighbors come and go" {...checkOf(form)('logChanges')} />
}
