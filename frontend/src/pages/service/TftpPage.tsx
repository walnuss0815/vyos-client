import { Alert, SimpleGrid, Stack } from '@mantine/core'
import CheckField from '../../components/CheckField'
import EntriesField from '../../components/EntriesField'
import LoadState from '../../components/LoadState'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import type { QueuedNode } from '../../lib/queuedRows'
import { tftpConfigToFormValues, tftpServerFormToOps } from '../../lib/serviceTftpForm'
import { tftpServerPath } from '../../lib/serviceTftpParse'
import type { TFTPServerConfig } from '../../lib/serviceTftpTypes'

const NAME = 'TFTP server'

export default function TftpPage() {
  const { tftp, loaded, isError } = useServiceConfig()

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch
        name={NAME}
        path={tftpServerPath()}
        service={tftp}
        start={(onClose) => <TftpForm config={tftp} onClose={onClose} />}
      >
        <TftpForm config={tftp} />
      </ServiceSwitch>
    </LoadState>
  )
}

function TftpForm({ config, onClose }: { config: QueuedNode<TFTPServerConfig>; onClose?: () => void }) {
  return (
    <SettingsForm
      target={NAME}
      saved={tftpConfigToFormValues(config)}
      committed={tftpConfigToFormValues(config.committed)}
      toOps={tftpServerFormToOps}
      onClose={onClose}
    >
      {({ values, update, submitted }) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Directory"
              required
              placeholder="/config/tftp"
              value={values.directory}
              onChange={(value) => update('directory', value)}
              error={submitted && !values.directory.trim() && 'Enter a directory.'}
              hint="The files in this directory on the router are offered. It is created if it doesn't exist."
            />
            <TextField
              label="Port"
              inputMode="numeric"
              placeholder="69"
              value={values.port}
              onChange={(value) => update('port', value)}
              error={numberError(values.port, 1, 65535)}
            />
          </SimpleGrid>
          <CheckField
            label="Allow uploads"
            value={values.allowUpload}
            onChange={(value) => update('allowUpload', value)}
          />
          {values.allowUpload && (
            <Alert color="yellow" py="xs">
              TFTP has no login: everyone who reaches the server can write files into the directory.
            </Alert>
          )}
          <EntriesField
            legend="Listen addresses"
            entryName="listen address"
            entries={values.listenAddresses}
            onChange={(value) => update('listenAddresses', value)}
            blank={() => ({ address: '', vrf: '' })}
            error={submitted && values.listenAddresses.length === 0 && 'Add an address of the router.'}
          >
            {({ address, vrf }, updateEntry, isNew) => {
              const isTwice = values.listenAddresses.filter((other) => other.address.trim() === address.trim()).length > 1
              return (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Address"
                    required={isNew}
                    locked={!isNew}
                    placeholder="192.0.2.1"
                    value={address}
                    onChange={(address) => updateEntry({ address })}
                    error={
                      address.trim()
                        ? (ipAddressError(address) ?? (isTwice && 'Already in the list. Enter another one.'))
                        : submitted && 'Enter an address.'
                    }
                  />
                  <VrfField value={vrf} onChange={(vrf) => updateEntry({ vrf })} />
                </SimpleGrid>
              )
            }}
          </EntriesField>
        </Stack>
      )}
    </SettingsForm>
  )
}
