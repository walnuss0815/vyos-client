import { NativeSelect, Text } from '@mantine/core'
import { useState } from 'react'
import LoadState from '../components/LoadState'
import LogViewer from '../components/LogViewer'
import { useContainerConfig } from '../hooks/useContainerConfig'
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

export default function LogsPage() {
  const [source, setSource] = useState('system')
  const [facility, setFacility] = useState<string>(LOG_FACILITIES[0])
  const [priority, setPriority] = useState<string>(LOG_PRIORITIES[0])
  const [chosenContainer, setChosenContainer] = useState<string>()

  const containerConfig = useContainerConfig()
  const containers = containerConfig.containers.map(({ name }) => name)
  const container = source === 'container' ? (chosenContainer ?? containers[0]) : undefined
  const needsContainer = source === 'container' && container === undefined

  return (
    <LogViewer
      buttonsInArea
      log={{
        source,
        facility: source === 'facility' ? facility : undefined,
        priority: source === 'priority' ? priority : undefined,
        container,
      }}
      instead={
        needsContainer ? (
          <LoadState
            loaded={containerConfig.data !== undefined}
            isError={containerConfig.isError}
            error="Failed to load container configuration."
          >
            <Text size="sm" c="dimmed">
              No containers yet.
            </Text>
          </LoadState>
        ) : undefined
      }
    >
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
    </LogViewer>
  )
}
