import { Alert, Anchor } from '@mantine/core'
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

/** For the help of a tunnel page: what "Up" means without a keepalive. */
export const TUNNEL_STATE_HELP = '“Up” only means that this side is ready. To check the other side, ping its address in the tunnel.'
