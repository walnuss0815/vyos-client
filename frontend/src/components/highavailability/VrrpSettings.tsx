import { Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import { vrrpSettingsToOps, type VrrpSettings as Settings } from '../../lib/haVrrpForm'
import type { QueuedNode } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'

function garpIntervalError(input: string) {
  const value = input.trim()
  if (value === '' || (/^\d*\.?\d+$/.test(value) && Number(value) <= 1000)) return
  return 'Enter a number from 0 to 1000, like 0.5.'
}

/** The settings that all VRRP groups share. */
export default function VrrpSettings({ settings }: { settings: QueuedNode<Settings> }) {
  return (
    <SettingsForm target="VRRP" saved={settings} committed={settings.committed} toOps={vrrpSettingsToOps}>
      {({ values, update }) => {
        const field = <K extends keyof Settings>(key: K) => ({
          value: values[key],
          onChange: (value: Settings[K]) => update(key, value),
        })
        return (
          <Stack gap="sm">
            <CheckField
              label="Switch off high availability"
              {...field('disabled')}
              hint="Stops all VRRP groups and also the virtual servers, which are only in the Config Tree. To stop a single group, disable that group."
            />
            <CheckField
              label="Send SNMP traps"
              {...field('snmpTraps')}
              hint="Older versions of VyOS don't have this option."
            />
            <SimpleGrid cols={2} spacing="xs">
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
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Interval (seconds)"
                  inputMode="decimal"
                  placeholder="0"
                  {...field('garpInterval')}
                  error={garpIntervalError(values.garpInterval)}
                  hint="The pause between two messages. They tell the network which router has the virtual addresses. Groups with own values in the Config Tree don't use these."
                />
                <TextField
                  label="Second round after (seconds)"
                  inputMode="numeric"
                  placeholder="5"
                  {...field('garpDelay')}
                  error={numberError(values.garpDelay, 1, 1000)}
                  hint="The time between becoming master and sending the messages again."
                />
                <TextField
                  label="Messages in each round"
                  inputMode="numeric"
                  placeholder="5"
                  {...field('garpRepeat')}
                  error={numberError(values.garpRepeat, 1, 255)}
                />
                <TextField
                  label="Refresh interval (seconds)"
                  inputMode="numeric"
                  placeholder="5"
                  {...field('garpRefresh')}
                  error={numberError(values.garpRefresh, 1, 255)}
                  hint="How often the master repeats the messages while nothing changes."
                />
                <TextField
                  label="Messages in each refresh"
                  inputMode="numeric"
                  placeholder="1"
                  {...field('garpRefreshRepeat')}
                  error={numberError(values.garpRefreshRepeat, 1, 255)}
                />
              </SimpleGrid>
            </Fieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
