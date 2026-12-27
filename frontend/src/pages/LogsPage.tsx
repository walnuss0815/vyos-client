import { Button, Group, NativeSelect, Paper, Stack, Text } from '@mantine/core'
import { useCallback, useRef, useState } from 'react'
import { AreaAction } from '../components/AreaLayout'
import CheckField from '../components/CheckField'
import LoadState from '../components/LoadState'
import TextField from '../components/TextField'
import TextView from '../components/TextView'
import { useContainerConfig } from '../hooks/useContainerConfig'
import { useLogs } from '../hooks/useLogs'
import { downloadTextFile, exportTimestamp } from '../lib/downloadFile'
import { LOG_FACILITIES, LOG_PRIORITIES } from '../lib/vyosApi'

// The backend has the same list (backend/internal/api/log_handlers.go). The
// last three need another value.
const SOURCES = [
  { value: 'system', label: 'System' },
  { value: 'firewall', label: 'Firewall' },
  { value: 'ssh', label: 'SSH' },
  { value: 'https', label: 'HTTPS API' },
  { value: 'dhcp-server', label: 'DHCP server' },
  { value: 'vpn', label: 'VPN' },
  { value: 'frr', label: 'Routing (FRR)' },
  { value: 'facility', label: 'By facility…' },
  { value: 'priority', label: 'By priority…' },
  { value: 'container', label: 'Container…' },
]

const LINE_COUNTS = ['100', '500', '1000', '2000']

/** How close to the end the view has to be to follow new lines. */
const AUTO_SCROLL_THRESHOLD_PX = 48

export default function LogsPage() {
  const [source, setSource] = useState('system')
  const [facility, setFacility] = useState<string>(LOG_FACILITIES[0])
  const [priority, setPriority] = useState<string>(LOG_PRIORITIES[0])
  const [chosenContainer, setChosenContainer] = useState<string>()
  const [lineCount, setLineCount] = useState('500')
  const [autoPoll, setAutoPoll] = useState(false)
  const [search, setSearch] = useState('')

  const containerConfig = useContainerConfig()
  const containers = containerConfig.containers.map(({ name }) => name)
  const container = source === 'container' ? (chosenContainer ?? containers[0]) : undefined
  const needsContainer = source === 'container' && container === undefined

  const logs = useLogs({
    source,
    facility: source === 'facility' ? facility : undefined,
    priority: source === 'priority' ? priority : undefined,
    container,
    lines: Number(lineCount),
    autoPoll,
    enabled: !needsContainer,
  })

  const needle = search.trim().toLowerCase()
  const shown = needle ? logs.lines.filter((line) => line.toLowerCase().includes(needle)) : logs.lines

  return (
    <>
      <AreaAction>
        <Group gap="xs" wrap="nowrap">
          <Button variant="default" disabled={logs.lines.length === 0} onClick={logs.clear}>
            Clear
          </Button>
          <Button
            variant="default"
            disabled={logs.lines.length === 0}
            onClick={() => downloadTextFile(`log-${source}-${exportTimestamp()}.txt`, logs.lines.join('\n'))}
          >
            Download
          </Button>
          <Button loading={logs.isFetching} disabled={needsContainer} onClick={() => void logs.refetch()}>
            Refresh
          </Button>
        </Group>
      </AreaAction>

      <Stack gap="md">
        <Paper withBorder p="md">
          <Group align="flex-end" gap="sm">
            <NativeSelect label="Source" value={source} onChange={(e) => setSource(e.target.value)} data={SOURCES} />
            {source === 'facility' && (
              <NativeSelect
                label="Facility"
                value={facility}
                onChange={(e) => setFacility(e.target.value)}
                data={[...LOG_FACILITIES]}
              />
            )}
            {source === 'priority' && (
              <NativeSelect
                label="Minimum priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                data={[...LOG_PRIORITIES]}
              />
            )}
            {container !== undefined && (
              <NativeSelect
                label="Container"
                value={container}
                onChange={(e) => setChosenContainer(e.target.value)}
                data={containers}
              />
            )}
            <NativeSelect
              label="Lines"
              value={lineCount}
              onChange={(e) => setLineCount(e.target.value)}
              data={LINE_COUNTS}
            />
            <TextField label="Search" placeholder="in the lines below" value={search} onChange={setSearch} />
            <Group h={30}>
              <CheckField label="Load new lines every 5 seconds" value={autoPoll} onChange={setAutoPoll} />
            </Group>
          </Group>
        </Paper>

        {needsContainer ? (
          <LoadState
            loaded={containerConfig.data !== undefined}
            isError={containerConfig.isError}
            error="Failed to load container configuration."
          >
            <Text size="sm" c="dimmed">
              No containers yet.
            </Text>
          </LoadState>
        ) : (
          <LoadState loaded={logs.loaded} isError={logs.isError} error={logs.error ?? 'Failed to load this log.'}>
            <div>
              {logs.truncated && (
                <Text size="xs" c="dimmed" mb={6}>
                  Showing the last {lineCount} lines. There are older ones.
                </Text>
              )}
              <LogView lines={shown} empty={needle && logs.lines.length > 0 ? 'No line contains this text.' : 'No log lines to show.'} />
            </div>
          </LoadState>
        )}
      </Stack>
    </>
  )
}

/** Follows new lines at the end, unless the user has scrolled up to read
 * older ones. */
function LogView({ lines, empty }: { lines: string[]; empty: string }) {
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
      h="28rem"
      ref={scrollToEnd}
      onScroll={({ currentTarget: view }) => {
        isAtEnd.current = view.scrollHeight - view.scrollTop - view.clientHeight < AUTO_SCROLL_THRESHOLD_PX
      }}
    >
      {text}
    </TextView>
  )
}
