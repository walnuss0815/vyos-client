import { Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import { haproxySettingsToOps, type HaproxySettings as Settings } from '../../lib/loadBalancingHaproxyForm'
import type { QueuedNode } from '../../lib/queuedRows'
import ListField from '../ListField'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import VrfField from '../VrfField'
import { TimeoutFields } from './HaproxyBackendFields'
import { LogsField } from './HaproxyListFields'

const CIPHERS = [
  'ecdhe-ecdsa-aes128-gcm-sha256',
  'ecdhe-rsa-aes128-gcm-sha256',
  'ecdhe-ecdsa-aes256-gcm-sha384',
  'ecdhe-rsa-aes256-gcm-sha384',
  'ecdhe-ecdsa-chacha20-poly1305',
  'ecdhe-rsa-chacha20-poly1305',
  'dhe-rsa-aes128-gcm-sha256',
  'dhe-rsa-aes256-gcm-sha384',
]

export default function HaproxySettings({ settings }: { settings: QueuedNode<Settings> }) {
  return (
    <SettingsForm target="HAProxy" long saved={settings} committed={settings.committed} toOps={haproxySettingsToOps}>
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        return (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Maximum connections"
                inputMode="numeric"
                placeholder="automatic"
                {...field('maxConnections')}
                error={numberError(values.maxConnections, 1, 2000000)}
              />
              <VrfField {...field('vrf')} hint="All services listen in this VRF, and the servers have to be in it." />
              <SelectField
                label="Lowest TLS version"
                options={['1.2', '1.3']}
                empty="Default (1.3)"
                {...field('tlsVersion')}
                hint="Older clients need 1.2."
              />
              <ListField
                label="Ciphers for TLS 1.2"
                placeholder="all"
                suggestions={CIPHERS}
                {...field('ciphers')}
                check={(cipher) => (CIPHERS.includes(cipher) ? undefined : 'Choose one from the list.')}
              />
            </SimpleGrid>
            <Fieldset legend="Timeouts, unless a service or backend has its own">
              <TimeoutFields
                form={form}
                placeholder={{ checkTimeout: '5', connectTimeout: '10', serverTimeout: '50', tunnelTimeout: '300' }}
              >
                <TextField
                  label="Client (seconds)"
                  inputMode="numeric"
                  placeholder="50"
                  {...field('clientTimeout')}
                  error={numberError(values.clientTimeout, 1, 3600)}
                  hint="How long a client can be silent before it is disconnected."
                />
              </TimeoutFields>
            </Fieldset>
            <LogsField {...field('logs')} submitted={submitted} />
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
