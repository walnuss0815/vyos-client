import { Badge, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import type { OpenvpnConnection } from '../../lib/vyosApi'
import type { Column } from '../DataTable'
import { DownUp } from '../InterfacesTable'

/** The columns with the live state of a client. `connectionsOf` returns
 * undefined if it isn't known. */
export function connectionColumns<T>(
  connectionsOf: (row: T) => OpenvpnConnection[] | undefined,
  /** The address that a client gets when it connects, if it has a fixed one. */
  fixedAddressOf?: (row: T) => string,
): Column<T>[] {
  // Several clients can share a certificate.
  const each = (row: T, content: (connection: OpenvpnConnection) => ReactNode) => {
    const connections = connectionsOf(row)
    // An empty list counts as a value, and the phone layout would show its label alone.
    if (!connections?.length) return undefined
    return connections.map((connection) => <div key={connection.remoteAddress}>{content(connection)}</div>)
  }
  const isConnected = (row: T) => !!connectionsOf(row)?.length

  return [
    {
      label: 'State',
      render: (row) =>
        connectionsOf(row) && (
          <Badge component="span" color={isConnected(row) ? 'green' : 'gray'} miw="max-content">
            {isConnected(row) ? 'Connected' : 'Not connected'}
          </Badge>
        ),
    },
    {
      label: 'Address in the tunnel',
      render: (row) => (isConnected(row) ? each(row, ({ address }) => address) : fixedAddressOf?.(row)),
      mono: true,
    },
    {
      label: 'Connected from',
      render: (row) =>
        each(row, ({ remoteAddress, connectedSince }) => (
          <>
            {remoteAddress}
            <Text inherit c="dimmed">
              since {connectedSince}
            </Text>
          </>
        )),
      mono: true,
    },
    {
      label: 'Traffic',
      render: (row) =>
        each(row, ({ received, sent }) => <DownUp down={received} up={sent} labels={['Received', 'Sent']} />),
      mono: true,
    },
  ]
}
