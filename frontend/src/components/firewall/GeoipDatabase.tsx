import { Badge, Group, Paper, Text } from '@mantine/core'
import { useGeoipDatabase } from '../../hooks/useGeoipDatabase'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import StatusPanel from '../StatusPanel'

/** Whether the router has a country database, and how it gets a new one. */
export default function GeoipDatabase() {
  const database = useGeoipDatabase()
  const { data: system } = useQueuedConfig('system')
  const hasNoNameServer = system !== undefined && child(system.data, 'name-server') === undefined

  return (
    <StatusPanel
      query={database}
      title="Country database"
      help='Firewall rules and policy routes use it to match countries. The app can&apos;t start an update: only "update geoip" on the command line of the router does.'
      error="Failed to check the country database."
    >
      {({ present, modified }) => (
        <Paper withBorder px="md" py="xs">
          <Group gap="xs">
            <Badge color={present ? 'green' : 'yellow'}>{present ? 'Available' : 'Missing'}</Badge>
            <Text size="sm">
              {present ? `Last changed: ${modified}.` : 'Rules with countries match no address.'} VyOS downloads a new one
              every Monday at 4:30.
              {hasNoNameServer && ' For that, it needs a DNS server under System > General.'}
            </Text>
          </Group>
        </Paper>
      )}
    </StatusPanel>
  )
}
