import { Button, Group, NativeSelect, Paper, Stack, Text } from '@mantine/core'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { useLogs } from '../hooks/useLogs'
import { downloadTextFile, exportTimestamp } from '../lib/downloadFile'
import type { GetLogsParams } from '../lib/vyosApi'
import { AreaAction } from './AreaLayout'
import BusyButton from './BusyButton'
import CheckField from './CheckField'
import LoadState from './LoadState'
import TextField from './TextField'
import TextView from './TextView'

const LINE_COUNTS = ['100', '500', '1000', '2000']

/** How close to the end the view has to be to follow new lines. */
const AUTO_SCROLL_THRESHOLD_PX = 48

interface LogViewerProps {
  /** Which log. `lines` and the polling are the viewer's own. */
  log: Omit<GetLogsParams, 'lines'>
  /** What to show instead of the log, such as "No containers yet." Nothing is
   * requested then. */
  instead?: ReactNode
  /** More fields in front of the others, such as the choice of the log. */
  children?: ReactNode
  /** Puts the buttons into the header of the area, not below the fields. */
  buttonsInArea?: boolean
  /** Of the text, which scrolls in itself. */
  height?: string
  /** Shows only `children` until the log is asked for: with `instead`, the
   * other fields and buttons would be disabled. */
  bare?: boolean
}

/** A log of the router with search, a choice of the number of lines, and new
 * lines every 5 seconds. */
export default function LogViewer({ log, instead, children, buttonsInArea, height = '28rem', bare }: LogViewerProps) {
  const [lineCount, setLineCount] = useState('500')
  const [autoPoll, setAutoPoll] = useState(false)
  const [search, setSearch] = useState('')

  const logs = useLogs({ ...log, lines: Number(lineCount), autoPoll, enabled: instead === undefined })

  const needle = search.trim().toLowerCase()
  const shown = needle ? logs.lines.filter((line) => line.toLowerCase().includes(needle)) : logs.lines

  const buttons = (
    <Group gap="xs" wrap="nowrap">
      <Button variant="default" disabled={logs.lines.length === 0} onClick={logs.clear}>
        Clear
      </Button>
      <Button
        variant="default"
        disabled={logs.lines.length === 0}
        onClick={() =>
          downloadTextFile(
            `log-${log.source}${log.container ? `-${log.container}` : ''}-${exportTimestamp()}.txt`,
            logs.lines.join('\n'),
          )
        }
      >
        Download
      </Button>
      <BusyButton
        // On other pages, it isn't the main button.
        variant={buttonsInArea ? undefined : 'default'}
        loading={logs.isFetching}
        disabled={instead !== undefined}
        onClick={() => void logs.refetch()}
      >
        Refresh
      </BusyButton>
    </Group>
  )

  return (
    <>
      {buttonsInArea && <AreaAction>{buttons}</AreaAction>}

      <Stack gap="md">
        <Paper withBorder p="md">
          <Group align="flex-end" gap="sm">
            {children}
            {!bare && (
              <>
                <NativeSelect
                  label="Lines"
                  value={lineCount}
                  onChange={(e) => setLineCount(e.target.value)}
                  data={LINE_COUNTS}
                />
                <TextField label="Filter" placeholder="Part of a line" value={search} onChange={setSearch} />
                <Group h={30}>
                  <CheckField label="Load new lines every 5 seconds" value={autoPoll} onChange={setAutoPoll} />
                </Group>
                {!buttonsInArea && buttons}
              </>
            )}
          </Group>
        </Paper>

        {instead ?? (
          <LoadState loaded={logs.loaded} isError={logs.isError} error={logs.error ?? 'Failed to load this log.'}>
            <div>
              {logs.truncated && (
                <Text size="xs" c="dimmed" mb={6}>
                  Showing the last {lineCount} lines. There are older ones.
                </Text>
              )}
              <LogView
                height={height}
                lines={shown}
                empty={needle && logs.lines.length > 0 ? 'No line contains this text.' : 'No log lines to show.'}
              />
            </div>
          </LoadState>
        )}
      </Stack>
    </>
  )
}

/** Follows new lines at the end, unless the user has scrolled up to read
 * older ones. */
function LogView({ lines, empty, height }: { lines: string[]; empty: string; height: string }) {
  // By the time new lines are in the view, it is too late to see where it was
  // before, so this is updated when it scrolls.
  const isAtEnd = useRef(true)
  const text = lines.length > 0 ? lines.join('\n') : empty

  const scrollToEnd = useCallback(
    (view: HTMLPreElement | null) => {
      if (view && text && isAtEnd.current) view.scrollTop = view.scrollHeight
    },
    // A new function for each text, so that React calls it again.
    [text],
  )

  return (
    <TextView
      label="Log"
      h={height}
      ref={scrollToEnd}
      onScroll={({ currentTarget: view }) => {
        isAtEnd.current = view.scrollHeight - view.scrollTop - view.clientHeight < AUTO_SCROLL_THRESHOLD_PX
      }}
    >
      {text}
    </TextView>
  )
}
