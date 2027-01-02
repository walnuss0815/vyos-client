import { Alert, Anchor, Text } from '@mantine/core'
import { Link } from 'react-router-dom'

/** For types of tunnels that don't encrypt. */
export function UnencryptedWarning() {
  return (
    <Alert role="note" color="yellow" py="xs" mb="md">
      Nothing in these tunnels is encrypted. For a secure connection, use{' '}
      <Anchor component={Link} to="/interfaces/wireguard" inherit>
        WireGuard
      </Anchor>{' '}
      or{' '}
      <Anchor component={Link} to="/vpn/ipsec-site-to-site" inherit>
        IPsec
      </Anchor>
      .
    </Alert>
  )
}

/** What "Up" means for a tunnel without a keepalive. */
export function TunnelStateNote() {
  return (
    <Text size="xs" c="dimmed" mt="xs">
      “Up” only means that this side is ready. To check the other side, ping its address in the tunnel.
    </Text>
  )
}
