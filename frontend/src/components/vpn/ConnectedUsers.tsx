import { Text } from '@mantine/core'
import { useVpnUsers } from '../../hooks/useVpnUsers'
import { compareStrings } from '../../lib/sortable'
import { describeTraffic } from '../../lib/vpnFields'
import type { VpnServerKind, VpnUser } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import StatusPanel from '../StatusPanel'

const columns: Column<VpnUser>[] = [
  { label: 'Name', render: ({ name }) => name || 'unknown', compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Address', render: (user) => user.address, mono: true },
  { label: 'Remote address', render: (user) => user.remoteAddress, mono: true },
  { label: 'Connected for', render: (user) => user.connectedFor },
  { label: 'Traffic', render: describeTraffic },
]

interface ConnectedUsersProps {
  server: VpnServerKind
  /** Whether the server is on now, before the queued changes. */
  enabled: boolean
  /** Who is missing in the list. */
  hint?: string | false
}

/** The users that are connected to a remote access server. */
export default function ConnectedUsers({ server, enabled, hint }: ConnectedUsersProps) {
  const query = useVpnUsers(server, enabled)
  if (!enabled) return null

  return (
    <StatusPanel
      title="Connected users"
      help={
        server === 'ipsec'
          ? 'The traffic counts from the last key change. It is missing if several clients look the same to VyOS.'
          : undefined
      }
      query={query}
      error="Failed to load the connected users."
      notRunning={!query.isError && query.data?.running === false && 'VyOS says that the server is not running.'}
    >
      {({ users }) => (
        <>
          <DataTable
            rows={users}
            rowKey={(user) => String(users.indexOf(user))}
            columns={columns}
            empty={hint ? 'No users with a user name are connected.' : 'No users are connected.'}
          />
          {hint && (
            <Text size="xs" c="dimmed" mt={4}>
              {hint}
            </Text>
          )}
        </>
      )}
    </StatusPanel>
  )
}
