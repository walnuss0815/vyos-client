import { Alert, Anchor, Stack } from '@mantine/core'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import {
  parseUpdateCheck,
  updateCheckPath,
  updateCheckToOps,
  updateUrlError,
  type UpdateCheckValues,
} from '../../lib/systemUpdateForm'
import CheckField from '../CheckField'
import LoadState from '../LoadState'
import Section from '../Section'
import SettingsForm from '../SettingsForm'
import UpdateSourceField from './UpdateSourceField'

/** Where VyOS looks for a new version. */
export default function SystemUpdates() {
  const { node, loaded, isError } = useQueuedConfig('system')
  const settings = node(parseUpdateCheck, updateCheckPath())
  const { updateCheckSafe } = useRouterOptions()

  return (
    <Section title="Update settings">
      <LoadState loaded={loaded} isError={isError} error="Failed to load the update settings.">
        <SettingsForm<UpdateCheckValues>
          target="Update check"
          saved={settings}
          committed={settings.committed}
          toOps={updateCheckToOps}
        >
          {({ values, update }) => (
            <Stack gap="sm">
              <UpdateSourceField
                saved={settings.url}
                value={values.url}
                onChange={(url) => update('url', url)}
                error={updateUrlError(values)}
              />
              <CheckField
                label="Check automatically"
                value={values.autoCheck}
                onChange={(value) => update('autoCheck', value)}
                hint="VyOS asks every 12 hours and tells users on the command line. It installs nothing."
              />
              {!updateCheckSafe && (
                <Alert color="yellow" py="xs">
                  This version of VyOS may run text from the update file as a command with root rights (
                  <Anchor href="https://vyos.dev/T8497" target="_blank" rel="noreferrer">
                    T8497
                  </Anchor>
                  ). Turn the check on only for a file whose owner you trust.
                </Alert>
              )}
            </Stack>
          )}
        </SettingsForm>
      </LoadState>
    </Section>
  )
}
