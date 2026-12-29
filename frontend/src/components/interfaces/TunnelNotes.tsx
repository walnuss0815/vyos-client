import { Anchor, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/** What a type of tunnels is for, if it doesn't encrypt. */
export function UnencryptedIntro({ children }: { children?: ReactNode }) {
  return (
    <Text size="sm" mb="md">
      {children} Nothing in these tunnels is encrypted. For a secure connection, use{' '}
      <Anchor component={Link} to="/interfaces/wireguard" inherit>
        WireGuard
      </Anchor>{' '}
      or{' '}
      <Anchor component={Link} to="/vpn/ipsec-site-to-site" inherit>
        IPsec
      </Anchor>
      .
    </Text>
  )
}

/** What "Up" means for a tunnel without a keepalive. */
export function TunnelStateNote() {
  return (
    <Text size="xs" c="dimmed" mt="xs">
      “Up” only means that this side is ready. VyOS doesn't know whether the other side answers:{' '}
      <Anchor component={Link} to="/diagnostics/ping" inherit>
        ping
      </Anchor>{' '}
      its address in the tunnel.
    </Text>
  )
}
