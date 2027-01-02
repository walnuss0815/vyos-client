import { Alert, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { systemImageChangesQuery } from '../../hooks/useSystemImageChanges'
import LoadState from '../LoadState'
import RevisionDiff from './RevisionDiff'
import UnsavedChanges from './UnsavedChanges'

interface ImageChangesProps {
  name: string
  /** Whether "Install again" is offered too. */
  canInstallAgain?: boolean
}

/** How the configuration in an image that isn't running differs from the saved one. */
export default function ImageChanges({ name, canInstallAgain }: ImageChangesProps) {
  const { data, isError, error } = useQuery(systemImageChangesQuery(name))
  return (
    <LoadState
      loaded={data !== undefined}
      isError={isError}
      error={`Can't compare the configuration with the copy in ${name}, so changes since the install can be missing there. ${error?.message ?? ''}`}
    >
      {data && (
        <Stack gap="md">
          {data.lines.length === 0 && !data.unsavedChanges && (
            <Text size="sm">{name} has all saved changes of the configuration.</Text>
          )}
          {data.lines.length > 0 && (
            <>
              <Alert color="red" py="xs">
                {data.otherVersion
                  ? `The configuration in ${name} was written by another version of VyOS. These differences can come from its conversion, or from changes in either version.`
                  : `These changes are missing in ${name}.`}
                {canInstallAgain &&
                  (data.otherVersion
                    ? ' Installing again replaces it with a copy of the current one.'
                    : ' Install it again to take them along.')}
              </Alert>
              <RevisionDiff lines={data.lines} />
            </>
          )}
          {data.unsavedChanges && (
            <UnsavedChanges color="red">
              Any restart loses them. {name} won't have them, even if you save them now.
            </UnsavedChanges>
          )}
        </Stack>
      )}
    </LoadState>
  )
}
