import { Alert, Group, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { isNotConfigured } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { parseUpdateCheck, updateCheckPath } from '../../lib/systemUpdateForm'
import { checkSystemUpdate } from '../../lib/vyosApi'
import { versionWarning } from '../../lib/vyosVersions'
import BusyButton from '../BusyButton'
import LoadState from '../LoadState'

interface UpdateCheckProps {
  /** What the button for the offered version says. */
  label?: string
  /** Without it, there is no such button. */
  onInstall?: (url: string, version: string) => void
}

/** Asks for the version that VyOS offers. */
export default function UpdateCheck({ label = 'Install this version', onInstall }: UpdateCheckProps) {
  const { node, loaded, isError } = useQueuedConfig('system')
  const address = node(parseUpdateCheck, updateCheckPath()).committed.url
  // Never on its own: the router contacts the address each time.
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['system-update', address],
    queryFn: checkSystemUpdate,
    enabled: false,
    gcTime: 0,
  })

  const isSame = data?.offered === data?.installed
  const warning = data && versionWarning(data.installed, data.offered)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the update settings.">
      {address ? (
        <Stack gap="sm">
          {isFetching && (
            <Text size="sm" c="dimmed" role="status">
              The router asks the update address. This can take several seconds.
            </Text>
          )}
          {error && !isFetching && (
            <Alert color="red" py="xs">
              {isNotConfigured(error) ? 'The router has no update address anymore.' : error.message}
            </Alert>
          )}
          {data && !error && (
            <div role="status">
              <Text size="sm" fw={600} className="wrap-anywhere">
                VyOS offers version {data.offered}
              </Text>
              <Text size="sm" className="wrap-anywhere">
                {isSame ? 'This is the installed version.' : `Installed: ${data.installed}`}
              </Text>
            </div>
          )}
          {warning && !error && (
            <Alert color="yellow" py="xs">
              {warning}
            </Alert>
          )}
          <Group justify="flex-end" gap="xs">
            <BusyButton variant="default" loading={isFetching} onClick={() => void refetch()}>
              {error ? 'Try again' : 'Check for updates'}
            </BusyButton>
            {onInstall && data?.url && !error && !isSame && (
              <BusyButton onClick={() => onInstall(data.url ?? '', data.offered)}>{label}</BusyButton>
            )}
          </Group>
        </Stack>
      ) : (
        <Text size="sm" c="dimmed">
          To check for updates, choose an update source below and commit it.
        </Text>
      )}
    </LoadState>
  )
}
