import { Badge, Group, Paper, Stack, Text } from '@mantine/core'
import type { UseQueryResult } from '@tanstack/react-query'
import type { NtpSource, NtpSourceState, NtpStatus } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import StatusPanel from '../StatusPanel'

const UNKNOWN = { label: 'Unknown', color: 'gray' }

const STATES: Record<NtpStatus['state'], { label: string; color: string }> = {
  synced: { label: 'In sync', color: 'green' },
  unsynced: { label: 'Not in sync', color: 'yellow' },
  local: { label: 'Follows its own clock', color: 'yellow' },
  '': UNKNOWN,
}

const SOURCE_STATES: Record<NtpSourceState, { label: string; color: string }> = {
  current: { label: 'Current source', color: 'green' },
  combined: { label: 'Also used', color: 'green' },
  notCombined: { label: 'Not needed', color: 'gray' },
  unusable: { label: 'Not usable', color: 'yellow' },
  wrong: { label: 'Wrong time', color: 'yellow' },
  variable: { label: 'Too inexact', color: 'yellow' },
  '': UNKNOWN,
}

/** `watched` is for a server whose time is never used on purpose. */
export function NtpSourceBadge({ source, watched }: { source: NtpSource; watched?: boolean }) {
  const { label, color } =
    watched && source.state === 'unusable' ? { label: 'Only watched', color: 'gray' } : SOURCE_STATES[source.state]
  return <Badge color={color}>{label}</Badge>
}

const columns: Column<NtpSource>[] = [
  { label: 'Other sources', render: ({ name, truncated }) => name + (truncated ? '…' : ''), mono: true },
  { label: 'State', render: (source) => <NtpSourceBadge source={source} /> },
]

interface NtpStatusPanelProps {
  query: UseQueryResult<NtpStatus>
  /** The sources that are none of the configured servers for sure. */
  others: NtpSource[]
}

/** Whether the clock is in sync, and with what. */
export default function NtpStatusPanel({ query, others }: NtpStatusPanelProps) {
  return (
    <StatusPanel
      query={query}
      help="VyOS often calls a server by another name than the configuration, above all those of a pool. Other sources are those that can't be assigned to a server for sure."
      error="Failed to load the NTP status."
    >
      {({ state, source }) => (
        <Stack gap="xs">
          <Paper withBorder px="md" py="xs">
            <Group gap="xs">
              <Badge color={STATES[state].color}>{STATES[state].label}</Badge>
              {source && (
                <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                  with{' '}
                  <Text span inherit ff="monospace">
                    {source}
                  </Text>
                </Text>
              )}
            </Group>
          </Paper>
          {others.length > 0 && (
            <DataTable rows={others} rowKey={(other) => String(others.indexOf(other))} columns={columns} empty="" />
          )}
        </Stack>
      )}
    </StatusPanel>
  )
}
