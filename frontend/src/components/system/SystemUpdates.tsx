import { Alert, Anchor, Button, Group, Paper, Stack, Text } from '@mantine/core'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { isNotConfigured } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import {
  parseUpdateCheck,
  updateCheckPath,
  updateCheckToOps,
  updateUrlError,
  type UpdateCheckValues,
} from '../../lib/systemUpdateForm'
import { checkSystemUpdate, type SystemUpdate } from '../../lib/vyosApi'
import CheckField from '../CheckField'
import LoadState from '../LoadState'
import Section from '../Section'
import SettingsForm from '../SettingsForm'
import UpdateSourceField from './UpdateSourceField'

/** Asks for the version that VyOS offers, and sets where it looks.
 * `install` is the button to install the image at an address. */
export default function SystemUpdates({ install }: { install: (url: string) => ReactNode }) {
  const { node, loaded, isError } = useQueuedConfig('system')
  const settings = node(parseUpdateCheck, updateCheckPath())
  const address = settings.committed.url
  const { updateCheckSafe } = useRouterOptions()
  // Never on its own: the router contacts the address each time.
  const check = useQuery({
    queryKey: ['system-update', address],
    queryFn: checkSystemUpdate,
    enabled: false,
    gcTime: 0,
  })

  return (
    <Section
      title="Updates"
      action={
        address && (
          <Button variant="default" loading={check.isFetching} onClick={() => void check.refetch()}>
            Check for updates
          </Button>
        )
      }
    >
      <LoadState loaded={loaded} isError={isError} error="Failed to load the update settings.">
        <Stack gap="md">
          {address ? (
            <>
              {check.isFetching && (
                <Text size="sm" c="dimmed" role="status">
                  The router asks the update address. This can take several seconds.
                </Text>
              )}
              <CheckResult check={check} install={install} />
            </>
          ) : (
            <Text size="sm" c="dimmed">
              To check for updates, set the address and commit it.
            </Text>
          )}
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
                  hint="VyOS itself then asks every 12 hours, and tells users on the command line. It doesn't install anything. After you turn this off, it goes on until the next restart."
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
        </Stack>
      </LoadState>
    </Section>
  )
}

interface CheckResultProps {
  check: UseQueryResult<SystemUpdate>
  install: (url: string) => ReactNode
}

function CheckResult({ check: { data, error, isFetching }, install }: CheckResultProps) {
  if (error) {
    return isFetching ? null : (
      <Alert color="red" py="xs">
        {isNotConfigured(error) ? 'The router has no update address anymore.' : error.message}
      </Alert>
    )
  }
  if (!data) return null

  const isSame = data.offered === data.installed
  return (
    <Paper withBorder px="md" py="xs" role="status">
      <Group justify="space-between" gap="xs">
        <Stack gap={2} className="min-w-0 flex-1 basis-64">
          <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
            VyOS offers version {data.offered}
          </Text>
          <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
            {isSame ? 'This is the installed version.' : `Installed: ${data.installed}`}
          </Text>
          {!isSame && (
            <Text size="xs" c="dimmed">
              VyOS only compares whether the versions differ: with the address for rolling releases, a Stream router is
              offered rolling.
            </Text>
          )}
        </Stack>
        {!isSame && data.url && install(data.url)}
      </Group>
    </Paper>
  )
}
