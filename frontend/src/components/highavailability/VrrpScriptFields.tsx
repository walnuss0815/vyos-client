import { SimpleGrid } from '@mantine/core'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, type HasField } from '../../lib/formFields'
import type { VrrpScripts } from '../../lib/haVrrpForm'
import OptionalFieldset from '../OptionalFieldset'
import TextField from '../TextField'

interface VrrpScriptFieldsProps {
  values: VrrpScripts
  onChange: (values: Partial<VrrpScripts>) => void
  hasField: HasField
  /** Why there can't be a health check, if so. */
  healthCheckError?: string | false
}

/** The health check and the scripts of a VRRP group or sync group. */
export default function VrrpScriptFields({ values, onChange, hasField, healthCheckError }: VrrpScriptFieldsProps) {
  const { healthPing, healthScript, healthFailureCount, healthInterval, healthTimeout } = values
  const { scriptMaster, scriptBackup, scriptFault, scriptStop } = values

  const field = fieldOf<VrrpScripts>({ values, update: (key, value) => onChange({ [key]: value }), hasField })

  return (
    <>
      <OptionalFieldset
        legend="Health check"
        empty={!healthPing && !healthScript && !healthFailureCount && !healthInterval && !healthTimeout}
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Ping address"
            {...field('healthPing')}
            error={(healthPing.trim() && healthCheckError) || ipAddressError(healthPing)}
            hint="Another router takes over while this address doesn't answer. Use either a ping or a script: with both, VyOS ignores the health check."
          />
          <TextField
            label="Script"
            placeholder="/config/scripts/check.sh"
            {...field('healthScript')}
            error={healthScript.trim() && healthCheckError}
            hint="Another router takes over while the script fails. It must already exist on this router and be executable."
          />
          <TextField
            label="Failures in a row"
            inputMode="numeric"
            placeholder="3"
            {...field('healthFailureCount')}
            error={numberError(healthFailureCount, 1, Infinity) && 'Enter a number from 1.'}
          />
          <TextField
            label="Interval (seconds)"
            inputMode="numeric"
            placeholder="60"
            {...field('healthInterval')}
            error={numberError(healthInterval, 1, Infinity) && 'Enter a number from 1.'}
          />
          <TextField
            label="Timeout (seconds)"
            inputMode="numeric"
            placeholder="the interval"
            {...field('healthTimeout')}
            error={numberError(healthTimeout, 1, Infinity) && 'Enter a number from 1.'}
            hint="A check that takes longer is stopped and counts as failed."
          />
        </SimpleGrid>
      </OptionalFieldset>
      <OptionalFieldset
        legend="Scripts to run on a change"
        empty={!scriptMaster && !scriptBackup && !scriptFault && !scriptStop}
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Becomes master"
            placeholder="/config/scripts/master.sh"
            {...field('scriptMaster')}
            hint="The scripts must already exist on this router and be executable."
          />
          <TextField label="Becomes backup" {...field('scriptBackup')} />
          <TextField label="Fails" {...field('scriptFault')} />
          <TextField label="Stops" {...field('scriptStop')} />
        </SimpleGrid>
      </OptionalFieldset>
    </>
  )
}
