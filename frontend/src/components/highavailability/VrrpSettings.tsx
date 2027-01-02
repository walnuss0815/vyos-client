import { SimpleGrid, Stack } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import { updateAll } from '../../lib/formFields'
import { fieldOf } from '../../lib/formFields'
import { vrrpSettingsToOps, type VrrpSettings as Settings } from '../../lib/haVrrpForm'
import type { QueuedNode } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import Fieldset from '../Fieldset'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import VrrpGarpFields from './VrrpGarpFields'

interface VrrpSettingsProps {
  settings: QueuedNode<Settings>
  hasTrapNode: boolean
}

/** The settings that all VRRP groups share. */
export default function VrrpSettings({ settings, hasTrapNode }: VrrpSettingsProps) {
  return (
    <SettingsForm target="VRRP" saved={settings} committed={settings.committed} toOps={(before, after) => vrrpSettingsToOps(before, after, hasTrapNode)} long>
      {(form) => {
        const { values, update, hasField } = form
        const field = fieldOf(form)
        return (
          <Stack gap="sm">
            <CheckField
              label="Switch off high availability"
              {...field('disabled')}
              hint="Stops all VRRP groups and also the virtual servers. To stop a single group, disable that group."
            />
            <CheckField label="Send SNMP traps" {...field('snmpTraps')} />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Startup delay (seconds)"
                inputMode="numeric"
                placeholder="none"
                {...field('startupDelay')}
                error={numberError(values.startupDelay, 1, 600)}
              />
              <SelectField
                label="VRRP version"
                options={['2', '3']}
                empty="Default (2)"
                {...field('version')}
                hint="Groups with IPv6 addresses always use version 3."
              />
            </SimpleGrid>
            <Fieldset legend="Gratuitous ARP">
              <VrrpGarpFields
                values={values}
                onChange={updateAll(update)}
                hasField={hasField}
                hint="Groups with own values don't use these."
              />
            </Fieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
