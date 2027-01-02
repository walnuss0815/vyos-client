import { Badge, Group, Paper, Text } from '@mantine/core'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { isNotConfigured } from '../hooks/useLiveState'
import BusyButton from './BusyButton'
import LoadState from './LoadState'
import Section from './Section'

interface StatusPanelProps<D> {
  query: UseQueryResult<D>
  title?: string
  /** Only for what isn't obvious from the title. */
  help?: string
  /** What failed, such as "Failed to load the VRRP status." */
  error: string
  /** Leaves out the button "Refresh", if the header of the page has one for everything. */
  noRefresh?: boolean
  /** Why there is nothing to show, if the service isn't running. */
  notRunning?: string | false
  /** Shows the state, such as with a DataTable. */
  children: (data: D) => ReactNode
}

/** The live state of a service on the router. The queue doesn't affect it. */
export default function StatusPanel<D>({
  query,
  title = 'Live status',
  help,
  error,
  noRefresh,
  notRunning,
  children,
}: StatusPanelProps<D>) {
  const { data, error: failure, isEnabled, isError, isFetching, refetch } = query

  return (
    <Section
      title={title}
      help={help}
      action={
        isEnabled &&
        !noRefresh && (
          <BusyButton variant="default" loading={isFetching} onClick={() => void refetch()}>
            Refresh
          </BusyButton>
        )
      }
    >
      {notRunning && (!isError || isNotConfigured(failure)) ? (
        <Paper withBorder px="md" py="xs">
          <Group gap="xs">
            <Badge color="gray">Not running</Badge>
            <Text size="sm" c="dimmed">
              {notRunning}
            </Text>
          </Group>
        </Paper>
      ) : isNotConfigured(failure) ? (
        <Paper withBorder px="md" py="xs">
          <Badge color="gray">Not configured</Badge>
        </Paper>
      ) : (
        <LoadState loaded={data !== undefined} isError={isError} error={error}>
          {data !== undefined && children(data)}
        </LoadState>
      )}
    </Section>
  )
}
