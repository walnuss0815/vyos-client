import { Alert, Button, Group, Stack, Text } from '@mantine/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useSystemImages } from '../../hooks/useSystemImages'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { useUpgradeFailureMinutes } from '../../hooks/useUpgradeFailureMinutes'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { getSystemImageMigration, type SystemImage } from '../../lib/vyosApi'
import { useVyosUpdateStore, type VyosRestart } from '../../store/vyosUpdate'
import LoadState from '../LoadState'
import RestartVyos from './RestartVyos'
import RevisionDiff from './RevisionDiff'

interface UpdateResultProps {
  restart: VyosRestart
  images: SystemImage[]
  running: string | undefined
}

/** What the router runs after the restart, and the way back. */
export default function UpdateResult({ restart, images, running }: UpdateResultProps) {
  const { from, to, fromVersion, undoes, switched, since } = restart
  const queryClient = useQueryClient()
  const info = useSystemInfo()
  const isNew = running === to
  const { data, isError, error } = useQuery({
    // An image can run again that has run before.
    queryKey: ['system-images', 'migration', since, running],
    queryFn: getSystemImageMigration,
    // The API of VyOS answers before all files can be read.
    retry: 5,
    retryDelay: 3_000,
    // VyOS knows it at the end of its start.
    refetchInterval: ({ state }) => (state.data?.configLoaded ? false : 10_000),
  })
  // What was read before can lack settings.
  const isStarted = typeof data?.configLoaded === 'boolean'
  useEffect(() => {
    if (isStarted) invalidateConfigQueries(queryClient)
  }, [isStarted, queryClient])
  // VyOS can give up the new version minutes later. Then it makes the old one the
  // default at once, and restarts after the time of the option.
  useSystemImages(isNew && !undoes && 10_000)
  const { minutes } = useUpgradeFailureMinutes()
  const startsOld = isNew && !undoes && images.some(({ name, isDefaultBoot }) => name === from && isDefaultBoot)
  // VyOS only gives up a version if the option is set. But somebody can also have
  // chosen the old one, on the command line or in another browser.
  const canHaveFailed = startsOld && !switched && minutes !== undefined
  // A start with another version always leaves a copy of the old configuration, and
  // writes its own version into the new one, unless the conversion has stopped.
  const isKnown = data?.fromVersion === fromVersion && data.toVersion !== fromVersion
  const changed = isKnown ? data.lines : []

  return (
    <Stack gap="md">
      {startsOld ? (
        <Alert color={canHaveFailed ? 'red' : 'yellow'}>
          The router runs {to} now, but starts {from} with the next reboot.
          {canHaveFailed &&
            ` Somebody has chosen that, or VyOS has found a problem. If the update has failed, VyOS restarts into ${from} by itself within ${minutes} minutes.`}
        </Alert>
      ) : isNew ? (
        <Alert color="green" py="xs" role="status">
          The router runs {to} now.
        </Alert>
      ) : (
        <Alert color="red">
          The router restarted, but runs {running ?? 'an unknown version'} and not {to}. VyOS goes back by itself if the
          new version can't load the configuration. Somebody can also have chosen another version at the console.
        </Alert>
      )}
      <LoadState
        loaded={data !== undefined}
        isError={isError}
        error={`Failed to load what the restart has changed. ${error?.message ?? ''}`}
      >
        {data?.configLoaded === false && (
          <Alert color="red">
            VyOS couldn't load the whole configuration, so settings are missing.
          </Alert>
        )}
        {data?.configLoaded === null && <Text size="sm">VyOS is still loading its configuration.</Text>}
        {data?.configLoaded && !canHaveFailed && <Text size="sm">The whole configuration is loaded.</Text>}
        {isNew && !undoes && data && data.configLoaded !== null && (
          <div>
            <Text size="sm" mb={4}>
              {changed.length > 0
                ? `VyOS changed these settings for ${to}:`
                : isKnown
                  ? `VyOS had to change no settings for ${to}.`
                  : `The app can't tell which settings VyOS changed for ${to}.`}
            </Text>
            {changed.length > 0 && <RevisionDiff lines={changed} />}
          </div>
        )}
      </LoadState>
      {isNew && !undoes && !startsOld && minutes && (
        <Text size="sm">
          If VyOS finds a problem at the end of its start, it goes back to {from} within {minutes} minutes. This page shows
          it then.
        </Text>
      )}
      <Group justify="flex-end" gap="xs">
        {isNew && !undoes && images.some(({ name }) => name === from) && (
          <RestartVyos
            label={`Go back to ${from}`}
            restart={{ from: to, to: from, fromVersion: info.data?.version ?? to, undoes: restart }}
          >
            <Alert color="red" py="xs">
              {from} has its own configuration and passwords, as they were when {to} was installed. Changes since the
              install are missing there.
            </Alert>
          </RestartVyos>
        )}
        <Button onClick={() => useVyosUpdateStore.setState({ restart: null })}>Done</Button>
      </Group>
    </Stack>
  )
}
